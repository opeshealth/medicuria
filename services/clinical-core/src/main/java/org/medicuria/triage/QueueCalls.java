package org.medicuria.triage;

import java.sql.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.laboratory.api.LabPatientCallReads;
import org.medicuria.safety.ContentJson;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;

/**
 * Calling patients (V490 + R490, owner request 2026-12-09). Every call, call again and unanswered call is recorded with who called, when, the
 * patient's queue number and the door of the consultation point. The door is the administrator's configuration of the point (never assumed) and
 * the number is the one the arrival record issued that day (V484). A call that reaches the patient also leaves one references-only outbox event
 * ({@value #EVENT}) for the patient message relay (QueueCallRelay -> M37: SMS or push, fail closed).
 * What leaves this class for a waiting room or a patient is a number and a door: never a name, never a patient id on the display.
 * The connections are already scoped to the actor's tenant and facility; capability checks belong to the caller (QueueCallHttpHandler).
 */
public final class QueueCalls {
 public static final String AGGREGATE="consultation_call",EVENT="consultation.queue.called";
 public static final Set<String> OUTCOMES=Set.of("CALLED","RECALLED","NO_ANSWER"),STAGES=Set.of("TRIAGE","CONSULTATION");
 /** A laboratory call for a sample. Recorded by the laboratory (M11), only shown here, so it is never a stage this class records. */
 public static final String LABORATORY="LABORATORY";
 /** Install default of how long a call stays on the waiting-room display and in the patient's live status; the hospital's own value is m03.queueDisplay.callShownMinutes. */
 public static final Duration SHOWN=Duration.ofMinutes(15);
 /** The moment before which a call is no longer shown, by the hospital's setting in force: one rule for the screen, the patient's phone and the laboratory's calls. */
 private static Instant shownSince(Connection c,Instant now) throws SQLException {return now.minus(Duration.ofMinutes((Integer)ArrivalOption.CALL_SHOWN_MINUTES.in(c)));}
 private static final Pattern DOOR=Pattern.compile("^[^\\p{Cntrl}<>]{1,24}$");
 public record Call(UUID callId,String stage,UUID subject,UUID patient,UUID pointId,Integer queueNumber,String door,String outcome,UUID calledBy,Instant calledAt){}
 /** block and floor (V506) are typed by the administrator like the door; null until set. */
 public record Point(UUID pointId,String code,String nameEn,String nameFr,String door,boolean active,int revision,String block,String floor){
  public Point(UUID pointId,String code,String nameEn,String nameFr,String door,boolean active,int revision){this(pointId,code,nameEn,nameFr,door,active,revision,null,null);}
 }
 /** The display carries numbers and doors only. */
 public record Shown(UUID callId,int queueNumber,String door,String outcome,String stage,Instant calledAt){}
 /**
  * {@code earlier}: the ticket numbers already called today at this point and no longer on the "now calling" list, newest first, at most
  * the facility's {@value #EARLIER_KEY} (drawing 4-reception, "Earlier · Déjà appelés"). Numbers only.
  */
 public record Display(Point point,List<Shown> called,List<Integer> waiting,int waitingWithoutNumber,List<Integer> earlier){
  public Display(Point point,List<Shown> called,List<Integer> waiting,int waitingWithoutNumber){this(point,called,waiting,waitingWithoutNumber,List.of());}
 }
 /** Facility setting (V1154): how many earlier numbers the display lists. Registered in registers/facility-settings.d/queue-display.json. */
 public static final String EARLIER_KEY="m03.queueDisplay.earlierCount";
 /** Install default of {@value #EARLIER_KEY} (keep in step with the register) and its allowed range; 0 lists no number (the line shows a dash). */
 public static final int EARLIER_DEFAULT=6,EARLIER_MAX=20;
 public static final String DISPLAY_SETTINGS_EVENT_ACTION="display.settings_changed";
 private static final Pattern REASON=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 /** The setting in force: version 0 (with no author) while the facility uses the install default. */
 public record DisplaySettings(int earlierCount,long version,Instant changedAt,UUID changedBy,String reasonCode){}
 public record SettingsOutcome(boolean replayed,long version){}
 public record PatientStatus(Integer queueNumber,Call call){}

 private final BedOccupancyJdbc.Connections connections;
 public QueueCalls(BedOccupancyJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}
 private interface Work<T>{T run(Connection c) throws SQLException;}
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   try{T out=work.run(c);c.commit();return out;}
   catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){/* the first failure is the one to report */}throw e;}
  }catch(SQLException e){throw new ConsultationJdbc.Refused(SafetySql.map(e));}
 }

 /** A door as the administrator typed it, trimmed; null clears it. Refuses control characters, angle brackets and more than 24 characters. */
 public static String door(String raw){
  if(raw==null)return null;
  String v=raw.strip();
  if(v.isEmpty())return null;
  if(!DOOR.matcher(v).matches())throw new IllegalArgumentException("door");
  return v;
 }
 /** CALL on a ticket already called before (also after an unanswered call) is a call again. */
 static String outcome(String action,boolean calledBefore){
  return switch(action){
   case "CALL"->calledBefore?"RECALLED":"CALLED";
   case "NO_ANSWER"->"NO_ANSWER";
   default->null;
  };
 }

 // ---- recording
 /**
  * Records the doctor's call of a consultation queue entry inside the transaction that changed the entry (ConsultationJdbc.act), so the call,
  * its door and the patient message stand or fall with the state change. Other actions record nothing.
  */
 static Call consultation(Connection c,TrustedAccessContext a,UUID entryId,String action,Instant now) throws SQLException {
  if(!"CALL".equals(action)&&!"NO_ANSWER".equals(action))return null;
  var row=SafetySql.one(c,"SELECT patient_id,point_id FROM consultation_queue_entries WHERE entry_id=?",r->new UUID[]{r.getObject(1,UUID.class),r.getObject(2,UUID.class)},entryId)
   .orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
  boolean before=SafetySql.one(c,"SELECT 1 FROM consultation_queue_calls WHERE subject_id=? AND stage='CONSULTATION' AND outcome<>'NO_ANSWER' LIMIT 1",r->1,entryId).isPresent();
  return record(c,a,UUID.randomUUID(),"CONSULTATION",entryId,row[0],row[1],outcome(action,before),now);
 }

 /**
  * Records a committed triage call (QUEUE_CALL, QUEUE_RECALL, QUEUE_PATIENT_UNAVAILABLE). The door is the one of the consultation point the caller
  * is assigned to as nurse or triage officer when there is exactly one; otherwise the point of this case's earlier call; otherwise no door.
  * The triage command id is the call's command id, so a replayed command records nothing twice.
  */
 public Call triage(TrustedAccessContext a,UUID command,UUID caseId,UUID patient,String outcome,Instant now){
  if(command==null||caseId==null||patient==null||!OUTCOMES.contains(outcome))throw new ConsultationJdbc.Refused("invalid_request");
  return tx(c->{
   var prior=SafetySql.one(c,CALL+"WHERE command_id=?",QueueCalls::call,command);
   if(prior.isPresent())return prior.get();
   var mine=SafetySql.query(c,"SELECT s.point_id FROM consultation_point_staff s JOIN consultation_points p ON p.tenant_id=s.tenant_id AND p.facility_id=s.facility_id AND p.point_id=s.point_id "
     +"WHERE s.staff_id=? AND s.removed_at IS NULL AND s.staff_role IN ('NURSE','TRIAGE_OFFICER') AND p.active GROUP BY s.point_id",r->r.getObject(1,UUID.class),a.actorId());
   UUID point=mine.size()==1?mine.get(0):SafetySql.one(c,"SELECT point_id FROM consultation_queue_calls WHERE subject_id=? AND stage='TRIAGE' AND point_id IS NOT NULL ORDER BY called_at DESC LIMIT 1",
     r->r.getObject(1,UUID.class),caseId).orElse(null);
   Call call=record(c,a,command,"TRIAGE",caseId,patient,point,outcome,now);
   // The doctor's call has the audit of the queue step that made it; this one is a transaction of its own.
   ConsultationJdbc.audit(c,a,call.callId(),patient,"triage.call_recorded",outcome,now);
   return call;
  });
 }

 private static Call record(Connection c,TrustedAccessContext a,UUID command,String stage,UUID subject,UUID patient,UUID point,String outcome,Instant now) throws SQLException {
  // A point without a door label is legal (V490). SafetySql.one cannot carry a null column, so the label is read as a list.
  String door=point==null?null:SafetySql.query(c,"SELECT door_label FROM consultation_points WHERE point_id=?",r->r.getString(1),point).stream().filter(Objects::nonNull).findFirst().orElse(null);
  Integer number=number(c,patient,point,now);
  UUID id=UUID.randomUUID();
  SafetySql.exec(c,"INSERT INTO consultation_queue_calls (tenant_id,facility_id,call_id,command_id,stage,subject_id,patient_id,point_id,queue_number,door_label,outcome,called_by,called_at) "
    +"VALUES (?,?,?,?,?,?,?,?::uuid,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),id,command,stage,subject,patient,point==null?null:point.toString(),number,door,outcome,a.actorId(),now);
  var call=new Call(id,stage,subject,patient,point,number,door,outcome,a.actorId(),now);
  if(!"NO_ANSWER".equals(outcome)){
   SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,1,?,1,?,?::jsonb)",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),AGGREGATE,id,EVENT,subject,ContentJson.canonical(payload(call,(Integer)ArrivalOption.CALL_SHOWN_MINUTES.in(c))));
  }
  return call;
 }
 /** References only: no name, no contact, no clinical content. {@code shownMinutes} is the hospital's setting when the patient was called: the relay, which reads no database, drops an older call. */
 static Map<String,Object> payload(Call call,int shownMinutes){
  var p=new LinkedHashMap<String,Object>();
  p.put("callId",call.callId().toString());p.put("patientId",call.patient().toString());p.put("stage",call.stage());p.put("outcome",call.outcome());
  p.put("queueNumber",call.queueNumber()==null?null:call.queueNumber().longValue());p.put("door",call.door());
  p.put("pointId",call.pointId()==null?null:call.pointId().toString());p.put("calledAt",call.calledAt().toString());
  p.put("shownMinutes",(long)shownMinutes);
  return p;
 }
 /**
  * The number the patient holds now: the latest arrival not cancelled in the last day, at this point first. Read under a savepoint so an
  * unreadable arrival record leaves the call without a number instead of undoing it.
  */
 private static Integer number(Connection c,UUID patient,UUID point,Instant now) throws SQLException {
  Savepoint before=c.setSavepoint();
  try{
   Integer n=SafetySql.one(c,"SELECT queue_number FROM consultation_arrivals WHERE patient_id=? AND state<>'CANCELLED' AND recorded_at<=?::timestamptz AND recorded_at>?::timestamptz-interval '1 day' "
     +"ORDER BY (point_id IS NOT DISTINCT FROM ?::uuid) DESC,recorded_at DESC LIMIT 1",r->r.getInt(1),patient,now,now,point==null?null:point.toString()).orElse(null);
   c.releaseSavepoint(before);
   return n;
  }catch(SQLException unreadable){c.rollback(before);return null;}
 }

 // ---- reading
 private static final String CALL="SELECT call_id,stage,subject_id,patient_id,point_id,queue_number,door_label,outcome,called_by,called_at FROM consultation_queue_calls ";
 private static Call call(ResultSet r) throws SQLException {
  int n=r.getInt(6);Integer number=r.wasNull()?null:n;
  return new Call(r.getObject(1,UUID.class),r.getString(2),r.getObject(3,UUID.class),r.getObject(4,UUID.class),r.getObject(5,UUID.class),number,r.getString(7),r.getString(8),
   r.getObject(9,UUID.class),r.getTimestamp(10).toInstant());
 }
 private static final String POINT="SELECT point_id,code,name_en,name_fr,door_label,active,revision,block_label,floor_label FROM consultation_points ";
 private static Point point(ResultSet r) throws SQLException {
  return new Point(r.getObject(1,UUID.class),r.getString(2),r.getString(3),r.getString(4),r.getString(5),r.getBoolean(6),r.getInt(7),r.getString(8),r.getString(9));
 }
 public List<Point> points(){return tx(c->SafetySql.query(c,POINT+"ORDER BY active DESC,name_en,code",QueueCalls::point));}
 public boolean assigned(UUID actor,UUID point){
  return tx(c->SafetySql.one(c,"SELECT 1 FROM consultation_point_staff WHERE point_id=? AND staff_id=? AND removed_at IS NULL LIMIT 1",r->1,point,actor).isPresent());
 }
 /** The calls a patient at this point should see now, latest first, and the numbers still waiting. Only rows with a number are shown. */
 public Display display(UUID pointId,Instant now){
  // Without the hospital's zone (tests, older callers) the day is the UTC day; the HTTP route passes the hospital's own day start.
  return display(pointId,now,java.time.LocalDate.ofInstant(now,java.time.ZoneOffset.UTC).atStartOfDay(java.time.ZoneOffset.UTC).toInstant());
 }
 /**
  * Queue numbers start again every day, so a visit left open on an earlier day would put a second "G-011" on the screen. The people of today are
  * shown, and those who came during the night before. The doctor's own list still holds the older visits.
  */
 static final Duration NIGHT=Duration.ofHours(12);
 static Instant waitingFrom(Instant now,Instant dayStart){Instant night=now.minus(NIGHT);return dayStart.isBefore(night)?dayStart:night;}
 /**
  * As {@link #display(UUID,Instant)}; {@code dayStart} is the start of today in the hospital's time zone (FacilityZone), from which the
  * earlier numbers are counted.
  */
 public Display display(UUID pointId,Instant now,Instant dayStart){
  return tx(c->{
   var p=SafetySql.one(c,POINT+"WHERE point_id=?",QueueCalls::point,pointId).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
   // The latest call of each ticket; it is shown while it is recent, was not unanswered and (for the doctor's call) the ticket is still called.
   var called=SafetySql.query(c,"SELECT call_id,queue_number,door_label,outcome,stage,called_at FROM ("
     +"SELECT DISTINCT ON (k.subject_id) k.* FROM consultation_queue_calls k WHERE k.point_id=? AND k.called_at>?::timestamptz ORDER BY k.subject_id,k.called_at DESC,k.call_id) latest "
     +"WHERE outcome<>'NO_ANSWER' AND queue_number IS NOT NULL AND (stage<>'CONSULTATION' OR EXISTS (SELECT 1 FROM consultation_queue_entries e WHERE e.entry_id=latest.subject_id AND e.state='CALLED')) "
     +"ORDER BY called_at DESC,call_id LIMIT 8",
    r->new Shown(r.getObject(1,UUID.class),r.getInt(2),r.getString(3),r.getString(4),r.getString(5),r.getTimestamp(6).toInstant()),pointId,shownSince(c,now));
   called=withLaboratory(c,called,pointId,now);
   var waiting=SafetySql.query(c,"SELECT (SELECT a.queue_number FROM consultation_arrivals a WHERE a.tenant_id=q.tenant_id AND a.facility_id=q.facility_id AND a.patient_id=q.patient_id "
     +"AND a.state<>'CANCELLED' AND a.recorded_at<=q.queued_at AND a.recorded_at>q.queued_at-interval '1 day' ORDER BY (a.point_id=q.point_id) DESC,a.recorded_at DESC LIMIT 1) "
     +"FROM consultation_queue_entries q WHERE q.point_id=? AND q.state='WAITING' AND q.queued_at>=?::timestamptz ORDER BY q.emergency DESC,q.queued_at,q.entry_id LIMIT 60",
    r->{int n=r.getInt(1);return r.wasNull()?0:n;},pointId,waitingFrom(now,dayStart));
   List<Integer> numbers=waiting.stream().filter(n->n>0).toList();
   // Earlier · Déjà appelés: the latest real call (not an unanswered one) of each ticket called today, newest first, minus the numbers still
   // on the "now calling" list. A few extra rows are read so that removing those still leaves up to the setting's count.
   int count=displaySettings(c).earlierCount();
   List<Integer> earlier=List.of();
   if(count>0){
    Set<Integer> onScreen=new HashSet<>();for(Shown s:called)onScreen.add(s.queueNumber());
    earlier=SafetySql.query(c,"SELECT queue_number FROM (SELECT DISTINCT ON (k.subject_id) k.queue_number,k.called_at,k.call_id FROM consultation_queue_calls k "
      +"WHERE k.point_id=? AND k.called_at>=?::timestamptz AND k.called_at<=?::timestamptz AND k.outcome IN ('CALLED','RECALLED') AND k.queue_number IS NOT NULL "
      +"ORDER BY k.subject_id,k.called_at DESC,k.call_id) latest ORDER BY called_at DESC,call_id LIMIT ?",
     r->r.getInt(1),pointId,dayStart,now,count+called.size()).stream().filter(n->!onScreen.contains(n)).distinct().limit(count).toList();
   }
   return new Display(p,called,numbers,waiting.size()-numbers.size(),earlier);
  });
 }
 /**
  * Adds the laboratory's current calls (M11 public read) of patients whose latest arrival today is at this point: the number they hold and
  * "laboratory", nothing else. A patient without a number is not shown, as for every other call. Newest first, at most 8.
  */
 private static List<Shown> withLaboratory(Connection c,List<Shown> called,UUID pointId,Instant now) throws SQLException {
  var all=new ArrayList<Shown>(called);
  for(var k:LabPatientCallReads.active(c,null,shownSince(c,now),20)){
   var held=SafetySql.query(c,"SELECT queue_number,point_id FROM consultation_arrivals WHERE patient_id=? AND state<>'CANCELLED' AND recorded_at<=?::timestamptz AND recorded_at>?::timestamptz-interval '1 day' "
     +"ORDER BY recorded_at DESC LIMIT 1",r->new Object[]{r.getInt(1),r.getObject(2,UUID.class)},k.patientId(),now,now);
   if(held.isEmpty()||(Integer)held.get(0)[0]<1||!pointId.equals(held.get(0)[1]))continue;
   all.add(new Shown(k.callId(),(Integer)held.get(0)[0],null,k.again()?"RECALLED":"CALLED",LABORATORY,k.calledAt()));
  }
  all.sort(Comparator.comparing(Shown::calledAt).reversed());
  return all.size()>8?List.copyOf(all.subList(0,8)):all;
 }
 /** The patient's number today and the call they should act on now (recent and not unanswered), if any. */
 public PatientStatus patient(UUID patient,Instant now){
  return tx(c->{
   Integer number=number(c,patient,null,now);Instant since=shownSince(c,now);
   var latest=SafetySql.one(c,CALL+"WHERE patient_id=? AND called_at>?::timestamptz ORDER BY called_at DESC,call_id LIMIT 1",QueueCalls::call,patient,since)
    .filter(k->!"NO_ANSWER".equals(k.outcome())).orElse(null);
   // The newer of the two calls: the queue's own, or the laboratory's.
   var lab=LabPatientCallReads.active(c,patient,since,1);
   if(!lab.isEmpty()&&(latest==null||lab.get(0).calledAt().isAfter(latest.calledAt()))){
    var l=lab.get(0);latest=new Call(l.callId(),LABORATORY,l.orderId(),patient,null,number,null,l.again()?"RECALLED":"CALLED",null,l.calledAt());
   }
   return new PatientStatus(number,latest);
  });
 }
 /**
  * The call a ticket's holder should act on now (recent, not unanswered), for a consultation queue entry or a triage case. For the public self
  * check-in status (ConsultationArrivalHttpHandler self/status), which knows the arrival's entry id: it adds the door and the call time.
  */
 public Optional<Call> current(UUID subject,Instant now){
  if(subject==null)return Optional.empty();
  return tx(c->SafetySql.one(c,CALL+"WHERE subject_id=? AND called_at>?::timestamptz ORDER BY called_at DESC,call_id LIMIT 1",QueueCalls::call,subject,shownSince(c,now))
   .filter(k->!"NO_ANSWER".equals(k.outcome())));
 }
 /** The calls of one ticket, oldest first: the attempt history staff see for a recall. */
 public List<Call> history(UUID subject){
  return tx(c->SafetySql.query(c,CALL+"WHERE subject_id=? ORDER BY called_at,call_id LIMIT 50",QueueCalls::call,subject));
 }

 // ---- waiting-room display setting (V1154)
 private static DisplaySettings displaySettings(Connection c) throws SQLException {
  // Row level security limits the rows to the connection's tenant and facility.
  return SafetySql.one(c,"SELECT earlier_count,version,changed_at,changed_by,reason_code FROM consultation_display_settings ORDER BY version DESC LIMIT 1",
   r->new DisplaySettings(r.getInt(1),r.getLong(2),r.getTimestamp(3).toInstant(),r.getObject(4,UUID.class),r.getString(5)))
   .orElse(new DisplaySettings(EARLIER_DEFAULT,0,null,null,null));
 }
 /** The setting in force for the connection's facility. */
 public DisplaySettings displaySettings(){return tx(QueueCalls::displaySettings);}
 /**
  * A new version of the display setting (consultation:manage at the caller). {@code seenVersion} is the version the administrator saw (0 = the
  * default); another version in force is {@code stale_revision}. The same command with the same values answers as a replay, with other values
  * {@code conflict}. The setting row and its consultation_audit row are written in one transaction.
  */
 public SettingsOutcome changeDisplaySettings(TrustedAccessContext a,UUID command,long seenVersion,int earlierCount,String reasonCode,Instant now){
  if(command==null||seenVersion<0||earlierCount<0||earlierCount>EARLIER_MAX||reasonCode==null||!REASON.matcher(reasonCode).matches())throw new IllegalArgumentException("settings");
  return tx(c->{
   // One writer per facility at a time, so versions stay gap-free.
   SafetySql.one(c,"SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(?,0))) l",r->1,"m03-display-settings|"+a.tenantId()+"|"+a.facilityId());
   var replay=SafetySql.one(c,"SELECT version,earlier_count,changed_by,reason_code FROM consultation_display_settings WHERE command_id=?",
    r->new DisplaySettings(r.getInt(2),r.getLong(1),null,r.getObject(3,UUID.class),r.getString(4)),command);
   if(replay.isPresent()){
    var o=replay.get();
    if(o.version()!=seenVersion+1||o.earlierCount()!=earlierCount||!a.actorId().equals(o.changedBy())||!reasonCode.equals(o.reasonCode()))throw new ConsultationJdbc.Refused("conflict");
    return new SettingsOutcome(true,o.version());
   }
   if(displaySettings(c).version()!=seenVersion)throw new ConsultationJdbc.Refused("stale_revision");
   long version=seenVersion+1;
   SafetySql.exec(c,"INSERT INTO consultation_display_settings(tenant_id,facility_id,version,command_id,earlier_count,reason_code,changed_by,changed_at) VALUES(?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),version,command,earlierCount,reasonCode,a.actorId(),now);
   SafetySql.exec(c,"INSERT INTO consultation_audit (tenant_id,facility_id,audit_id,subject_id,patient_id,action,actor_id,reason,occurred_at) VALUES (?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),a.facilityId(),null,DISPLAY_SETTINGS_EVENT_ACTION,a.actorId(),reasonCode+"; earlierCount="+earlierCount,now);
   return new SettingsOutcome(false,version);
  });
 }

 // ---- administration
 /** Sets or clears the door of a point (consultation:manage at the caller). Same revision rule as every other change of a point. */
 public int setDoor(TrustedAccessContext a,UUID point,int expected,String door,Instant now){return setPlace(a,point,expected,door,null,null,now);}
 /**
  * Sets the door and, when given, the block and floor of a point (V506). A null block or floor keeps the stored value; an empty Optional clears
  * it. Same 24-character rule as the door. One revision step and one audit row for the whole change.
  */
 public int setPlace(TrustedAccessContext a,UUID point,int expected,String door,Optional<String> block,Optional<String> floor,Instant now){
  String value=door(door);
  String b=block==null?null:door(block.orElse(null)),f=floor==null?null:door(floor.orElse(null));
  StringBuilder sql=new StringBuilder("UPDATE consultation_points SET door_label=?");
  var args=new ArrayList<Object>();args.add(value);
  if(block!=null){sql.append(",block_label=?");args.add(b);}
  if(floor!=null){sql.append(",floor_label=?");args.add(f);}
  sql.append(",revision=revision+1,updated_by=?,updated_at=? WHERE point_id=?");
  args.add(a.actorId());args.add(now);args.add(point);
  String reason=block==null&&floor==null?value:"door="+(value==null?"":value)+(block==null?"":"; block="+(b==null?"":b))+(floor==null?"":"; floor="+(f==null?"":f));
  return tx(c->{
   int revision=SafetySql.one(c,"SELECT revision FROM consultation_points WHERE point_id=? FOR NO KEY UPDATE",r->r.getInt(1),point).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
   if(revision!=expected)throw new ConsultationJdbc.Refused("stale_revision");
   SafetySql.exec(c,sql.toString(),args.toArray());
   SafetySql.exec(c,"INSERT INTO consultation_audit (tenant_id,facility_id,audit_id,subject_id,patient_id,action,actor_id,reason,occurred_at) VALUES (?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),point,null,block==null&&floor==null?"point.door_set":"point.place_set",a.actorId(),reason,now);
   return expected+1;
  });
 }
}
