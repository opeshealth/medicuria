package org.medicuria.triage;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;

/**
 * Emergency case events (V710 + R710; drawing 10-emergency.html): arrival mode, list stage (treatment, observation, leaving), observation bed,
 * observation review, outcome and documents of one emergency case. Each is a new append-only row written with its consultation_audit row and a
 * references-only outbox event in one transaction. Idempotent by commandId: a replay answers the stored event, the same id with other content is
 * refused (command_id_reused). The latest row of a kind is the current value; the board groups the department's day.
 * Connections are scoped to the actor's tenant and facility; capability, patient coverage and the open case are checked by the HTTP handler.
 */
public final class EmergencyCaseEvents {
 public static final String AGGREGATE="emergency_case_event",RECORDED="emergency.case.event.recorded";
 public static final Set<String> KINDS=Set.of("ARRIVAL_MODE","STAGE","OBS_BED","OBS_REVIEW","OUTCOME","DOCUMENT","CARE_NOTE","ESCALATION","SECOND_OPINION","OUTCOME_CONFIRMED");
 /** V840: who an escalation calls. */
 public static final Set<String> ESCALATE_TO=Set.of("DOCTOR","CHARGE");
 public static final Set<String> STAGES=Set.of("TREATMENT","OBSERVATION","LEAVING");
 public static final Set<String> OUTCOMES=Set.of("DISCHARGED","ADMITTED","TRANSFERRED","DECEASED","LEFT_AGAINST_ADVICE","LEFT_UNSEEN","ABSCONDED");
 private static final Pattern CODE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9 _./-]{0,39}$");

 public record Event(UUID eventId,UUID caseId,UUID patientId,String kind,String code,String note,UUID recordedBy,Instant recordedAt){}
 public record Result(Event event,boolean replayed){}
 /** The current values of one case: the latest event of each kind. */
 public record CaseState(UUID caseId,UUID patientId,String arrivalMode,String stage,String observationBed,String outcome,Instant outcomeAt,Instant lastAt){}
 public record Board(List<CaseState> cases,Map<String,Integer> arrivalsByMode,Map<String,Map<String,Integer>> outcomesBySex,int observationBedsInUse,List<Event> deaths){}

 private final org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections;
 public EmergencyCaseEvents(org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}
 private interface Work<T>{T run(Connection c) throws SQLException;}
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   try{T out=work.run(c);c.commit();return out;}
   catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){/* the first failure is the one to report */}throw e;}
  }catch(SQLException e){throw new ConsultationJdbc.Refused(SafetySql.map(e));}
 }

 /** Checks kind, code and note against the V710 rules; returns the cleaned note (null when absent). */
 static String[] validate(String kind,String code,String note){
  if(kind==null||!KINDS.contains(kind))throw new IllegalArgumentException("kind");
  String n=note==null?null:note.strip();
  if(n!=null&&(n.isEmpty()||n.length()>2000||n.chars().anyMatch(ch->ch<32&&ch!='\n')))throw new IllegalArgumentException("note");
  if(code!=null&&!CODE.matcher(code).matches())throw new IllegalArgumentException("code");
  switch(kind){
   case "STAGE"->{if(code==null||!STAGES.contains(code))throw new IllegalArgumentException("code");}
   case "OUTCOME","OUTCOME_CONFIRMED"->{if(code==null||!OUTCOMES.contains(code))throw new IllegalArgumentException("code");}
   case "ARRIVAL_MODE","OBS_BED"->{if(code==null)throw new IllegalArgumentException("code");}
   case "ESCALATION"->{if(code==null||!ESCALATE_TO.contains(code)||n==null)throw new IllegalArgumentException(code==null||!ESCALATE_TO.contains(code)?"code":"note");}
   case "SECOND_OPINION"->{if(code==null)throw new IllegalArgumentException("code");if(n==null)throw new IllegalArgumentException("note");}
   default->{if(n==null)throw new IllegalArgumentException("note");if(code!=null)throw new IllegalArgumentException("code");}
  }
  return new String[]{code,n};
 }
 static String digest(UUID caseId,UUID patientId,String kind,String code,String note){
  try{
   var md=MessageDigest.getInstance("SHA-256");
   return HexFormat.of().formatHex(md.digest(String.join("\u001f",caseId.toString(),patientId.toString(),kind,String.valueOf(code),String.valueOf(note)).getBytes(StandardCharsets.UTF_8)));
  }catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }

 private static final String COLS="event_id,case_id,patient_id,kind,code,note,recorded_by,recorded_at";
 private static Event event(ResultSet r) throws SQLException {
  return new Event(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getString(4),r.getString(5),r.getString(6),
   r.getObject(7,UUID.class),r.getTimestamp(8).toInstant());
 }

 /** Every event of one case, oldest first (the per-casualty history). */
 public List<Event> history(UUID caseId){
  return tx(c->SafetySql.query(c,"SELECT "+COLS+" FROM emergency_case_events WHERE case_id=? ORDER BY recorded_at,event_id LIMIT 500",EmergencyCaseEvents::event,caseId));
 }

 /** Record one event of an open case of this patient (checked by the caller). */
 public Result record(TrustedAccessContext a,UUID command,UUID caseId,UUID patientId,String kind,String rawCode,String rawNote,Instant now){
  if(command==null||caseId==null||patientId==null)throw new IllegalArgumentException("record");
  String[] v=validate(kind,rawCode,rawNote);String code=v[0],note=v[1];
  String digest=digest(caseId,patientId,kind,code,note);
  return tx(c->{
   var prior=SafetySql.one(c,"SELECT "+COLS+",content_digest FROM emergency_case_events WHERE command_id=?",r->new Object[]{event(r),r.getString(9)},command);
   if(prior.isPresent()){
    Event e=(Event)prior.get()[0];
    if(!digest.equals(prior.get()[1])||!a.actorId().equals(e.recordedBy()))throw new ConsultationJdbc.Refused("command_id_reused");
    return new Result(e,true);
   }
   if("OUTCOME_CONFIRMED".equals(kind)){
    // V845: the latest outcome, confirmed once, by somebody other than the person who recorded it (the database checks the same).
    var last=SafetySql.one(c,"SELECT code,recorded_by,recorded_at FROM emergency_case_events WHERE case_id=? AND kind='OUTCOME' ORDER BY recorded_at DESC,event_id DESC LIMIT 1",
     r->new Object[]{r.getString(1),r.getObject(2,UUID.class),r.getTimestamp(3)},caseId).orElseThrow(()->new ConsultationJdbc.Refused("no_outcome"));
    if(!last[0].equals(code))throw new ConsultationJdbc.Refused("outcome_changed");
    if(a.actorId().equals(last[1]))throw new ConsultationJdbc.Refused("own_outcome");
    if(SafetySql.one(c,"SELECT 1 FROM emergency_case_events WHERE case_id=? AND kind='OUTCOME_CONFIRMED' AND recorded_at>=? LIMIT 1",r->1,caseId,last[2]).isPresent())
     throw new ConsultationJdbc.Refused("already_confirmed");
   }
   else if(!"OUTCOME".equals(kind)&&!"DOCUMENT".equals(kind)){

    // Nothing but documents is added once the case has its outcome; a different outcome is a correction and is allowed.
    var closed=SafetySql.one(c,"SELECT 1 FROM emergency_case_events WHERE case_id=? AND kind='OUTCOME' LIMIT 1",r->1,caseId);
    if(closed.isPresent())throw new ConsultationJdbc.Refused("case_closed");
   }
   if("ARRIVAL_MODE".equals(kind)||"OBS_BED".equals(kind)){
    var set=EmergencySettings.current(c);
    if(!("ARRIVAL_MODE".equals(kind)?set.arrivalModes():set.observationBeds()).contains(code))throw new ConsultationJdbc.Refused("not_a_setting");
   }
   if("OBS_BED".equals(kind)){
    // One patient per observation bed: another open case whose latest bed is this one holds it.
    SafetySql.one(c,"SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))::text",r->1,"emergency-bed|"+a.tenantId()+"|"+a.facilityId()+"|"+code);
    var held=SafetySql.one(c,"SELECT b.case_id FROM (SELECT DISTINCT ON (case_id) case_id,code FROM emergency_case_events WHERE kind='OBS_BED' ORDER BY case_id,recorded_at DESC,event_id DESC) b "
      +"WHERE b.code=? AND b.case_id<>? AND NOT EXISTS (SELECT 1 FROM emergency_case_events o WHERE o.case_id=b.case_id AND o.kind='OUTCOME') LIMIT 1",r->r.getObject(1,UUID.class),code,caseId);
    if(held.isPresent())throw new ConsultationJdbc.Refused("bed_in_use");
   }
   UUID id=UUID.randomUUID();
   SafetySql.exec(c,"INSERT INTO emergency_case_events (tenant_id,facility_id,event_id,command_id,case_id,patient_id,kind,code,note,content_digest,recorded_by,recorded_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,caseId,patientId,kind,code,note,digest,a.actorId(),Timestamp.from(now));
   ConsultationJdbc.audit(c,a,caseId,patientId,"emergency.case."+kind.toLowerCase(Locale.ROOT),code,now);
   // References only: no note, no patient.
   SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),AGGREGATE,id,1,RECORDED,caseId,"{\"eventId\":\""+id+"\",\"caseId\":\""+caseId+"\",\"kind\":\""+kind+"\"}");
   return new Result(new Event(id,caseId,patientId,kind,code,note,a.actorId(),now),false);
  });
 }

 /**
  * The department since {@code since} (the hospital's midnight): every case with an event today or still without an outcome (last 7 days),
  * arrivals by mode and outcomes by sex of today, the observation beds in use now and today's deaths. {@code sexOf} answers MALE, FEMALE or
  * null (not recorded) for a patient.
  */
 public Board board(Instant since,java.util.function.Function<Collection<UUID>,Map<UUID,String>> sexOf){
  return tx(c->{
   Instant week=since.minus(java.time.Duration.ofDays(7));
   var events=SafetySql.query(c,"SELECT "+COLS+" FROM emergency_case_events e WHERE e.case_id IN (SELECT case_id FROM emergency_case_events WHERE recorded_at>=? "
     +"UNION SELECT x.case_id FROM emergency_case_events x WHERE x.recorded_at>=? AND NOT EXISTS (SELECT 1 FROM emergency_case_events o WHERE o.case_id=x.case_id AND o.kind='OUTCOME')) "
     +"ORDER BY e.recorded_at,e.event_id LIMIT 5000",EmergencyCaseEvents::event,Timestamp.from(since),Timestamp.from(week));
   return fold(events,since,sexOf);
  });
 }

 static Board fold(List<Event> events,Instant since,java.util.function.Function<Collection<UUID>,Map<UUID,String>> sexOf){
  Map<UUID,String[]> cur=new LinkedHashMap<>();Map<UUID,UUID> patient=new HashMap<>();Map<UUID,Instant[]> times=new HashMap<>();
  Map<String,Integer> arrivals=new TreeMap<>();List<Event> deaths=new ArrayList<>();Map<UUID,String> outcomeToday=new LinkedHashMap<>();
  for(var e:events){
   var s=cur.computeIfAbsent(e.caseId(),k->new String[4]);patient.put(e.caseId(),e.patientId());
   var t=times.computeIfAbsent(e.caseId(),k->new Instant[2]);t[1]=e.recordedAt();
   boolean today=!e.recordedAt().isBefore(since);
   switch(e.kind()){
    case "ARRIVAL_MODE"->{if(s[0]==null&&today)arrivals.merge(e.code(),1,Integer::sum);s[0]=e.code();}
    case "STAGE"->s[1]=e.code();
    case "OBS_BED"->s[2]=e.code();
    case "OUTCOME"->{s[3]=e.code();t[0]=e.recordedAt();if(today)outcomeToday.put(e.caseId(),e.code());}
    default->{}
   }
  }
  // A corrected outcome counts once, as its latest value; a death is listed by its latest outcome only.
  for(var e:events)if("OUTCOME".equals(e.kind())&&"DECEASED".equals(cur.get(e.caseId())[3])&&e.recordedAt().equals(times.get(e.caseId())[0])&&!e.recordedAt().isBefore(since))deaths.add(e);
  var sex=sexOf.apply(outcomeToday.keySet().stream().map(patient::get).toList());
  Map<String,Map<String,Integer>> bySex=new TreeMap<>();
  for(var o:outcomeToday.entrySet()){
   String sx=sex.get(patient.get(o.getKey()));
   bySex.computeIfAbsent(o.getValue(),k->new TreeMap<>()).merge(sx==null?"NOT_RECORDED":sx,1,Integer::sum);
  }
  List<CaseState> cases=new ArrayList<>();int beds=0;
  for(var en:cur.entrySet()){
   var s=en.getValue();var t=times.get(en.getKey());
   cases.add(new CaseState(en.getKey(),patient.get(en.getKey()),s[0],s[1],s[2],s[3],t[0],t[1]));
   if(s[3]==null&&"OBSERVATION".equals(s[1])&&s[2]!=null)beds++;
  }
  return new Board(cases,arrivals,bySex,beds,deaths);
 }
}
