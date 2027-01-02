package org.medicuria.nursing;

import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.*;
import org.medicuria.events.*;
import org.medicuria.events.ClinicalOutboxDispatcher.Event;
import org.medicuria.facility.api.WardTeamReads;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * The ward learns that theatre moved or cancelled an operation. Theatre does not know in which bed a patient is, so this side asks: once a minute it reads
 * theatre's changes since the last reading that ended well, and always those of the last day (GET .../M14/ward-changes, over the connection of the caesarean
 * calls) and, for a patient who is in a bed now, writes one outbox event that names the ward's team. The event id is theatre's id of the change, so a change is taken once, whatever is repeated or restarted.
 * As a relay it then sends one M37 message to each person named, over the connection of the clinical alerts. No message names the patient: it gives the bed.
 */
public final class TheatreChangeRelay implements ClinicalOutboxDispatcher.Sink {
 static final String AGGREGATE="theatre_change",CHANGED="nursing_theatre.case_changed",PATH="/api/v1/operations/M14/ward-changes",
  COMPOSE="/api/v1/operations/connectors/M37/compose",PAGE="/workforce/wards/views/patients",ALERTS="MEDICURIA_M06_ALERTS_";
 static final Set<String> KINDS=Set.of("MOVED","WAITING","CANCELLED");
 private static final Duration EVERY=Duration.ofMinutes(1);
 private static final UUID SENDER=UUID.fromString("00000000-0000-4000-8000-0000000014a2");
 private static final System.Logger LOG=System.getLogger(TheatreChangeRelay.class.getName());
 private final ServiceReader inbox;
 TheatreChangeRelay(ServiceReader inbox){this.inbox=Objects.requireNonNull(inbox);}

 /** One change as theatre tells it. The surgeon already has theatre's own message. */
 record Change(UUID id,UUID patient,String kind,UUID surgeon,Instant at,/** The time the operation has now, or had when it was cancelled; null while it waits for a new one. */Instant operationAt){}
 /** Theatre's answer. A patient reference that is not a patient of this service (a body from outside, a test label) belongs to no ward. */
 static List<Change> changes(Object answer){
  if(!(ContentJson.object(answer).get("items") instanceof List<?> items))throw new SafetyRefused("unavailable");
  List<Change> out=new ArrayList<>();
  for(Object one:items){
   var m=ContentJson.object(one);UUID patient,surgeon;
   try{patient=UUID.fromString(String.valueOf(m.get("patientRef")));}catch(IllegalArgumentException e){continue;}
   surgeon=m.get("surgeonId")==null?null:UUID.fromString(String.valueOf(m.get("surgeonId")));
   String kind=String.valueOf(m.get("kind"));
   if(!KINDS.contains(kind))throw new SafetyRefused("unavailable");
   out.add(new Change(UUID.fromString(String.valueOf(m.get("changeId"))),patient,kind,surgeon,instant(m.get("changedAt")),instant(m.get("operationAt"))));
  }
  return out;
 }
 private static Instant instant(Object v){
  if(v==null)return null;
  try{return Instant.parse(String.valueOf(v));}catch(DateTimeException e){throw new SafetyRefused("unavailable");}
 }
 private static final DateTimeFormatter WHEN=DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");
 /** Up to when this hospital's changes were read; null before the first reading. */
 static Instant readThrough(Connection c,TrustedAccessContext a)throws SQLException{
  try(var s=c.prepareStatement("SELECT read_through FROM nursing_theatre_change_reads WHERE tenant_id=? AND facility_id=?")){
   s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){return r.next()?r.getTimestamp(1).toInstant():null;}
  }
 }
 /** Only forward: a reading of an older part never takes the place back. */
 static void readUpTo(Connection c,TrustedAccessContext a,Instant through)throws SQLException{
  NursingDb.exec(c,"INSERT INTO nursing_theatre_change_reads AS r (tenant_id,facility_id,read_through) VALUES (?,?,?) ON CONFLICT (tenant_id,facility_id) DO UPDATE SET read_through=excluded.read_through WHERE r.read_through<excluded.read_through",
   a.tenantId(),a.facilityId(),through);
 }
 /** Writes the event of one change with its audit row in one transaction. False when it was written before, or the patient is in no bed with a team. */
 static boolean keep(Connection c,TrustedAccessContext a,Change x,String ref,Instant now)throws SQLException{
  var team=WardTeamReads.onDutyFor(c,a.tenantId(),a.facilityId(),x.patient(),now).stream().map(WardTeamReads.Member::staff).filter(p->!p.equals(x.surgeon())).toList();
  var bed=WardTeamReads.bedOf(c,a.tenantId(),a.facilityId(),x.patient());
  if(team.isEmpty()||bed.isEmpty())return false;
  Map<String,Object> told=new TreeMap<>(Map.of("kind",x.kind(),"bed",bed.get(),"recipientIds",team.stream().map(UUID::toString).toList()));
  // The times are written here, in the hospital's own time, so a message that is sent again says the same.
  ZoneId zone=HospitalDay.zone(a);
  if(x.at()!=null)told.put("changedAt",WHEN.format(x.at().atZone(zone)));
  if(x.operationAt()!=null){told.put("operationAt",WHEN.format(x.operationAt().atZone(zone)));told.put("passed",!x.operationAt().isAfter(now));}
  String payload=ContentJson.canonical(told);
  int added=NursingDb.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,1,?,1,?,?::jsonb) ON CONFLICT DO NOTHING",
   a.tenantId(),a.facilityId(),x.id(),AGGREGATE,x.id(),CHANGED,x.id(),payload);
  if(added==1)NursingDb.audit(c,a,AGGREGATE,x.id(),CHANGED,x.id(),ref);
  return added==1;
 }

 /** The M37 requests of one event, one for each person. An unknown event, or one that names nobody, fails, so it is never marked delivered. */
 static List<Map<String,Object>> requests(Event e){
  if(!CHANGED.equals(e.eventType()))throw new IllegalStateException("unmapped theatre event");
  var p=ContentJson.object(ContentJson.parse(e.payload().getBytes(StandardCharsets.UTF_8)));
  String kind=String.valueOf(p.get("kind")),bed=String.valueOf(p.get("bed"));
  if(!KINDS.contains(kind)||!(p.get("recipientIds") instanceof List<?> people)||people.isEmpty())throw new IllegalStateException("theatre change not readable");
  String title=switch(kind){case "CANCELLED"->"Operation cancelled / Opération annulée";case "WAITING"->"Operation postponed by an emergency / Opération reportée par une urgence";default->"Operation moved / Opération déplacée";};
  String body=switch(kind){
   case "CANCELLED"->"Bed "+bed+": the operation is cancelled. Ask the doctor whether the patient may eat and drink. / Lit "+bed+" : l’opération est annulée. Demandez au médecin si le patient peut manger et boire.";
   case "WAITING"->"Bed "+bed+": the operation waits for a new time. Ask the doctor whether the patient stays fasting. / Lit "+bed+" : l’opération attend une nouvelle heure. Demandez au médecin si le patient reste à jeun.";
   default->"Bed "+bed+": the operation has a new room or time. Open the patient's record to read it. / Lit "+bed+" : l’opération a une nouvelle salle ou une nouvelle heure. Ouvrez le dossier du patient pour la lire.";};
  // Said in every message, so news that comes late never reads as new. An event written by an earlier version has no times.
  if(p.get("changedAt") instanceof String at){
   String planned=p.get("operationAt") instanceof String t?t:null;
   if(Boolean.TRUE.equals(p.get("passed"))&&planned!=null){
    boolean cancelled="CANCELLED".equals(kind);
    title="Late news: "+(cancelled?"operation cancelled / Information tardive : opération annulée":"operation moved / Information tardive : opération déplacée");
    body="Bed "+bed+": the operation "+(cancelled?"planned for "+planned+" was cancelled":"was moved to "+planned)+". Changed on "+at+". That time has passed: open the patient's record and ask the doctor what is still to do, also whether the patient may eat and drink."
     +" / Lit "+bed+" : l’opération "+(cancelled?"prévue le "+planned+" a été annulée":"a été déplacée au "+planned)+". Changement du "+at+". Cette heure est passée : ouvrez le dossier du patient et demandez au médecin ce qui reste à faire, et si le patient peut manger et boire.";
   }else{
    String en=" Changed on "+at+(planned==null?"":"; time of the operation: "+planned)+".",fr=" Changement du "+at+(planned==null?"":" ; heure de l’opération : "+planned)+".";
    body=body.replace(" / Lit ",en+" / Lit ")+fr;
   }
  }
  List<Map<String,Object>> out=new ArrayList<>();
  for(Object one:people){
   UUID to=UUID.fromString(String.valueOf(one));
   out.add(Map.of("commandId",UUID.nameUUIDFromBytes((e.eventId()+"|"+to).getBytes(StandardCharsets.UTF_8)).toString(),"recipientRef",to.toString(),"title",title,"body",body,"severity","HIGH","locale","en","link",PAGE));
  }
  return out;
 }
 /** An outage leaves the event waiting; the people already told get no second message on the next try. */
 @Override public void publish(Event e)throws Exception{
  for(var body:requests(e)){
   ServiceReader.Reply reply;
   try{reply=inbox.post(new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of()),COMPOSE,body);}
   catch(SafetyRefused r){throw new ClinicalOutboxDispatcher.Unavailable("M37_UNAVAILABLE");}
   var answer=ContentJson.object(reply.body());
   // M37 answers this only for the same command whose message has since moved on.
   if(reply.status()==409&&"idempotency_result_superseded".equals(answer.get("error")))continue;
   if(reply.status()!=201||!"M37".equals(answer.get("module"))||!"MESSAGE".equals(answer.get("recordType"))||!e.facilityId().toString().equals(answer.get("facility"))){
    LOG.log(System.Logger.Level.ERROR,"Theatre change not taken by M37 (event "+e.eventId()+", attempt "+e.attempt()+"); dead-lettered after 10 attempts");
    throw new IllegalStateException("M37 refused the message");
   }
  }
 }

 /** One round over the hospitals; one that fails does not stop the others and is tried again on the next round. Returns the rounds that ended well. */
 static int round(List<TrustedAccessContext> identities,ServiceReader theatre,NursingHttpHandler.ScopedConnections connections,String ref,Clock clock){
  int ran=0;
  for(var a:identities)try{
   // The last day is always read again: a patient who came to a bed since then is told of too. After an outage it starts where the last reading ended.
   Instant day=clock.instant().minus(Duration.ofHours(24)),mark=NursingDb.<Instant>tx(connections.forActor(a),c->readThrough(c,a)),since=mark==null||mark.isAfter(day)?day:mark;
   for(boolean more=true;more;){
    // Not found: theatre runs an older version. That is not a good round, so the timer shows as late.
    Object answer=theatre.get(a,PATH+"?since="+since).orElseThrow(()->new SafetyRefused("unavailable"));
    for(Change x:changes(answer))NursingDb.tx(connections.forActor(a),c->keep(c,a,x,ref,clock.instant()));
    var said=ContentJson.object(answer);Instant through=instant(said.get("readThrough"));
    // An earlier version of theatre answers the last day and names no moment: the place stays, so nothing is passed over.
    if(through!=null)NursingDb.<Void>tx(connections.forActor(a),c->{readUpTo(c,a,through);return null;});
    more=Boolean.TRUE.equals(said.get("more"))&&through!=null&&through.isAfter(since);
    if(more)since=through;
   }
   ran++;BackgroundTimers.done(BackgroundTimers.THEATRE,a.facilityId());
  }catch(RuntimeException e){LOG.log(System.Logger.Level.WARNING,"Theatre changes were not read for one facility ("+(e instanceof SafetyRefused?e.getMessage():e.getClass().getName())+"); they are read again on the next round");}
  return ran;
 }
 /**
  * Starts the reading and the sending. Null, with a warning, when M10, either connection or the list of hospitals (the one of the task reminders) is missing:
  * the ward then sees a changed operation only when it opens the patient's record. The caller closes nothing: both loops end with the process.
  */
 public static AutoCloseable start(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,NursingHttpHandler.ScopedConnections connections,String facilities,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  String effect=": the ward gets no message when theatre moves or cancels an operation.";
  try{
   var ref=new NursingModuleGate(env::get).authorizationRef();
   if(ref.isEmpty()||facilities==null||facilities.isBlank()||env.keySet().stream().noneMatch(k->k.startsWith(CaesareanTheatreRelay.PREFIX))||env.keySet().stream().noneMatch(k->k.startsWith(ALERTS))){
    warnings.add(CaesareanTheatreRelay.PREFIX+"*, "+ALERTS+"* or "+NursingReminderSweepWorker.FACILITIES+" is not configured"+effect);return null;
   }
   List<TrustedAccessContext> identities=new ArrayList<>();
   for(String f:new LinkedHashSet<>(List.of(facilities.split(","))))identities.add(new TrustedAccessContext(tenant,UUID.fromString(f.strip()),SENDER,Set.of(),Set.of()));
   var theatre=new ServiceReader.Https(env,CaesareanTheatreRelay.PREFIX,CaesareanTheatreRelay.PERMISSIONS,cell,tenant,clock);
   var relay=new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(2)),Set.of(AGGREGATE),
    new TheatreChangeRelay(new ServiceReader.Https(env,ALERTS,Set.of("m37:create"),cell,tenant,clock)),clock);
   Runnable waiting=()->identities.forEach(a->BackgroundTimers.waiting(BackgroundTimers.THEATRE,EVERY,a.facilityId()));
   waiting.run();
   var pool=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"theatre-changes");t.setDaemon(true);return t;});
   // Two copies of the service may run; only the active one does background work.
   pool.scheduleWithFixedDelay(()->{if(BackgroundWorkGate.active())round(identities,theatre,connections,ref.get(),clock);else waiting.run();},EVERY.toMillis(),EVERY.toMillis(),TimeUnit.MILLISECONDS);
   relay.start(Duration.ofSeconds(5));
   return pool::shutdownNow;
  }catch(IllegalArgumentException e){warnings.add("The settings of the theatre changes are invalid"+effect);return null;}
 }
}
