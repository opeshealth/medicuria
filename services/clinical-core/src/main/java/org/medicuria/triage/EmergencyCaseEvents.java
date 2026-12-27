package org.medicuria.triage;

import org.medicuria.registration.api.ChartRecords;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * Emergency case events (V710 + R710; drawing 10-emergency.html): arrival mode, list stage (treatment, observation, leaving), observation bed,
 * observation review, outcome and documents of one emergency case. Each is a new append-only row written with its consultation_audit row and a
 * references-only outbox event in one transaction. Idempotent by commandId: a replay answers the stored event, the same id with other content is
 * refused (command_id_reused). The latest row of a kind is the current value; the board groups the department's day.
 * Connections are scoped to the actor's tenant and facility; capability, patient coverage and the open case are checked by the HTTP handler.
 */
public final class EmergencyCaseEvents {
 public static final String AGGREGATE="emergency_case_event",RECORDED="emergency.case.event.recorded";
 public static final Set<String> KINDS=Set.of("ARRIVAL_MODE","STAGE","OBS_BED","OBS_REVIEW","OUTCOME","DOCUMENT","CARE_NOTE","ESCALATION","SECOND_OPINION","OUTCOME_CONFIRMED",
  "HANDOVER_SENT","HANDOVER_ACCEPTED","MORTUARY_SENT","POLICE_CASE");
 /** V1169: the hand-off steps that follow an outcome. */
 static final Set<String> HANDOFFS=Set.of("HANDOVER_SENT","HANDOVER_ACCEPTED","MORTUARY_SENT");
 private static final int MAX_DUE_MINUTES=1440;
 /** V840: who an escalation calls. */
 public static final Set<String> ESCALATE_TO=Set.of("DOCTOR","CHARGE");
 public static final Set<String> STAGES=Set.of("TREATMENT","OBSERVATION","LEAVING");
 public static final Set<String> OUTCOMES=Set.of("DISCHARGED","ADMITTED","TRANSFERRED","DECEASED","DEAD_ON_ARRIVAL","LEFT_AGAINST_ADVICE","LEFT_UNSEEN","ABSCONDED");
 /** Died here, or brought in already dead: the same death form and mortuary steps. */
 static final Set<String> DEATHS=Set.of("DECEASED","DEAD_ON_ARRIVAL");
 private static final Pattern CODE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9 _./-]{0,39}$");

 /** party, sealNumber and dueAt are the V1169 members: who receives, the mortuary seal, and when the next observation review is due. */
 public record Event(UUID eventId,UUID caseId,UUID patientId,String kind,String code,String note,UUID recordedBy,Instant recordedAt,String party,String sealNumber,Instant dueAt){
  public Event(UUID eventId,UUID caseId,UUID patientId,String kind,String code,String note,UUID recordedBy,Instant recordedAt){
   this(eventId,caseId,patientId,kind,code,note,recordedBy,recordedAt,null,null,null);
  }
 }
 /** The optional members of a step (V1169); dueMinutes counts from the moment of recording. */
 public record Extra(String party,String sealNumber,Integer dueMinutes){static final Extra NONE=new Extra(null,null,null);}
 public record Result(Event event,boolean replayed){}
 /** The current values of one case: the latest event of each kind. */
 public record CaseState(UUID caseId,UUID patientId,String arrivalMode,String stage,String observationBed,String outcome,Instant outcomeAt,Instant lastAt,
   UUID outcomeBy,Instant outcomeConfirmedAt,UUID outcomeConfirmedBy,String secondOpinion,Instant secondOpinionAt,UUID secondOpinionBy,Instant reviewDueAt,
   String handoverTo,Instant handoverSentAt,UUID handoverSentBy,Instant handoverAcceptedAt,Instant mortuarySentAt,
   /** The plan written with the observation bed, while the patient is in observation without an outcome. */String observationPlan){}
 public record Board(List<CaseState> cases,Map<String,Integer> arrivalsByMode,Map<String,Map<String,Integer>> outcomesBySex,int observationBedsInUse,List<Event> deaths){}

 private final org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections;
 public EmergencyCaseEvents(org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}
 private org.medicuria.facility.api.StayEnding stay=org.medicuria.facility.api.StayEnding.NONE;
 /** What stops the medicines of a patient whose death is confirmed here, as on the ward. */
 public EmergencyCaseEvents stay(org.medicuria.facility.api.StayEnding ending){this.stay=Objects.requireNonNull(ending);return this;}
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
   // V1310: the reference of the police request when there is one, and always what was brought and by whom.
   case "POLICE_CASE"->{if(n==null)throw new IllegalArgumentException("note");}
   // V1169: who receives is the party member (checked in extra()); the note is optional.
   case "HANDOVER_SENT","HANDOVER_ACCEPTED","MORTUARY_SENT"->{if(code!=null)throw new IllegalArgumentException("code");}
   default->{if(n==null)throw new IllegalArgumentException("note");if(code!=null)throw new IllegalArgumentException("code");}
  }
  return new String[]{code,n};
 }
 private static String label(String raw,int max,String name){
  String s=raw==null?null:raw.strip();
  if(s!=null&&(s.isEmpty()||s.length()>max||s.chars().anyMatch(ch->ch<32)))throw new IllegalArgumentException(name);
  return s;
 }
 /** Checks the V1169 members against the kind: a hand-off names its receiver, only the mortuary step has a seal, only observation steps a due time. */
 static Extra extra(String kind,String code,Extra raw){
  Extra x=raw==null?Extra.NONE:raw;
  String party=label(x.party(),160,"party"),seal=label(x.sealNumber(),60,"sealNumber");
  if(HANDOFFS.contains(kind)!=(party!=null))throw new IllegalArgumentException("party");
  if("MORTUARY_SENT".equals(kind)!=(seal!=null))throw new IllegalArgumentException("sealNumber");
  Integer due=x.dueMinutes();
  if(due!=null&&(due<1||due>MAX_DUE_MINUTES||!("OBS_REVIEW".equals(kind)||"OBS_BED".equals(kind)||"STAGE".equals(kind)&&"OBSERVATION".equals(code))))throw new IllegalArgumentException("dueMinutes");
  return new Extra(party,seal,due);
 }
 /** The digest of a step without V1169 members is the one it always had, so a replay across the upgrade still matches. */
 static String digest(UUID caseId,UUID patientId,String kind,String code,String note,Extra x){
  String base=digest(caseId,patientId,kind,code,note);
  if(x.party()==null&&x.sealNumber()==null&&x.dueMinutes()==null)return base;
  try{
   return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(String.join("\u001f",base,String.valueOf(x.party()),String.valueOf(x.sealNumber()),String.valueOf(x.dueMinutes())).getBytes(StandardCharsets.UTF_8)));
  }catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 static String digest(UUID caseId,UUID patientId,String kind,String code,String note){
  try{
   var md=MessageDigest.getInstance("SHA-256");
   return HexFormat.of().formatHex(md.digest(String.join("\u001f",caseId.toString(),patientId.toString(),kind,String.valueOf(code),String.valueOf(note)).getBytes(StandardCharsets.UTF_8)));
  }catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }

 private static final String COLS="event_id,case_id,patient_id,kind,code,note,recorded_by,recorded_at,party,seal_number,due_at";
 private static Event event(ResultSet r) throws SQLException {
  Timestamp due=r.getTimestamp(11);
  return new Event(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getString(4),r.getString(5),r.getString(6),
   r.getObject(7,UUID.class),r.getTimestamp(8).toInstant(),r.getString(9),r.getString(10),due==null?null:due.toInstant());
 }

 /** Every event of one case, oldest first (the per-casualty history). */
 public List<Event> history(UUID caseId){
  return tx(c->SafetySql.query(c,"SELECT "+COLS+" FROM emergency_case_events WHERE case_id=? ORDER BY recorded_at,event_id LIMIT 500",EmergencyCaseEvents::event,caseId));
 }

 /** Who came with the patient, as written at the arrival (V740); relationship and telephone may be missing. */
 public record Companion(UUID patientId,String name,String relationship,String phone){}
 public Optional<Companion> companion(UUID caseId){
  return tx(c->SafetySql.one(c,"SELECT patient_id,companion_name,relationship,phone FROM m03_emergency_intake_companions WHERE case_id=?",
   r->new Companion(r.getObject(1,UUID.class),r.getString(2),r.getString(3),r.getString(4)),caseId));
 }

 /** The most events one patient's timeline gives. */
 public static final int PATIENT_EVENTS=500;
 /** REC-14: the emergency events of one patient over every case, newest first, with those of a record merged into this one. The read is recorded with it. */
 public List<Event> ofPatient(TrustedAccessContext a,UUID patient){
  return tx(c->{
   var rows=SafetySql.query(c,"SELECT "+COLS+" FROM emergency_case_events e WHERE "+ChartRecords.belongs("emergency_case_events","e.event_id::text","e.patient_id")
    +" ORDER BY recorded_at DESC,event_id LIMIT "+(PATIENT_EVENTS+1),EmergencyCaseEvents::event,patient,patient,patient);
   if(!rows.isEmpty())org.medicuria.persistence.RecordReadAudit.write(c,a,patient,"chart:read");
   return rows;
  });
 }

 /**
  * Whether this facility already recorded emergency steps for this case of this patient. A case handed over to the doctor is no longer open triage
  * work, but its treatment, observation, outcome and hand-off are still recorded on it.
  */
 public boolean known(UUID caseId,UUID patientId){
  return tx(c->SafetySql.one(c,"SELECT 1 FROM emergency_case_events WHERE case_id=? AND patient_id=? LIMIT 1",r->1,caseId,patientId).isPresent());
 }

 /** Record one event of an open case of this patient (checked by the caller). */
 public Result record(TrustedAccessContext a,UUID command,UUID caseId,UUID patientId,String kind,String rawCode,String rawNote,Instant now){
  return record(a,command,caseId,patientId,kind,rawCode,rawNote,Extra.NONE,now);
 }
 /** The same with the V1169 members (receiver, mortuary seal, minutes until the next observation review). */
 public Result record(TrustedAccessContext a,UUID command,UUID caseId,UUID patientId,String kind,String rawCode,String rawNote,Extra rawExtra,Instant now){
  if(command==null||caseId==null||patientId==null)throw new IllegalArgumentException("record");
  String[] v=validate(kind,rawCode,rawNote);String code=v[0],note=v[1];
  Extra x=extra(kind,code,rawExtra);
  String digest=digest(caseId,patientId,kind,code,note,x);
  Instant due=x.dueMinutes()==null?null:now.plusSeconds(60L*x.dueMinutes());
  Result done=tx(c->{
   var prior=SafetySql.one(c,"SELECT "+COLS+",content_digest FROM emergency_case_events WHERE command_id=?",r->new Object[]{event(r),r.getString(12)},command);
   if(prior.isPresent()){
    Event e=(Event)prior.get()[0];
    if(!digest.equals(prior.get()[1])||!a.actorId().equals(e.recordedBy()))throw new ConsultationJdbc.Refused("command_id_reused");
    return new Result(e,true);
   }
   // One command at a time for a case, so two people cannot both send, accept or confirm the same step.
   SafetySql.one(c,"SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))::text",r->1,"emergency-case|"+a.tenantId()+"|"+a.facilityId()+"|"+caseId);
   if(HANDOFFS.contains(kind))handoff(c,a,caseId,kind);
   else if("OUTCOME_CONFIRMED".equals(kind)){
    // V845: the latest outcome, confirmed once. By somebody other than the person who recorded it when the hospital asks for that (V1219; the database checks the same).
    var last=SafetySql.one(c,"SELECT code,recorded_by,recorded_at FROM emergency_case_events WHERE case_id=? AND kind='OUTCOME' ORDER BY recorded_at DESC,event_id DESC LIMIT 1",
     r->new Object[]{r.getString(1),r.getObject(2,UUID.class),r.getTimestamp(3)},caseId).orElseThrow(()->new ConsultationJdbc.Refused("no_outcome"));
    if(!last[0].equals(code))throw new ConsultationJdbc.Refused("outcome_changed");
    if(a.actorId().equals(last[1])&&WorkflowRules.on(c,a,WorkflowRule.EMERGENCY_OUTCOME_SECOND_PERSON))throw new ConsultationJdbc.Refused("own_outcome");
    if(SafetySql.one(c,"SELECT 1 FROM emergency_case_events WHERE case_id=? AND kind='OUTCOME_CONFIRMED' AND recorded_at>=? LIMIT 1",r->1,caseId,last[2]).isPresent())
     throw new ConsultationJdbc.Refused("already_confirmed");
   }
   else if(!"OUTCOME".equals(kind)&&!"DOCUMENT".equals(kind)&&!"POLICE_CASE".equals(kind)){

    // Nothing but documents and the police case mark is added once the case has its outcome; a different outcome is a correction and is allowed.
    var closed=SafetySql.one(c,"SELECT 1 FROM emergency_case_events WHERE case_id=? AND kind='OUTCOME' LIMIT 1",r->1,caseId);
    if(closed.isPresent())throw new ConsultationJdbc.Refused("case_closed");
   }
   if("ARRIVAL_MODE".equals(kind)||"OBS_BED".equals(kind)){
    var set=EmergencySettings.current(c);
    if(!("ARRIVAL_MODE".equals(kind)?set.arrivalModes():set.observationBeds()).contains(code))throw new ConsultationJdbc.Refused("not_a_setting");
   }
   if("OBS_BED".equals(kind)){
    // One patient per observation bed: another open case whose latest bed is this one holds it, until that patient goes on to treatment or to leave.
    SafetySql.one(c,"SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))::text",r->1,"emergency-bed|"+a.tenantId()+"|"+a.facilityId()+"|"+code);
    var held=SafetySql.one(c,"SELECT b.case_id FROM (SELECT DISTINCT ON (case_id) case_id,code FROM emergency_case_events WHERE kind='OBS_BED' ORDER BY case_id,recorded_at DESC,event_id DESC) b "
      +"WHERE b.code=? AND b.case_id<>? AND NOT EXISTS (SELECT 1 FROM emergency_case_events o WHERE o.case_id=b.case_id AND o.kind='OUTCOME') "
      +"AND COALESCE((SELECT s.code FROM emergency_case_events s WHERE s.case_id=b.case_id AND s.kind='STAGE' ORDER BY s.recorded_at DESC,s.event_id DESC LIMIT 1),'OBSERVATION')='OBSERVATION' LIMIT 1",r->r.getObject(1,UUID.class),code,caseId);
    if(held.isPresent())throw new ConsultationJdbc.Refused("bed_in_use");
   }
   UUID id=UUID.randomUUID();
   SafetySql.exec(c,"INSERT INTO emergency_case_events (tenant_id,facility_id,event_id,command_id,case_id,patient_id,kind,code,note,content_digest,recorded_by,recorded_at,party,seal_number,due_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,caseId,patientId,kind,code,note,digest,a.actorId(),Timestamp.from(now),x.party(),x.sealNumber(),due==null?null:Timestamp.from(due));
   ConsultationJdbc.audit(c,a,caseId,patientId,"emergency.case."+kind.toLowerCase(Locale.ROOT),code,now);
   if("OUTCOME_CONFIRMED".equals(kind)&&TriageOutcomeClosure.GONE.contains(code))leaveQueues(c,a,caseId,patientId,code,now);
   // A confirmed death stops every open medicine order in this transaction, with its audit record and the stop for the pharmacy; if that fails, nothing is recorded.
   if("OUTCOME_CONFIRMED".equals(kind)&&DEATHS.contains(code))stay.stopMedicines(c,a,command,patientId,null,true,now);
   // References only: no note, no patient.
   SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),AGGREGATE,id,1,RECORDED,caseId,"{\"eventId\":\""+id+"\",\"caseId\":\""+caseId+"\",\"kind\":\""+kind+"\"}");
   return new Result(new Event(id,caseId,patientId,kind,code,note,a.actorId(),now,x.party(),x.sealNumber(),due),false);
  });
  if(!done.replayed()&&"OUTCOME_CONFIRMED".equals(kind)&&DEATHS.contains(code))stay.afterCommit(a,patientId);
  return done;
 }

 /** A patient who left or died waits for no doctor: the case's waiting tickets and held requests end with the confirmation. A consultation under way is the doctor's to end. */
 private static void leaveQueues(Connection c,TrustedAccessContext a,UUID caseId,UUID patientId,String outcome,Instant now) throws SQLException {
  ConsultationJdbc.lockPatient(c,a,patientId);
  String why="emergency outcome confirmed: "+outcome;
  for(UUID held:SafetySql.query(c,"SELECT hold_id FROM consultation_held_requests WHERE patient_id=? AND triage_case_id=? AND released_at IS NULL ORDER BY held_at,hold_id",r->r.getObject(1,UUID.class),patientId,caseId))
   ConsultationJdbc.closeHold(c,a,held,patientId,"NOT_NEEDED",null,"hold.dropped",why,now);
  for(UUID entry:SafetySql.query(c,"SELECT entry_id FROM consultation_queue_entries WHERE patient_id=? AND triage_case_id=? AND state IN ('WAITING','CALLED') FOR NO KEY UPDATE",r->r.getObject(1,UUID.class),patientId,caseId))
   ConsultationJdbc.remove(c,a,entry,patientId,why,now);
  // The person left when the outcome was recorded, not when it was confirmed: who came back in between is a new visit.
  Instant left=SafetySql.one(c,"SELECT max(recorded_at) FROM emergency_case_events WHERE case_id=? AND kind='OUTCOME'",r->r.getTimestamp(1),caseId).map(Timestamp::toInstant).orElse(now);
  ConsultationArrivals.departed(c,a,caseId,patientId,left,why,now);
 }

 /** V1169 rules of the hand-off steps (the database trigger emergency_handoff_guard checks the same). */
 private static void handoff(Connection c,TrustedAccessContext a,UUID caseId,String kind) throws SQLException {
  var outcome=SafetySql.one(c,"SELECT code,recorded_at FROM emergency_case_events WHERE case_id=? AND kind='OUTCOME' ORDER BY recorded_at DESC,event_id DESC LIMIT 1",
   r->new Object[]{r.getString(1),r.getTimestamp(2)},caseId).orElseThrow(()->new ConsultationJdbc.Refused("no_outcome"));
  if("MORTUARY_SENT".equals(kind)){
   if(!DEATHS.contains(outcome[0]))throw new ConsultationJdbc.Refused("wrong_outcome");
   if(SafetySql.one(c,"SELECT 1 FROM emergency_case_events WHERE case_id=? AND kind='OUTCOME_CONFIRMED' AND code=? AND recorded_at>=? LIMIT 1",r->1,caseId,outcome[0],outcome[1]).isEmpty())
    throw new ConsultationJdbc.Refused("not_confirmed");
   if(SafetySql.one(c,"SELECT 1 FROM emergency_case_events WHERE case_id=? AND kind='MORTUARY_SENT' LIMIT 1",r->1,caseId).isPresent())throw new ConsultationJdbc.Refused("already_sent");
   return;
  }
  if(!"ADMITTED".equals(outcome[0])&&!"TRANSFERRED".equals(outcome[0]))throw new ConsultationJdbc.Refused("wrong_outcome");
  var sent=SafetySql.one(c,"SELECT recorded_by,recorded_at FROM emergency_case_events WHERE case_id=? AND kind='HANDOVER_SENT' AND recorded_at>=? ORDER BY recorded_at DESC,event_id DESC LIMIT 1",
   r->new Object[]{r.getObject(1,UUID.class),r.getTimestamp(2)},caseId,outcome[1]);
  if("HANDOVER_SENT".equals(kind)){if(sent.isPresent())throw new ConsultationJdbc.Refused("already_sent");return;}
  if(sent.isEmpty())throw new ConsultationJdbc.Refused("no_handover");
  // The hospital says whether one person may send and accept (V1237 checks and stamps the same rule).
  if(a.actorId().equals(sent.get()[0])&&!WorkflowRules.on(c,a,WorkflowRule.TRIAGE_EMERGENCY_HANDOVER_SAME_PERSON))throw new ConsultationJdbc.Refused("own_handover");
  if(SafetySql.one(c,"SELECT 1 FROM emergency_case_events WHERE case_id=? AND kind='HANDOVER_ACCEPTED' AND recorded_at>=? LIMIT 1",r->1,caseId,sent.get()[1]).isPresent())
   throw new ConsultationJdbc.Refused("already_accepted");
 }

 /**
  * The department since {@code since} (the hospital's midnight): every case with an event today or still unfinished (last 7 days: no outcome, an outcome
  * nobody confirmed, a handover not accepted, or a confirmed death not yet sent to the mortuary),
  * arrivals by mode and outcomes by sex of today, the observation beds in use now and today's deaths. {@code sexOf} answers MALE, FEMALE or
  * null (not recorded) for a patient.
  */
 public Board board(Instant since,java.util.function.Function<Collection<UUID>,Map<UUID,String>> sexOf){
  return tx(c->{
   Instant week=since.minus(java.time.Duration.ofDays(7));
   // The newest rows are kept when a very busy department exceeds the limit; the fold needs them oldest first.
   var events=SafetySql.query(c,"SELECT "+COLS+" FROM (SELECT * FROM emergency_case_events e WHERE e.case_id IN (SELECT case_id FROM emergency_case_events WHERE recorded_at>=? "
     +"UNION SELECT x.case_id FROM emergency_case_events x WHERE x.recorded_at>=? AND ("
     // Nobody confirmed the latest outcome yet (or there is none).
     +"NOT EXISTS (SELECT 1 FROM emergency_case_events o WHERE o.case_id=x.case_id AND o.kind='OUTCOME_CONFIRMED' AND NOT EXISTS (SELECT 1 FROM emergency_case_events n WHERE n.case_id=x.case_id AND n.kind='OUTCOME' AND n.recorded_at>o.recorded_at)) "
     +"OR (x.kind='HANDOVER_SENT' AND NOT EXISTS (SELECT 1 FROM emergency_case_events h WHERE h.case_id=x.case_id AND h.kind='HANDOVER_ACCEPTED' AND h.recorded_at>=x.recorded_at)) "
     +"OR (x.kind='OUTCOME_CONFIRMED' AND x.code IN ('ADMITTED','TRANSFERRED') AND NOT EXISTS (SELECT 1 FROM emergency_case_events h WHERE h.case_id=x.case_id AND h.kind='HANDOVER_ACCEPTED')) "
     +"OR (x.kind='OUTCOME_CONFIRMED' AND x.code IN ('DECEASED','DEAD_ON_ARRIVAL') AND NOT EXISTS (SELECT 1 FROM emergency_case_events d WHERE d.case_id=x.case_id AND d.kind='MORTUARY_SENT')))) "
     +"ORDER BY e.recorded_at DESC,e.event_id DESC LIMIT 10000) k ORDER BY recorded_at,event_id",EmergencyCaseEvents::event,Timestamp.from(since),Timestamp.from(week));
   // Today's arrivals by mode come from the two intake tables: the events do not carry the mode.
   var b=fold(events,since,sexOf);
   var modes=new TreeMap<String,Integer>();
   SafetySql.query(c,"SELECT x.m,count(*) FROM (SELECT arrival_mode m FROM m03_emergency_intakes WHERE created_at>=? UNION ALL SELECT arrival_mode FROM m03_emergency_known_arrivals WHERE recorded_at>=?) x GROUP BY 1",r->modes.put(r.getString(1),r.getInt(2)),Timestamp.from(since),Timestamp.from(since));
   return new Board(b.cases(),modes,b.outcomesBySex(),b.observationBedsInUse(),b.deaths());
  });
 }

 /**
  * Builds the board from the event rows, oldest first: the last row of each kind is the current value.
  * Only rows since {@code since} count for the figures of the day. No I/O apart from {@code sexOf}.
  */
 static Board fold(List<Event> events,Instant since,java.util.function.Function<Collection<UUID>,Map<UUID,String>> sexOf){
  // The V1169 follow-up of each case: the latest row of outcome, confirmation, second opinion, review, handover and mortuary.
  Map<UUID,Map<String,Event>> last=new HashMap<>();
  Map<UUID,String[]> cur=new LinkedHashMap<>();Map<UUID,UUID> patient=new HashMap<>();Map<UUID,Instant[]> times=new HashMap<>();
  Map<String,Integer> arrivals=new TreeMap<>();List<Event> deaths=new ArrayList<>();Map<UUID,String> outcomeToday=new LinkedHashMap<>();
  for(var e:events){
   var s=cur.computeIfAbsent(e.caseId(),k->new String[4]);patient.put(e.caseId(),e.patientId());
   var t=times.computeIfAbsent(e.caseId(),k->new Instant[2]);t[1]=e.recordedAt();
   boolean today=!e.recordedAt().isBefore(since);
   var l=last.computeIfAbsent(e.caseId(),k->new HashMap<>());
   // A new outcome replaces the old one: its confirmation and handover start again.
   if("OUTCOME".equals(e.kind())){l.remove("OUTCOME_CONFIRMED");l.remove("HANDOVER_SENT");l.remove("HANDOVER_ACCEPTED");}
   l.put(e.kind(),e);
   // The latest observation step decides the next review; leaving observation ends it.
   if("OBS_REVIEW".equals(e.kind())||e.dueAt()!=null)l.put("due",e);
   if("OBS_BED".equals(e.kind())&&e.note()!=null&&!e.note().isBlank())l.put("plan",e);   // a later change of bed without a plan keeps the plan
   if("STAGE".equals(e.kind())&&!"OBSERVATION".equals(e.code())){l.remove("due");l.remove("plan");}
   switch(e.kind()){
    case "ARRIVAL_MODE"->{if(s[0]==null&&today)arrivals.merge(e.code(),1,Integer::sum);s[0]=e.code();}
    case "STAGE"->s[1]=e.code();
    case "OBS_BED"->s[2]=e.code();
    case "OUTCOME"->{s[3]=e.code();t[0]=e.recordedAt();if(today)outcomeToday.put(e.caseId(),e.code());}
    default->{}
   }
  }
  // A corrected outcome counts once, as its latest value; a death is listed by its latest outcome only.
  for(var e:events)if("OUTCOME".equals(e.kind())&&DEATHS.contains(String.valueOf(cur.get(e.caseId())[3]))&&e.recordedAt().equals(times.get(e.caseId())[0])&&!e.recordedAt().isBefore(since))deaths.add(e);
  var sex=sexOf.apply(outcomeToday.keySet().stream().map(patient::get).toList());
  Map<String,Map<String,Integer>> bySex=new TreeMap<>();
  for(var o:outcomeToday.entrySet()){
   String sx=sex.get(patient.get(o.getKey()));
   bySex.computeIfAbsent(o.getValue(),k->new TreeMap<>()).merge(sx==null?"NOT_RECORDED":sx,1,Integer::sum);
  }
  List<CaseState> cases=new ArrayList<>();int beds=0;
  for(var en:cur.entrySet()){
   var s=en.getValue();var t=times.get(en.getKey());
   var l=last.get(en.getKey());
   Event out=l.get("OUTCOME"),conf=l.get("OUTCOME_CONFIRMED"),second=l.get("SECOND_OPINION"),due=l.get("due"),sent=l.get("HANDOVER_SENT"),acc=l.get("HANDOVER_ACCEPTED"),mort=l.get("MORTUARY_SENT"),plan=l.get("plan");
   cases.add(new CaseState(en.getKey(),patient.get(en.getKey()),s[0],s[1],s[2],s[3],t[0],t[1],
    out==null?null:out.recordedBy(),conf==null?null:conf.recordedAt(),conf==null?null:conf.recordedBy(),
    second==null?null:second.code(),second==null?null:second.recordedAt(),second==null?null:second.recordedBy(),
    s[3]==null&&"OBSERVATION".equals(s[1])&&due!=null?due.dueAt():null,
    sent==null?null:sent.party(),sent==null?null:sent.recordedAt(),sent==null?null:sent.recordedBy(),acc==null?null:acc.recordedAt(),mort==null?null:mort.recordedAt(),
    s[3]==null&&"OBSERVATION".equals(s[1])&&plan!=null?plan.note():null));
   if(s[3]==null&&"OBSERVATION".equals(s[1])&&s[2]!=null)beds++;
  }
  return new Board(cases,arrivals,bySex,beds,deaths);
 }
}
