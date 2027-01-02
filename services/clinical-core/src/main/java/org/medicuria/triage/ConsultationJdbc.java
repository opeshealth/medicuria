package org.medicuria.triage;

import java.security.SecureRandom;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.imaging.api.ImagingOrderReads;
import org.medicuria.laboratory.api.LabCriticalReads;
import org.medicuria.laboratory.api.LabOrderReads;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;

/**
 * Consultation points, their staff and their patient queues (V421 + R421). The connections are already scoped to the actor's tenant and facility.
 * Capability and patient-scope checks belong to the caller (ConsultationHttpHandler, the triage command hook, eligibility); this class keeps the data rules.
 */
public final class ConsultationJdbc {
 public static final class Refused extends RuntimeException {
  public Refused(String code){super(code);}
  public String code(){return getMessage();}
 }
 /**
  * A request to queue a patient. {@code reasonForVisit} and {@code triagedAt} are copied from the triage case when the ticket is written
  * (V508), so the doctor's list never reads every triage case: the arrival reason and the moment the assessment was signed. Null without triage.
  */
 public record NewEntry(UUID patient,UUID pointId,String source,UUID triageCaseId,UUID encounterId,String priorityCode,boolean emergency,String paymentState,String reasonForVisit,Instant triagedAt){
  public NewEntry(UUID patient,UUID pointId,String source,UUID triageCaseId,UUID encounterId,String priorityCode,boolean emergency,String paymentState){
   this(patient,pointId,source,triageCaseId,encounterId,priorityCode,emergency,paymentState,null,null);
  }
  /** The same request carrying the triage case's reason for the visit and sign time (unchanged when there is no case). */
  NewEntry withTriage(TriageCase c){
   return c==null?this:new NewEntry(patient,pointId,source,triageCaseId,encounterId,priorityCode,emergency,paymentState,ConsultationJdbc.reasonForVisit(c),ConsultationJdbc.triagedAt(c));
  }
 }
 /** Longest reason for the visit a ticket keeps (V508 CHECK). */
 static final int REASON_MAX=200;
 /**
  * The complaint the nurse wrote at triage, else the case's arrival reason, as one line for the list: control characters and runs of white space become one space, at most 200 characters
  * (cut on a whole character, ending with "\u2026"). Null when the case has none.
  */
 static String reasonForVisit(TriageCase c){
  if(c==null)return null;
  String said=oneLine(TriageReadService.complaint(c.metadata()));
  return said!=null?said:oneLine(c.metadata().get("arrivalReason"));
 }
 private static String oneLine(String raw){
  if(raw==null)return null;
  String line=raw.replaceAll("[\\p{Cntrl}\\s]+"," ").strip();
  if(line.isEmpty())return null;
  if(line.codePointCount(0,line.length())<=REASON_MAX)return line;
  return line.substring(0,line.offsetByCodePoints(0,REASON_MAX-1)).stripTrailing()+"\u2026";
 }
 /** When the assessment was signed (metadata attestedAt, written by the signature); null when unsigned or unreadable. */
 static Instant triagedAt(TriageCase c){
  String at=c==null||!c.assessedSigned()?null:c.metadata().get("attestedAt");
  if(at==null)return null;
  try{return Instant.parse(at);}catch(java.time.format.DateTimeParseException unreadable){return null;}
 }
 /**
  * {@code moved}: the patient's live ticket at another point was closed and this one opened in its place (V500). {@code pointId}: the point the
  * patient is expected at, which is the point of the ticket or of the held request and not always the point asked for.
  */
 public record Enqueued(UUID entryId,boolean created,String state,boolean moved,UUID pointId){}
 /** Why a ticket ended when the patient was sent to another point; ConsultationArrivals reads the moment of the move from it. */
 static final String MOVED="moved to another consultation point";
 /** A held request that was closed before it could be queued (replaced, or queued already): nothing is placed for it. Never answered to a caller. */
 static final class HoldSpent extends RuntimeException {
  HoldSpent(){super("held request already closed");}
 }
 /** The answer to a queue action. {@code replay}: this command id was already carried out and this is its first answer (V500). */
 public record Acted(UUID entryId,String state,int revision,UUID encounterId,boolean replay){}
 public record Staff(UUID staffId,String role,String displayName){}
 public record Point(UUID pointId,String code,String nameEn,String nameFr,String department,boolean active,int revision,String qrToken,List<Staff> staff){}
 public record Entry(UUID entryId,UUID patient,UUID pointId,String pointCode,String pointNameEn,String pointNameFr,String source,String state,int revision,UUID triageCaseId,UUID encounterId,
  String priorityCode,boolean emergency,String paymentState,Instant queuedAt,Instant calledAt,Instant startedAt,UUID startedBy,String reasonForVisit,Instant triagedAt,String pausedReason,Instant pausedAt){}
 public static final Set<String> SOURCES=Set.of("SCAN","TRIAGE","REGISTRATION"),ROLES=Set.of("DOCTOR","NURSE","TRIAGE_OFFICER");
 private static final String LIVE="('WAITING','CALLED','IN_CONSULTATION')";
 private static final SecureRandom RANDOM=new SecureRandom();
 private final BedOccupancyJdbc.Connections connections;
 public ConsultationJdbc(BedOccupancyJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}

 private interface Work<T>{T run(Connection c) throws SQLException;}
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   try{T out=work.run(c);c.commit();return out;}
   catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){/* the first failure is the one to report */}throw e;}
  }catch(SQLException e){throw new Refused(SafetySql.map(e));}
 }
 static void audit(Connection c,TrustedAccessContext a,UUID subject,UUID patient,String action,String reason,Instant now) throws SQLException {
  SafetySql.exec(c,"INSERT INTO consultation_audit (tenant_id,facility_id,audit_id,subject_id,patient_id,action,actor_id,reason,occurred_at) VALUES (?,?,?,?,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),subject,patient,action,a.actorId(),reason,now);
 }
 private static String token(){byte[] b=new byte[32];RANDOM.nextBytes(b);return Base64.getUrlEncoder().withoutPadding().encodeToString(b);}
 /** One patient's tickets and held requests change one at a time: every transaction that writes either takes this lock first (released at commit or rollback). */
 static void lockPatient(Connection c,TrustedAccessContext a,UUID patient) throws SQLException {
  SafetySql.one(c,"SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))::text",r->1,"consultation|"+a.tenantId()+"|"+a.facilityId()+"|"+patient);
 }
 /**
  * Closes one open held request (V488: the release columns, once) and writes the audit row that says why. False when it was closed already, and
  * then nothing is written. The closing time is never before the time the request was held.
  */
 static boolean closeHold(Connection c,TrustedAccessContext a,UUID hold,UUID patient,String outcome,UUID entry,String action,String reason,Instant now) throws SQLException {
  if(SafetySql.exec(c,"UPDATE consultation_held_requests SET released_by=?,released_at=GREATEST(?::timestamptz,held_at),release_outcome=?,release_entry_id=?::uuid,"
    // V1237: a request that ran out is told apart from one that was no longer wanted, so reception can list it and send the patient again.
    +"expired_at="+("hold.expired".equals(action)?"GREATEST(?::timestamptz,held_at)":"?::timestamptz")+" WHERE hold_id=? AND released_at IS NULL",
    a.actorId(),Timestamp.from(now),outcome,text(entry),"hold.expired".equals(action)?now.toString():null,hold)==0)return false;
  audit(c,a,hold,patient,action,reason,now);
  return true;
 }
 /** Takes a waiting ticket off the queue on the caller's transaction, with the reason in the ticket and in the audit. */
 static void remove(Connection c,TrustedAccessContext a,UUID entry,UUID patient,String why,Instant now) throws SQLException {
  SafetySql.exec(c,"UPDATE consultation_queue_entries SET state='REMOVED',ended_at=?,end_reason=?,revision=revision+1,updated_by=?,updated_at=? WHERE entry_id=?",now,why,a.actorId(),now,entry);
  audit(c,a,entry,patient,"queue.remove",why,now);
 }
 /** In the transaction that gives the patient a ticket at a point: a request held for that point became this ticket, a request held for another point is replaced by it. */
 private static void settleHolds(Connection c,TrustedAccessContext a,UUID patient,UUID point,UUID entry,Instant now) throws SQLException {
  for(var held:SafetySql.query(c,"SELECT hold_id,point_id FROM consultation_held_requests WHERE patient_id=? AND released_at IS NULL ORDER BY held_at,hold_id",
     r->Map.entry(r.getObject(1,UUID.class),r.getObject(2,UUID.class)),patient)){
   if(held.getValue().equals(point))closeHold(c,a,held.getKey(),patient,"QUEUED",entry,"hold.queued",null,now);
   else closeHold(c,a,held.getKey(),patient,"NOT_NEEDED",null,"hold.superseded","the patient was queued at another consultation point",now);
  }
 }

 /** A finished ticket whose patient may still have an open triage case. */
 record FinishedCase(UUID patient,UUID caseId,UUID entryId,Instant endedAt){}
 /** The next of them after ({@code after}, {@code entry}), oldest first; a case with a live ticket is left out. The case itself is read by the caller. */
 List<FinishedCase> finishedOfOpenPatients(Instant after,UUID entry,int most){
  return tx(c->SafetySql.query(c,"SELECT q.patient_id,q.triage_case_id,q.entry_id,q.ended_at FROM medicuria_triage_open_patients o "
    +"JOIN consultation_queue_entries q ON q.tenant_id=o.tenant_id AND q.facility_id=o.facility_id AND q.patient_id=o.patient_id "
    +"WHERE q.state='COMPLETED' AND q.triage_case_id IS NOT NULL AND q.ended_at IS NOT NULL AND (q.ended_at,q.entry_id)>(?,?) "
    +"AND NOT EXISTS (SELECT 1 FROM consultation_queue_entries l WHERE l.tenant_id=q.tenant_id AND l.facility_id=q.facility_id AND l.triage_case_id=q.triage_case_id AND l.state IN "+LIVE+") "
    +"ORDER BY q.ended_at,q.entry_id LIMIT ?",
   r->new FinishedCase(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getTimestamp(4).toInstant()),Timestamp.from(after),entry,most));
 }

 // ---- points
 public List<Point> points(){
  return tx(c->{
   Map<UUID,List<Staff>> staff=new HashMap<>();
   for(var row:SafetySql.query(c,"SELECT point_id,staff_id,staff_role,display_name FROM consultation_point_staff WHERE removed_at IS NULL ORDER BY staff_role,display_name,staff_id",
      r->Map.entry(r.getObject(1,UUID.class),new Staff(r.getObject(2,UUID.class),r.getString(3),r.getString(4)))))
    staff.computeIfAbsent(row.getKey(),k->new ArrayList<>()).add(row.getValue());
   return SafetySql.query(c,"SELECT point_id,code,name_en,name_fr,department,active,revision,qr_token FROM consultation_points ORDER BY active DESC,name_en,code",
    r->new Point(r.getObject(1,UUID.class),r.getString(2),r.getString(3),r.getString(4),r.getString(5),r.getBoolean(6),r.getInt(7),r.getString(8),staff.getOrDefault(r.getObject(1,UUID.class),List.of())));
  });
 }
 public Optional<Point> byToken(String qrToken){return points().stream().filter(p->p.qrToken().equals(qrToken)).findFirst();}
 public Optional<Point> point(UUID id){return points().stream().filter(p->p.pointId().equals(id)).findFirst();}
 /** Creates a point with its own QR token. A code already in use is refused; a retry answers the same point. */
 public Point create(TrustedAccessContext a,UUID command,String code,String nameEn,String nameFr,String department,Instant now){
  UUID id=tx(c->{
   var prior=SafetySql.one(c,"SELECT point_id,code FROM consultation_points WHERE command_id=?",r->Map.entry(r.getObject(1,UUID.class),r.getString(2)),command);
   if(prior.isPresent()){if(!prior.get().getValue().equals(code))throw new Refused("command_id_reused");return prior.get().getKey();}
   if(SafetySql.one(c,"SELECT 1 FROM consultation_points WHERE code=?",r->1,code).isPresent())throw new Refused("code_in_use");
   UUID created=UUID.randomUUID();
   SafetySql.exec(c,"INSERT INTO consultation_points (tenant_id,facility_id,point_id,command_id,code,name_en,name_fr,department,qr_token,created_by,created_at,updated_by,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),created,command,code,nameEn,nameFr,department,token(),a.actorId(),now,a.actorId(),now);
   audit(c,a,created,null,"point.created",null,now);
   return created;
  });
  return point(id).orElseThrow(()->new Refused("not_found"));
 }
 private static int lock(Connection c,UUID point) throws SQLException {
  return SafetySql.one(c,"SELECT revision FROM consultation_points WHERE point_id=? FOR NO KEY UPDATE",r->r.getInt(1),point).orElseThrow(()->new Refused("not_found"));
 }
 /** Changes the names or switches a point off, on the revision the caller saw. */
 public int update(TrustedAccessContext a,UUID point,int expected,String nameEn,String nameFr,String department,boolean active,Instant now){
  return tx(c->{
   if(lock(c,point)!=expected)throw new Refused("stale_revision");
   SafetySql.exec(c,"UPDATE consultation_points SET name_en=?,name_fr=?,department=?,active=?,revision=revision+1,updated_by=?,updated_at=? WHERE point_id=?",nameEn,nameFr,department,active,a.actorId(),now,point);
   audit(c,a,point,null,"point.updated",active?null:"inactive",now);
   return expected+1;
  });
 }
 /** Gives a point a new QR token. The printed code stops working at once. */
 public Point rotate(TrustedAccessContext a,UUID point,int expected,Instant now){
  tx(c->{
   if(lock(c,point)!=expected)throw new Refused("stale_revision");
   SafetySql.exec(c,"UPDATE consultation_points SET qr_token=?,revision=revision+1,updated_by=?,updated_at=? WHERE point_id=?",token(),a.actorId(),now,point);
   audit(c,a,point,null,"point.qr_rotated",null,now);
   return null;
  });
  return point(point).orElseThrow(()->new Refused("not_found"));
 }
 /** Puts a staff member on a point. Already there is a success without a second row. */
 public int assign(TrustedAccessContext a,UUID point,Staff s,Instant now){
  return tx(c->{
   int revision=lock(c,point);
   if(SafetySql.one(c,"SELECT 1 FROM consultation_point_staff WHERE point_id=? AND staff_id=? AND staff_role=? AND removed_at IS NULL",r->1,point,s.staffId(),s.role()).isPresent())return revision;
   SafetySql.exec(c,"INSERT INTO consultation_point_staff (tenant_id,facility_id,assignment_id,point_id,staff_id,staff_role,display_name,assigned_by,assigned_at) VALUES (?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),point,s.staffId(),s.role(),s.displayName(),a.actorId(),now);
   audit(c,a,point,null,"point.staff_assigned",s.role()+" "+s.staffId(),now);
   return revision;
  });
 }
 /** Takes a staff member off a point. The row is kept with its end; not there is a success too. */
 public int unassign(TrustedAccessContext a,UUID point,UUID staff,String role,Instant now){
  return tx(c->{
   int revision=lock(c,point);
   if(SafetySql.exec(c,"UPDATE consultation_point_staff SET removed_by=?,removed_at=? WHERE point_id=? AND staff_id=? AND staff_role=? AND removed_at IS NULL",a.actorId(),now,point,staff,role)>0)
    audit(c,a,point,null,"point.staff_removed",role+" "+staff,now);
   return revision;
  });
 }

 /** The eligibility gate (ConsultationEligibility): who assigns a patient calls {@code admit}; only an eligible patient is enqueued. */
 @FunctionalInterface public interface Admission { Enqueued admit(TrustedAccessContext a,NewEntry e,Instant now); }
 private Admission admission;
 ConsultationJdbc gated(Admission gate){this.admission=gate;return this;}
 public Enqueued admit(TrustedAccessContext a,NewEntry e,Instant now){return admission==null?enqueue(a,e,now):admission.admit(a,e,now);}
 /** Whether this visit already has a ticket that is live or was completed, at any point: a request held for it is then no longer needed (V500). */
 boolean queuedForCase(UUID patient,UUID triageCase){
  return tx(c->SafetySql.one(c,"SELECT 1 FROM consultation_queue_entries WHERE patient_id=? AND triage_case_id=? AND state<>'REMOVED' LIMIT 1",r->1,patient,triageCase).isPresent());
 }
 /** The patient's live ticket, wherever it is. */
 public Optional<Entry> liveFor(UUID patient){
  return tx(c->SafetySql.one(c,ENTRY+"WHERE e.patient_id=? AND e.state IN "+LIVE,ConsultationJdbc::entry,patient));
 }
 /** The visits in which a consultation of this patient was finished, other than for the ticket's own triage case: they belong to an earlier arrival. */
 public Set<UUID> finishedVisits(Entry ticket){
  return tx(c->Set.copyOf(SafetySql.query(c,"SELECT DISTINCT encounter_id FROM consultation_queue_entries WHERE patient_id=? AND state='COMPLETED' AND encounter_id IS NOT NULL AND entry_id<>? AND (triage_case_id IS NULL OR triage_case_id IS DISTINCT FROM ?::uuid)",
   r->r.getObject(1,UUID.class),ticket.patient(),ticket.entryId(),text(ticket.triageCaseId()))));
 }
 /** The consultation a doctor finished for this triage case, the latest if there were several. */
 public Optional<Entry> consultedFor(UUID patient,UUID triageCase){
  return tx(c->SafetySql.one(c,ENTRY+"WHERE e.patient_id=? AND e.triage_case_id=? AND e.state='COMPLETED' ORDER BY e.ended_at DESC,e.entry_id LIMIT 1",ConsultationJdbc::entry,patient,triageCase));
 }
 /** The latest finished consultation of a patient at one point, and how it was paid as the ticket recorded it (null: not recorded). */
 public record Earlier(UUID pointId,Instant endedAt,String paymentState){}
 /** One line per point, newest first, for the days a return counts as a follow-up (V1340); none when the hospital set 0. */
 public List<Earlier> earlierFor(UUID patient,Instant now){
  return tx(c->{
   int days=homeSettings(c).followUpDays();
   if(days==0)return List.of();
   return SafetySql.query(c,"SELECT point_id,ended_at,payment_state FROM (SELECT DISTINCT ON (point_id) point_id,ended_at,payment_state FROM consultation_queue_entries "
     +"WHERE patient_id=? AND state='COMPLETED' AND ended_at>=? ORDER BY point_id,ended_at DESC) x ORDER BY ended_at DESC LIMIT 20",
    r->new Earlier(r.getObject(1,UUID.class),instant(r,2),r.getString(3)),patient,now.minus(days,java.time.temporal.ChronoUnit.DAYS));
  });
 }
 /** How many of a member of staff's own consultations one answer shows. */
 public static final int OWN_CONSULTATIONS=100;
 /** The consultations this member of staff started and has not finished, newest first, so that a long list never loses the patient being seen now: what the chart reopens after a reload. One more than is shown is read, so the caller can tell that there are more. */
 public List<Entry> inConsultationBy(UUID staff){
  return tx(c->SafetySql.query(c,ENTRY+"WHERE e.state='IN_CONSULTATION' AND e.started_by=? ORDER BY e.started_at DESC,e.entry_id DESC LIMIT "+(OWN_CONSULTATIONS+1),ConsultationJdbc::entry,staff));
 }
 // ---- the doctor's own stages (My work: "Awaiting investigations" and "Completed")
 /** A laboratory order or imaging request this doctor made whose result is not there yet. {@code kind}: lab or imaging. */
 public record WaitingOrder(String kind,UUID orderId,UUID patient,String name,String status,Instant orderedAt){}
 /** A consultation this doctor started: in progress, or finished with the time it ended. */
 public record OwnTicket(UUID entryId,UUID patient,UUID encounterId,String state,Instant startedAt,Instant endedAt){}
 public record OwnStages(List<OwnTicket> tickets,List<WaitingOrder> waiting,boolean truncated){}
 /** The laboratory states before a verified result, and the imaging states before a verified report. A cancelled order is in neither list. */
 private static final Set<String> LAB_WAITING=Set.of("REQUESTED","ACCEPTED","COLLECTED","RECEIVED","PROCESSED","RECOLLECT_REQUIRED"),
  IMAGING_WAITING=Set.of("REQUESTED","SCHEDULED","ACQUIRED","REPORTED");
 /** The most orders of one kind read at once; past it the answer says it is cut. */
 private static final int ORDERS_MAX=2000;
 /**
  * The consultations this member of staff started or finished since {@code since} (one still in progress is kept whatever its age) and, for those patients,
  * the tests and scans they ordered since then that have no result yet. Orders are read through the public reads of M11 and M12, never their
  * tables, and each kind only when the caller may read it. Patients outside the caller's care are not read at all.
  */
 public OwnStages ownStages(TrustedAccessContext a,Instant since,boolean lab,boolean imaging){
  return tx(c->{
   var tickets=SafetySql.query(c,"SELECT entry_id,patient_id,encounter_id,state,started_at,ended_at FROM consultation_queue_entries "
     +"WHERE tenant_id=? AND facility_id=? AND started_by=? AND (started_at>=? OR ended_at>=? OR state='IN_CONSULTATION') AND state IN ('IN_CONSULTATION','COMPLETED') ORDER BY started_at DESC,entry_id",
    r->new OwnTicket(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getString(4),instant(r,5),instant(r,6)),a.tenantId(),a.facilityId(),a.actorId(),since,since)
    .stream().filter(t->a.permittedPatientIds().contains(t.patient())).toList();
   var patients=new LinkedHashSet<UUID>();
   for(var t:tickets)patients.add(t.patient());
   var waiting=new ArrayList<WaitingOrder>();
   boolean cut=false;
   if(lab){
    var orders=LabOrderReads.ordersFor(c,a.tenantId(),a.facilityId(),patients,since,null,ORDERS_MAX+1);
    cut=orders.size()>ORDERS_MAX;
    for(var o:orders)if(a.actorId().equals(o.orderedBy())&&LAB_WAITING.contains(o.status()))
     waiting.add(new WaitingOrder("lab",o.orderId(),o.patientId(),o.display()!=null?o.display():o.code(),o.status(),o.orderedAt()));
   }
   if(imaging){
    var orders=ImagingOrderReads.ordersFor(c,a.tenantId(),a.facilityId(),patients,since,null,ORDERS_MAX+1);
    cut|=orders.size()>ORDERS_MAX;
    for(var o:orders)if(a.actorId().equals(o.orderedBy())&&IMAGING_WAITING.contains(o.status()))
     waiting.add(new WaitingOrder("imaging",o.orderId(),o.patientId(),o.display()!=null?o.display():o.code(),o.status(),o.orderedAt()));
   }
   return new OwnStages(tickets,waiting,cut);
  });
 }
 // ---- the doctor's home settings (V1171), registered as m03.doctorHome.*
 public static final String HOME_LINK_KEY="m03.doctorHome.showAllWorkflows",HOME_LOOKBACK_KEY="m03.doctorHome.orderLookback";
 /** Install defaults (keep in step with the register): the drawing has no "All workflows" link; orders are followed for 30 days, 1 to 90 allowed. */
 public static final boolean SHOW_ALL_WORKFLOWS_DEFAULT=false;
 public static final int LOOKBACK_DEFAULT=30,LOOKBACK_MAX=90;
 private static final Pattern SETTING_REASON=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 /** The settings in force: version 0 (with no author) while the facility uses the install defaults. */
 /** After how many hours an unfinished consultation no longer holds the patient (V1238); the CHECK there holds the same range. */
 public static final int OPEN_HOURS_DEFAULT=24,OPEN_HOURS_MAX=168;
 /** Within how many days a patient who comes back to the same point is proposed as a follow-up (V1340); 0 proposes nothing. The CHECK there holds the same range. */
 public static final int FOLLOW_UP_DAYS_DEFAULT=15,FOLLOW_UP_DAYS_MAX=90;
 public record HomeSettings(boolean showAllWorkflows,int orderLookback,int openTicketHours,boolean closeVisitAtFinish,int followUpDays,long version,Instant changedAt,UUID changedBy,String reasonCode){}
 public record HomeSettingsOutcome(boolean replayed,long version){}
 private static HomeSettings homeSettings(Connection c) throws SQLException {
  // Row level security limits the rows to the connection's tenant and facility.
  return SafetySql.one(c,"SELECT show_all_workflows,order_lookback,open_ticket_hours,close_visit_at_finish,follow_up_days,version,changed_at,changed_by,reason_code FROM consultation_home_settings ORDER BY version DESC LIMIT 1",
   r->new HomeSettings(r.getBoolean(1),r.getInt(2),r.getInt(3),r.getBoolean(4),r.getInt(5),r.getLong(6),instant(r,7),r.getObject(8,UUID.class),r.getString(9)))
   .orElse(new HomeSettings(SHOW_ALL_WORKFLOWS_DEFAULT,LOOKBACK_DEFAULT,OPEN_HOURS_DEFAULT,false,FOLLOW_UP_DAYS_DEFAULT,0,null,null,null));
 }
 public HomeSettings homeSettings(){return tx(c->homeSettings(c));}
 /** Every arrival option in force by its field name, defaults included. */
 Map<String,Object> options(){return tx(c->ArrivalOption.withDefaults(ArrivalOption.SafetySqlText.latestOptions(c)));}
 /**
  * A new version of the home settings (consultation:manage at the caller). {@code seenVersion} is the version the administrator saw (0 = the
  * defaults); another version in force is {@code stale_revision}. The same command with the same values answers as a replay, with other values
  * {@code conflict}. The settings row and its audit row are written in one transaction. No outbox event: nothing outside this service acts on it.
  */
 public HomeSettingsOutcome changeHomeSettings(TrustedAccessContext a,UUID command,long seenVersion,boolean showAllWorkflows,int orderLookback,String reasonCode,Instant now){
  return changeHomeSettings(a,command,seenVersion,showAllWorkflows,orderLookback,null,null,null,reasonCode,now);
 }
 public HomeSettingsOutcome changeHomeSettings(TrustedAccessContext a,UUID command,long seenVersion,boolean showAllWorkflows,int orderLookback,Integer openTicketHours,String reasonCode,Instant now){
  return changeHomeSettings(a,command,seenVersion,showAllWorkflows,orderLookback,openTicketHours,null,null,reasonCode,now);
 }
 /** {@code openTicketHours}, {@code closeVisit}, {@code followUpDays} null: the value in force is kept. */
 public HomeSettingsOutcome changeHomeSettings(TrustedAccessContext a,UUID command,long seenVersion,boolean showAllWorkflows,int orderLookback,Integer openTicketHours,Boolean closeVisit,Integer followUpDays,String reasonCode,Instant now){
  if(followUpDays!=null&&(followUpDays<0||followUpDays>FOLLOW_UP_DAYS_MAX))throw new IllegalArgumentException("settings");
  if(openTicketHours!=null&&(openTicketHours<1||openTicketHours>OPEN_HOURS_MAX))throw new IllegalArgumentException("settings");
  if(command==null||seenVersion<0||orderLookback<1||orderLookback>LOOKBACK_MAX||reasonCode==null||!SETTING_REASON.matcher(reasonCode).matches())throw new IllegalArgumentException("settings");
  return tx(c->{
   // One writer per facility at a time, so versions stay gap-free.
   SafetySql.one(c,"SELECT pg_advisory_xact_lock(hashtextextended(?::text,0))::text",r->1,"m03-home-settings|"+a.tenantId()+"|"+a.facilityId());
   var replay=SafetySql.one(c,"SELECT show_all_workflows,order_lookback,open_ticket_hours,close_visit_at_finish,follow_up_days,version,changed_by,reason_code FROM consultation_home_settings WHERE command_id=?",
    r->new HomeSettings(r.getBoolean(1),r.getInt(2),r.getInt(3),r.getBoolean(4),r.getInt(5),r.getLong(6),null,r.getObject(7,UUID.class),r.getString(8)),command);
   if(replay.isPresent()){
    var o=replay.get();
    if(o.version()!=seenVersion+1||o.showAllWorkflows()!=showAllWorkflows||o.orderLookback()!=orderLookback||openTicketHours!=null&&o.openTicketHours()!=openTicketHours||closeVisit!=null&&o.closeVisitAtFinish()!=closeVisit||followUpDays!=null&&o.followUpDays()!=followUpDays||!a.actorId().equals(o.changedBy())||!reasonCode.equals(o.reasonCode()))throw new Refused("conflict");
    return new HomeSettingsOutcome(true,o.version());
   }
   var inForce=homeSettings(c);
   if(inForce.version()!=seenVersion)throw new Refused("stale_revision");
   int openHours=openTicketHours!=null?openTicketHours:inForce.openTicketHours();
   boolean close=closeVisit!=null?closeVisit:inForce.closeVisitAtFinish();
   int followUp=followUpDays!=null?followUpDays:inForce.followUpDays();
   long version=seenVersion+1;
   SafetySql.exec(c,"INSERT INTO consultation_home_settings(tenant_id,facility_id,version,command_id,show_all_workflows,order_lookback,open_ticket_hours,close_visit_at_finish,follow_up_days,reason_code,changed_by,changed_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),version,command,showAllWorkflows,orderLookback,openHours,close,followUp,reasonCode,a.actorId(),now);
   audit(c,a,a.facilityId(),null,"home.settings_changed",reasonCode+"; showAllWorkflows="+showAllWorkflows+"; orderLookback="+orderLookback+"; openTicketHours="+openHours+"; closeVisitAtFinish="+close+"; followUpDays="+followUp,now);
   return new HomeSettingsOutcome(false,version);
  });
 }
 /** The facility staff register (M05 practitioner_registry): id, profession code in {@code role}, name (without the set-up marker of an older installation). */
 public List<Staff> staffRegister(){
  return tx(c->SafetySql.query(c,"SELECT practitioner_id,profession_code,CASE WHEN display_name ~ '^SYNTHETIC +[^ ]' THEN upper(left(regexp_replace(display_name,'^SYNTHETIC +',''),1))||substr(regexp_replace(display_name,'^SYNTHETIC +',''),2) ELSE display_name END FROM practitioner_registry ORDER BY display_name,practitioner_id LIMIT 300",
   r->new Staff(r.getObject(1,UUID.class),r.getString(2),r.getString(3))));
 }
 public void viewed(TrustedAccessContext a,UUID entryId,UUID patient,Instant now){
  tx(c->{audit(c,a,entryId,patient,"queue.triage_viewed",null,now);return null;});
 }
 // ---- queue
 /**
  * One live ticket per patient in the facility (V500). A repeat at the same point updates what is newly known and never duplicates; emergency is
  * never cleared by a repeat, and a ticket in consultation is answered as it is, unchanged. Sending a waiting or called patient to another point
  * moves the ticket: the old one is closed with the reason and a new one opens, which keeps the time the patient started waiting only when both
  * tickets belong to the same triage case. A ticket never keeps or inherits the visit of another triage case: unless the request names a
  * visit, a request for a different case leaves the ticket without one. A patient's own check-in (source SCAN) never moves a ticket: it is answered with the ticket the patient
  * has, at the point staff chose. A patient in consultation is not moved, and a triage case already seen is not queued, moved or refreshed again.
  * The requests held for the patient are closed in the same transaction as the ticket they became or were replaced by.
  * A consultation left open for longer than the hospital's limit (V1238) no longer holds the patient: its ticket is closed as not finished first.
  */
 public Enqueued enqueue(TrustedAccessContext a,NewEntry e,Instant now){return enqueue(a,e,null,now);}
 /** The same, on behalf of the held request {@code forHold}: when that request was closed meanwhile, nothing is placed and {@link HoldSpent} is thrown. */
 Enqueued enqueue(TrustedAccessContext a,NewEntry e,UUID forHold,Instant now){
  if(e==null||e.patient()==null||e.pointId()==null||!SOURCES.contains(e.source()))throw new Refused("invalid_request");
  return tx(c->{
   boolean active=SafetySql.one(c,"SELECT active FROM consultation_points WHERE point_id=?",r->r.getBoolean(1),e.pointId()).orElseThrow(()->new Refused("not_found"));
   if(!active)throw new Refused("point_inactive");
   lockPatient(c,a,e.patient());
   if(forHold!=null&&SafetySql.one(c,"SELECT 1 FROM consultation_held_requests WHERE hold_id=? AND released_at IS NULL",r->1,forHold).isEmpty())throw new HoldSpent();
   var anywhere=SafetySql.one(c,"SELECT entry_id FROM consultation_queue_entries WHERE patient_id=? AND state IN "+LIVE+" FOR NO KEY UPDATE",r->r.getObject(1,UUID.class),e.patient());
   Entry elsewhere=anywhere.isEmpty()?null:find(c,anywhere.get());
   if(elsewhere!=null&&leftOpen(c,elsewhere,now)){
    SafetySql.exec(c,"UPDATE consultation_queue_entries SET state='REMOVED',ended_at=?,end_reason=?,revision=revision+1,updated_by=?,updated_at=? WHERE entry_id=?",now,NOT_FINISHED,a.actorId(),now,elsewhere.entryId());
    audit(c,a,elsewhere.entryId(),e.patient(),"queue.not_finished",NOT_FINISHED,now);
    elsewhere=null;
   }
   // Asked on every path that would queue, move or refresh: a triage case that a doctor has finished is not sent to a doctor again.
   boolean seen=e.triageCaseId()!=null&&SafetySql.one(c,"SELECT 1 FROM consultation_queue_entries WHERE patient_id=? AND triage_case_id=? AND state='COMPLETED' LIMIT 1",r->1,e.patient(),e.triageCaseId()).isPresent();
   // A patient who came back to the doctor, or whom the doctor sent on, is waiting again for that very case.
   if(seen&&elsewhere!=null&&SafetySql.one(c,"SELECT 1 FROM consultation_queue_entries WHERE entry_id=? AND return_of IS NOT NULL",r->1,elsewhere.entryId()).isPresent())seen=false;
   // The visit a ticket carries belongs to its triage case. A request for another case that names no visit does not take the earlier
   // one along: starting the consultation would open that visit and the notes would be written in it. The opener then finds the visit.
   boolean sameCase=elsewhere==null||e.triageCaseId()==null||elsewhere.triageCaseId()==null||e.triageCaseId().equals(elsewhere.triageCaseId());
   UUID visit=e.encounterId()!=null?e.encounterId():elsewhere!=null&&sameCase?elsewhere.encounterId():null;
   if(elsewhere!=null&&!elsewhere.pointId().equals(e.pointId())){
    if(elsewhere.state().equals("IN_CONSULTATION"))throw new Refused("in_consultation");
    // The patient's own scan does not undo where staff sent them: the ticket stays, and the answer names its point.
    if(e.source().equals("SCAN"))return new Enqueued(elsewhere.entryId(),false,elsewhere.state(),false,elsewhere.pointId());
    if(seen)throw new Refused("already_consulted");
    SafetySql.exec(c,"UPDATE consultation_queue_entries SET state='REMOVED',ended_at=?,end_reason='"+MOVED+"',revision=revision+1,updated_by=?,updated_at=? WHERE entry_id=?",
     now,a.actorId(),now,elsewhere.entryId());
    audit(c,a,elsewhere.entryId(),e.patient(),"queue.remove",MOVED,now);
    UUID id=UUID.randomUUID();
    UUID triageCase=e.triageCaseId()!=null?e.triageCaseId():elsewhere.triageCaseId(),encounter=visit;
    // The wait already served counts at the new point only within one triage case; a ticket for another case starts waiting now.
    Instant waitingSince=Objects.equals(triageCase,elsewhere.triageCaseId())?elsewhere.queuedAt():now;
    // The reason and the triage time travel with the ticket only within one triage case.
    boolean sameTriage=Objects.equals(triageCase,elsewhere.triageCaseId());
    String reason=e.reasonForVisit()!=null?e.reasonForVisit():sameTriage?elsewhere.reasonForVisit():null;
    Instant triaged=e.triagedAt()!=null?e.triagedAt():sameTriage?elsewhere.triagedAt():null;
    SafetySql.exec(c,"INSERT INTO consultation_queue_entries (tenant_id,facility_id,entry_id,patient_id,point_id,source,triage_case_id,encounter_id,priority_code,emergency,payment_state,queued_at,created_by,updated_by,updated_at,reason_for_visit,triaged_at) "
      +"VALUES (?,?,?,?,?,?,?::uuid,?::uuid,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),id,e.patient(),e.pointId(),e.source(),text(triageCase),text(encounter),e.priorityCode()!=null?e.priorityCode():elsewhere.priorityCode(),
     e.emergency()||elsewhere.emergency(),e.paymentState()!=null?e.paymentState():elsewhere.paymentState(),waitingSince,a.actorId(),a.actorId(),now,reason,triaged);
    audit(c,a,id,e.patient(),"queue.moved",e.source(),now);
    settleHolds(c,a,e.patient(),e.pointId(),id,now);
    return new Enqueued(id,false,"WAITING",true,e.pointId());
   }
   if(elsewhere!=null){
    // A consultation that has started is not rewritten by a later request: the ticket is answered as it is.
    if(!elsewhere.state().equals("IN_CONSULTATION")){
     if(seen)throw new Refused("already_consulted");
     // A ticket queued before triage (registration, a scan) takes the triage case's reason and time when triage sends the patient (R508).
     SafetySql.exec(c,"UPDATE consultation_queue_entries SET triage_case_id=COALESCE(?::uuid,triage_case_id),encounter_id=?::uuid,priority_code=COALESCE(?,priority_code),"
       +"emergency=emergency OR ?,payment_state=COALESCE(?,payment_state),reason_for_visit=COALESCE(?,reason_for_visit),triaged_at=COALESCE(?,triaged_at),revision=revision+1,updated_by=?,updated_at=? WHERE entry_id=?",
      text(e.triageCaseId()),text(visit),e.priorityCode(),e.emergency(),e.paymentState(),e.reasonForVisit(),e.triagedAt(),a.actorId(),now,elsewhere.entryId());
     audit(c,a,elsewhere.entryId(),e.patient(),"queue.refreshed",e.source(),now);
    }
    settleHolds(c,a,e.patient(),e.pointId(),elsewhere.entryId(),now);
    return new Enqueued(elsewhere.entryId(),false,elsewhere.state(),false,e.pointId());
   }
   if(seen)throw new Refused("already_consulted");
   UUID id=UUID.randomUUID();
   SafetySql.exec(c,"INSERT INTO consultation_queue_entries (tenant_id,facility_id,entry_id,patient_id,point_id,source,triage_case_id,encounter_id,priority_code,emergency,payment_state,queued_at,created_by,updated_by,updated_at,reason_for_visit,triaged_at) "
     +"VALUES (?,?,?,?,?,?,?::uuid,?::uuid,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,e.patient(),e.pointId(),e.source(),text(e.triageCaseId()),text(e.encounterId()),e.priorityCode(),e.emergency(),e.paymentState(),now,a.actorId(),a.actorId(),now,
    e.reasonForVisit(),e.triagedAt());
   audit(c,a,id,e.patient(),"queue.added",e.source(),now);
   settleHolds(c,a,e.patient(),e.pointId(),id,now);
   return new Enqueued(id,true,"WAITING",false,e.pointId());
  });
 }
 /** Why a consultation nobody finished was closed (V1238). */
 static final String NOT_FINISHED="not finished: open for longer than the hospital allows";
 /** A consultation that was started longer ago than the hospital's limit and never finished. */
 private static boolean leftOpen(Connection c,Entry e,Instant now) throws SQLException {
  return e.state().equals("IN_CONSULTATION")&&e.startedAt()!=null&&e.startedAt().isBefore(now.minus(java.time.Duration.ofHours(homeSettings(c).openTicketHours())));
 }
 public boolean leftOpen(Entry e,Instant now){return tx(c->leftOpen(c,e,now));}
 /** The oldest start a consultation may have and still hold its patient. */
 static Instant openSince(Connection c,Instant now) throws SQLException {return now.minus(java.time.Duration.ofHours(homeSettings(c).openTicketHours()));}
 private static String text(UUID u){return u==null?null:u.toString();}
 private static Instant instant(ResultSet r,int i) throws SQLException {var t=r.getTimestamp(i);return t==null?null:t.toInstant();}
 private static final String ENTRY="SELECT e.entry_id,e.patient_id,e.point_id,p.code,p.name_en,p.name_fr,e.source,e.state,e.revision,e.triage_case_id,e.encounter_id,e.priority_code,e.emergency,e.payment_state,e.queued_at,e.called_at,e.started_at,e.started_by,e.reason_for_visit,e.triaged_at,e.paused_reason,e.paused_at "
  +"FROM consultation_queue_entries e JOIN consultation_points p ON p.tenant_id=e.tenant_id AND p.facility_id=e.facility_id AND p.point_id=e.point_id ";
 private static Entry entry(ResultSet r) throws SQLException {
  return new Entry(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getString(4),r.getString(5),r.getString(6),r.getString(7),r.getString(8),r.getInt(9),
   r.getObject(10,UUID.class),r.getObject(11,UUID.class),r.getString(12),r.getBoolean(13),r.getString(14),instant(r,15),instant(r,16),instant(r,17),r.getObject(18,UUID.class),
   r.getString(19),instant(r,20),r.getString(21),instant(r,22));
 }
 /** Live entries in the supplied points. The caller applies the facility's clinical ordering. */
 public List<Entry> live(Collection<UUID> points){
  return liveQueue(points,Optional.empty()).candidates();
 }

 /** Rows outside the care scope contribute only to the count. Both parts use one database snapshot. */
 public record LiveQueue(List<Entry> candidates,long outsideScope){}
 public LiveQueue liveQueue(Collection<UUID> points,Set<UUID> permittedPatients){
  return liveQueue(points,Optional.of(permittedPatients));
 }
 /**
  * The live tickets of these points for these patients, emergencies first, then by waiting time.
  * {@code hidden} counts the tickets left out. Empty {@code permittedPatients} means no patient limit.
  */
 private LiveQueue liveQueue(Collection<UUID> points,Optional<Set<UUID>> permittedPatients){
  if(points.isEmpty())return new LiveQueue(List.of(),0);
  return tx(c->{
   String sql="WITH live AS ("+ENTRY+"WHERE e.point_id=ANY(?) AND e.state IN "+LIVE+"), "
     +"eligible AS (SELECT * FROM live WHERE ? OR "+org.medicuria.registration.api.PatientScopeSql.permitted("live.patient_id",permittedPatients.orElse(Set.of()))+"), "
     +"counts AS (SELECT (SELECT count(*) FROM live)-(SELECT count(*) FROM eligible) AS hidden) "
     +"SELECT eligible.*,counts.hidden FROM counts LEFT JOIN eligible ON true "
     +"ORDER BY eligible.emergency DESC,eligible.queued_at,eligible.entry_id";
   Array pointIds=c.createArrayOf("uuid",points.toArray(UUID[]::new));
   try(var statement=c.prepareStatement(sql)){
    Array patientIds=org.medicuria.registration.api.PatientScopeSql.listed(c,permittedPatients.orElse(Set.of()));
    try{
     statement.setArray(1,pointIds);
     statement.setBoolean(2,permittedPatients.isEmpty());
     statement.setArray(3,patientIds);
     statement.setFetchSize(200);
     try(var rows=statement.executeQuery()){
      List<Entry> candidates=new ArrayList<>();
      long outsideScope=0;
      while(rows.next()){
       outsideScope=rows.getLong("hidden");
       if(rows.getObject("entry_id")!=null)candidates.add(entry(rows));
      }
      return new LiveQueue(candidates,outsideScope);
     }
    }finally{patientIds.free();}
   }finally{pointIds.free();}
  });
 }
 private static Entry find(Connection c,UUID entryId)throws SQLException{
  return SafetySql.one(c,ENTRY+"WHERE e.entry_id=?",ConsultationJdbc::entry,entryId).orElseThrow(()->new Refused("not_found"));
 }
 public Entry find(UUID entryId){
  return tx(c->find(c,entryId));
 }
 /** The most recent queue entry of a visit that carries a triage case, in any state (a finished consultation still shows its triage). */
 public Optional<Entry> latestTriagedForEncounter(UUID encounterId){
  if(encounterId==null)return Optional.empty();
  return tx(c->SafetySql.one(c,ENTRY+"WHERE e.encounter_id=? AND e.triage_case_id IS NOT NULL ORDER BY e.queued_at DESC,e.entry_id DESC LIMIT 1",ConsultationJdbc::entry,encounterId));
 }
 /**
  * The arrival number (V484) each queue entry was given that day: the patient's latest live arrival at the same point recorded before the entry.
  * Numbers are a convenience for calling patients; when the arrival tables cannot be read the queue is still served, without numbers.
  */
 /** V750: when reception marked each shown ticket as gone in (absent when not marked). */
 public Map<UUID,Instant> sentIn(Collection<Entry> entries){
  if(entries.isEmpty())return Map.of();
  try{
   return tx(c->{
    Array ids=c.createArrayOf("uuid",entries.stream().map(Entry::entryId).toArray(UUID[]::new));
    try(var s=c.prepareStatement("SELECT entry_id,sent_in_at FROM consultation_queue_entries WHERE entry_id=ANY(?) AND sent_in_at IS NOT NULL")){
     s.setQueryTimeout(5);s.setArray(1,ids);
     Map<UUID,Instant> out=new HashMap<>();
     try(var r=s.executeQuery()){while(r.next())out.put(r.getObject(1,UUID.class),r.getTimestamp(2).toInstant());}
     return out;
    }finally{ids.free();}
   });
  }catch(Refused unavailable){return Map.of();}
 }
 /** The arrival (a) a ticket (q) comes from: at the same point, recorded at most one day before the ticket. */
 private static final String SAME_VISIT="a.point_id=q.point_id AND a.recorded_at<=q.queued_at AND a.recorded_at>q.queued_at-interval '1 day'";
 /** The arrival number each ticket's patient holds today. A ticket without an arrival has no entry. */
 public Map<UUID,Integer> arrivalNumbers(Collection<Entry> entries){
  if(entries.isEmpty())return Map.of();
  try{
   return tx(c->{
    Array ids=c.createArrayOf("uuid",entries.stream().map(Entry::entryId).toArray(UUID[]::new));
    try(var s=c.prepareStatement("SELECT q.entry_id,(SELECT a.queue_number FROM consultation_arrivals a WHERE a.tenant_id=q.tenant_id AND a.facility_id=q.facility_id AND a.patient_id=q.patient_id "
      +"AND a.state<>'CANCELLED' AND "+SAME_VISIT+" ORDER BY a.recorded_at DESC LIMIT 1) "
      +"FROM consultation_queue_entries q WHERE q.entry_id=ANY(?)")){
     s.setQueryTimeout(5);s.setArray(1,ids);
     Map<UUID,Integer> out=new HashMap<>();
     try(var r=s.executeQuery()){while(r.next()){int n=r.getInt(2);if(!r.wasNull())out.put(r.getObject(1,UUID.class),n);}}
     return out;
    }finally{ids.free();}
   });
  }catch(Refused unavailable){return Map.of();}
 }
 /**
  * What was written at reception as the reason, for tickets that carry none: the booking reason, else the first answer to a written question
  * (a yes/no answer or a choice says nothing without its question). The arrival is the one the ticket's triage case was opened from (same id),
  * else the patient's latest at this point in the day before the ticket, as for the number above. Read only; the ticket is not changed.
  */
 public Map<UUID,String> reasonsAtReception(Collection<Entry> entries){
  if(entries.isEmpty())return Map.of();
  try{
   return tx(c->{
    Array ids=c.createArrayOf("uuid",entries.stream().map(Entry::entryId).toArray(UUID[]::new));
    try(var s=c.prepareStatement("SELECT q.entry_id,(SELECT COALESCE(NULLIF(btrim(a.booking_reason),''),(SELECT x.v->>'value' FROM jsonb_array_elements(a.answers) WITH ORDINALITY x(v,n) "
      +"JOIN consultation_intake_questions i ON i.tenant_id=a.tenant_id AND i.facility_id=a.facility_id AND i.question_id::text=x.v->>'questionId' AND i.answer_kind='TEXT' "
      +"WHERE btrim(x.v->>'value')<>'' ORDER BY x.n LIMIT 1)) FROM consultation_arrivals a WHERE a.tenant_id=q.tenant_id AND a.facility_id=q.facility_id AND a.patient_id=q.patient_id "
      +"AND a.state<>'CANCELLED' AND (a.arrival_id=q.triage_case_id OR "+SAME_VISIT+") "
      +"ORDER BY (a.arrival_id=q.triage_case_id) DESC NULLS LAST,a.recorded_at DESC LIMIT 1) FROM consultation_queue_entries q WHERE q.entry_id=ANY(?)")){
     s.setQueryTimeout(5);s.setArray(1,ids);
     Map<UUID,String> out=new HashMap<>();
     try(var r=s.executeQuery()){while(r.next()){String line=oneLine(r.getString(2));if(line!=null)out.put(r.getObject(1,UUID.class),line);}}
     return out;
    }finally{ids.free();}
   });
  }catch(Refused unavailable){return Map.of();}
 }
 /** The hospital patient numbers of one answer, in one read; a patient without one here has no entry. */
 public Map<UUID,String> patientNumbers(Collection<UUID> patients){
  if(patients.isEmpty())return Map.of();
  try{return tx(c->org.medicuria.registration.api.PatientRecordNumbers.of(c,patients));}catch(Refused unavailable){return Map.of();}
 }
 /** A missed call returns the same ticket to waiting. Its last call time and append-only attempt history are retained. */
 public Entry act(TrustedAccessContext a,UUID entryId,String action,int expected,String reason,Instant now){
  act(a,entryId,action,expected,reason,null,null,now);
  return find(entryId);
 }
 /**
  * The same action with a caller's command id and, for START, the visit the consultation opened. A command id already carried out returns its
  * first answer and changes nothing; the same id for a different request is refused. The ticket row is locked before the receipt is read, so
  * two identical requests at the same moment commit once.
  */
 public Acted act(TrustedAccessContext a,UUID entryId,String action,int expected,String reason,UUID command,UUID encounter,Instant now){
  return act(a,entryId,action,expected,reason,command,encounter,null,now);
 }
 /** The actions that belong to the person who started the consultation. A colleague first takes it over, with a reason. */
 private static final Set<String> STARTERS=Set.of("COMPLETE","PAUSE","RESUME","REMOVE","SEND_TO");
 /**
  * The same, with the point a patient is sent on to. V1238: TAKE_OVER gives a consultation in progress to the caller; SEND_TO finishes it and queues the
  * patient at {@code target} for the same triage case and visit; RETURN puts a patient whose consultation is finished back in the queue of the same
  * point, for the doctor who saw them (or marks a paused patient as back). No new arrival, triage or fee belongs to either.
  */
 public Acted act(TrustedAccessContext a,UUID entryId,String action,int expected,String reason,UUID command,UUID encounter,UUID target,Instant now){
  return act(a,entryId,action,expected,reason,command,encounter,target,List.of(),now);
 }
 /**
  * The same, with the critical results the doctor confirmed having seen when finishing. A critical result still open never stops the finish: the
  * doctor has the final say. Each one is written to the audit with its id, as seen or as not confirmed, in the transaction that finishes.
  */
 public Acted act(TrustedAccessContext a,UUID entryId,String action,int expected,String reason,UUID command,UUID encounter,UUID target,List<UUID> seen,Instant now){
  return tx(c->{
   boolean places=action.equals("SEND_TO")||action.equals("RETURN");
   // A new ticket is placed under the patient's lock, taken before the row's as everywhere else.
   if(places)lockPatient(c,a,SafetySql.one(c,"SELECT patient_id FROM consultation_queue_entries WHERE entry_id=?",r->r.getObject(1,UUID.class),entryId).orElseThrow(()->new Refused("not_found")));
   var row=SafetySql.one(c,"SELECT state,revision,patient_id,paused_at,started_by FROM consultation_queue_entries WHERE entry_id=? FOR NO KEY UPDATE",
    r->new Object[]{r.getString(1),r.getInt(2),r.getObject(3,UUID.class),r.getTimestamp(4),r.getObject(5,UUID.class)},entryId).orElseThrow(()->new Refused("not_found"));
   String state=(String)row[0];
   String digest=command==null?null:requestDigest(a,entryId,action,expected,digestReason(reason,target,seen));
   if(command!=null){
    var prior=SafetySql.one(c,"SELECT entry_id,request_digest,result_state,result_revision,result_encounter_id FROM consultation_queue_commands WHERE command_id=?",
     r->new Object[]{r.getObject(1,UUID.class),r.getString(2),r.getString(3),r.getInt(4),r.getObject(5,UUID.class)},command);
    if(prior.isPresent()){
     Object[] p=prior.get();
     if(!entryId.equals(p[0])||!digest.equals(p[1]))throw new Refused("command_id_reused");
     return new Acted(entryId,(String)p[2],(int)p[3],(UUID)p[4],true);
    }
   }
   if((int)row[1]!=expected)throw new Refused("stale_revision");
   UUID starter=(UUID)row[4];
   boolean others=state.equals("IN_CONSULTATION")&&starter!=null&&!starter.equals(a.actorId());
   if(others&&STARTERS.contains(action))throw new Refused("started_by_colleague");
   String next=switch(action){
    case "CALL"->state.equals("WAITING")||state.equals("CALLED")?"CALLED":null;
    // V750: reception marks a called patient as gone in. The ticket stays CALLED; only the stamp changes, once per call.
    case "SENT_IN"->state.equals("CALLED")&&!Boolean.TRUE.equals(SafetySql.one(c,"SELECT sent_in_at IS NOT NULL FROM consultation_queue_entries WHERE entry_id=?",r->r.getBoolean(1),entryId).orElse(false))?state:null;
    case "NO_ANSWER"->state.equals("CALLED")?"WAITING":null;
    case "START"->state.equals("WAITING")||state.equals("CALLED")?"IN_CONSULTATION":null;
    case "COMPLETE"->state.equals("IN_CONSULTATION")?"COMPLETED":null;
    // Pausing keeps the ticket IN_CONSULTATION (the same clinician's, resumable, still finishable); only the stamp changes.
    case "PAUSE"->state.equals("IN_CONSULTATION")&&row[3]==null?state:null;
    case "RESUME"->state.equals("IN_CONSULTATION")&&row[3]!=null?state:null;
    case "TAKE_OVER"->others?state:null;
    case "SEND_TO"->state.equals("IN_CONSULTATION")?"COMPLETED":null;
    case "RETURN"->state.equals("COMPLETED")||state.equals("IN_CONSULTATION")&&row[3]!=null?state:null;
    case "REMOVE"->state.equals("COMPLETED")||state.equals("REMOVED")?null:"REMOVED";
    default->null;
   };
   if(next==null)throw new Refused("state_conflict");
   boolean ends=!action.equals("RETURN")&&(next.equals("COMPLETED")||next.equals("REMOVED"));
   Timestamp at=Timestamp.from(now);
   // Only START says when it began and by whom; a pause or a resume leaves both as they are.
   boolean starts=action.equals("START");
   SafetySql.exec(c,"UPDATE consultation_queue_entries SET state=?,revision=revision+1,called_at=CASE WHEN ? THEN ?::timestamptz ELSE called_at END,started_at=CASE WHEN ? THEN ?::timestamptz ELSE started_at END,"
     +"started_by=CASE WHEN ? THEN ?::uuid ELSE started_by END,encounter_id=COALESCE(?::uuid,encounter_id),"
     +"ended_at=CASE WHEN ? THEN ?::timestamptz ELSE ended_at END,end_reason=CASE WHEN ? THEN ?::text ELSE end_reason END,paused_reason=CASE WHEN ? THEN ?::text WHEN ? THEN NULL ELSE paused_reason END,paused_at=CASE WHEN ? THEN ?::timestamptz WHEN ? THEN NULL ELSE paused_at END,updated_by=?,updated_at=? WHERE entry_id=?",
    next,next.equals("CALLED"),at,starts,at,starts,a.actorId().toString(),starts?text(encounter):null,ends,at,action.equals("REMOVE"),action.equals("REMOVE")?reason:null,action.equals("PAUSE"),action.equals("PAUSE")?reason:null,action.equals("RESUME"),action.equals("PAUSE"),at,action.equals("RESUME"),a.actorId(),now,entryId);
   // V750: SENT_IN stamps who marked the patient gone in; a new call or no-answer clears the mark.
   if(action.equals("SENT_IN"))SafetySql.exec(c,"UPDATE consultation_queue_entries SET sent_in_at=?,sent_in_by=? WHERE entry_id=?",at,a.actorId(),entryId);
   else if((action.equals("CALL")||action.equals("NO_ANSWER"))&&SafetySql.one(c,"SELECT 1 FROM consultation_queue_entries WHERE entry_id=? AND sent_in_at IS NOT NULL",r->1,entryId).isPresent())
    SafetySql.exec(c,"UPDATE consultation_queue_entries SET sent_in_at=NULL,sent_in_by=NULL WHERE entry_id=?",entryId);
   if(action.equals("TAKE_OVER"))SafetySql.exec(c,"UPDATE consultation_queue_entries SET started_by=?,paused_reason=NULL,paused_at=NULL,returned_at=NULL WHERE entry_id=?",a.actorId(),entryId);
   if(action.equals("PAUSE")||action.equals("RESUME"))SafetySql.exec(c,"UPDATE consultation_queue_entries SET returned_at=NULL WHERE entry_id=? AND returned_at IS NOT NULL",entryId);
   if(action.equals("RETURN")&&state.equals("IN_CONSULTATION"))SafetySql.exec(c,"UPDATE consultation_queue_entries SET returned_at=? WHERE entry_id=?",at,entryId);
   audit(c,a,entryId,(UUID)row[2],"queue."+action.toLowerCase(Locale.ROOT),action.equals("TAKE_OVER")?"from "+starter+": "+reason:reason,now);
   if(action.equals("TAKE_OVER"))TriageEscalationRelay.takenOver(c,a,entryId,expected+1L,starter,command);
   if(action.equals("COMPLETE"))for(UUID result:LabCriticalReads.ofPatient(c,(UUID)row[2],seen))
    audit(c,a,entryId,(UUID)row[2],seen.contains(result)?"queue.critical_seen":"queue.critical_not_confirmed","critical result "+result,now);
   if(action.equals("SEND_TO")||action.equals("RETURN")&&state.equals("COMPLETED"))follow(c,a,find(c,entryId),action.equals("SEND_TO")?target:null,starter,now);
   // V490: a call or an unanswered call is recorded with the number and the door, and a call tells the patient (QueueCalls).
   QueueCalls.consultation(c,a,entryId,action,now);
   Entry after=find(c,entryId);
   // The ticket lock above orders two requests for one ticket. The same command id sent for another ticket at the same moment is not
   // ordered by it: the second receipt then finds the first, nothing of this request is kept, and the caller is told the id is in use.
   if(command!=null&&SafetySql.exec(c,"INSERT INTO consultation_queue_commands (tenant_id,facility_id,command_id,entry_id,action,request_digest,result_state,result_revision,result_encounter_id,actor_id,recorded_at) "
     +"VALUES (?,?,?,?,?,?,?,?,?::uuid,?,?) ON CONFLICT (tenant_id,facility_id,command_id) DO NOTHING",
    a.tenantId(),a.facilityId(),command,entryId,action,digest,after.state(),after.revision(),text(after.encounterId()),a.actorId(),now)==0)throw new Refused("command_id_reused");
   return new Acted(entryId,after.state(),after.revision(),after.encounterId(),false);
  });
 }
 /** The next ticket of a finished consultation, on the caller's transaction and under the patient's lock: same case, visit, priority and reason. */
 private static void follow(Connection c,TrustedAccessContext a,Entry done,UUID target,UUID doctor,Instant now) throws SQLException {
  boolean back=target==null;
  UUID point=back?done.pointId():target;
  if(!back&&point.equals(done.pointId()))throw new Refused("state_conflict");
  boolean active=SafetySql.one(c,"SELECT active FROM consultation_points WHERE point_id=?",r->r.getBoolean(1),point).orElseThrow(()->new Refused("not_found"));
  if(!active)throw new Refused("point_inactive");
  if(SafetySql.one(c,"SELECT 1 FROM consultation_queue_entries WHERE patient_id=? AND state IN "+LIVE,r->1,done.patient()).isPresent())throw new Refused("state_conflict");
  // A return belongs to a consultation whose tests the doctor still follows; later, the patient is registered as a new arrival.
  if(back&&SafetySql.one(c,"SELECT 1 FROM consultation_queue_entries WHERE entry_id=? AND ended_at>=?",r->1,done.entryId(),now.minus(homeSettings(c).orderLookback(),java.time.temporal.ChronoUnit.DAYS)).isEmpty())throw new Refused("state_conflict");
  UUID id=UUID.randomUUID();
  SafetySql.exec(c,"INSERT INTO consultation_queue_entries (tenant_id,facility_id,entry_id,patient_id,point_id,source,triage_case_id,encounter_id,priority_code,emergency,payment_state,queued_at,created_by,updated_by,updated_at,reason_for_visit,triaged_at,return_of,return_to) "
    +"VALUES (?,?,?,?,?,?,?::uuid,?::uuid,?,?,?,?,?,?,?,?,?,?,?::uuid)",
   a.tenantId(),a.facilityId(),id,done.patient(),point,done.source(),text(done.triageCaseId()),text(done.encounterId()),done.priorityCode(),done.emergency(),done.paymentState(),now,a.actorId(),a.actorId(),now,
   done.reasonForVisit(),done.triagedAt(),done.entryId(),back?text(doctor):null);
  audit(c,a,id,done.patient(),back?"queue.returned":"queue.sent_on",back?"back with the same doctor":"sent on by the doctor",now);
  settleHolds(c,a,done.patient(),point,id,now);
 }
 /** What a queue row adds for a patient who came back or was sent on (V1238): the earlier consultation, the doctor expected, and when a paused patient was back. */
 public record Returning(UUID of,UUID to,Instant backAt){}
 /** Which tickets are a return, of which earlier ticket and to which doctor. */
 public Map<UUID,Returning> returning(Collection<Entry> entries){
  if(entries.isEmpty())return Map.of();
  return tx(c->{
   Array ids=c.createArrayOf("uuid",entries.stream().map(Entry::entryId).toArray(UUID[]::new));
   try{
    Map<UUID,Returning> out=new HashMap<>();
    SafetySql.query(c,"SELECT entry_id,return_of,return_to,returned_at FROM consultation_queue_entries WHERE entry_id=ANY(?) AND (return_of IS NOT NULL OR returned_at IS NOT NULL)",
      r->Map.entry(r.getObject(1,UUID.class),new Returning(r.getObject(2,UUID.class),r.getObject(3,UUID.class),instant(r,4))),ids).forEach(x->out.put(x.getKey(),x.getValue()));
    return out;
   }finally{ids.free();}
  });
 }
 /**
  * A patient of a finished (or paused) consultation is back, with results or to be seen again: they join the queue of the same point, for the doctor who
  * saw them. Asked again, it answers the ticket they already wait on, so nobody is queued twice. A patient being seen now is refused.
  */
 public Entry comeBack(TrustedAccessContext a,UUID patient,UUID command,Instant now){
  var live=liveFor(patient);
  if(live.isPresent()&&!live.get().state().equals("IN_CONSULTATION"))return live.get();
  if(live.isPresent()&&live.get().pausedAt()==null)throw new Refused("in_consultation");
  // Already marked as back while the consultation is paused: the same press after a lost reply, or a second person at the desk. Nothing is written again.
  if(live.isPresent()){var back=returning(List.of(live.get())).get(live.get().entryId());if(back!=null&&back.backAt()!=null)return live.get();}
  Entry of=live.isPresent()?live.get():tx(c->SafetySql.one(c,ENTRY+"WHERE e.patient_id=? AND e.state='COMPLETED' ORDER BY e.ended_at DESC,e.entry_id LIMIT 1",ConsultationJdbc::entry,patient)).orElseThrow(()->new Refused("not_found"));
  act(a,of.entryId(),"RETURN",of.revision(),null,command,null,now);
  return liveFor(patient).orElseThrow(()->new Refused("conflict"));
 }
 private static String digestReason(String reason,UUID target,List<UUID> seen){
  String said=target==null?reason:"to "+target+"|"+(reason==null?"":reason);
  return seen.isEmpty()?said:"seen "+seen.stream().sorted().map(UUID::toString).collect(java.util.stream.Collectors.joining(","))+"|"+(said==null?"":said);
 }
 /** What makes two requests the same: the ticket, the action, the expected revision, the reason and the person. */
 private static String requestDigest(TrustedAccessContext a,UUID entryId,String action,int expected,String reason){
  return TriageAudit.hash("consultation-queue-v1|"+entryId+"|"+action+"|"+expected+"|"+(reason==null?"":reason.length()+":"+reason)+"|"+a.actorId());
 }
 /**
  * The first answer to a command id that this same person already carried out, on this same ticket, with this same request; empty for anything
  * else. It reads the receipt only and changes nothing. The answer holds what that person was already told (the ticket's state, revision and
  * visit at that moment), so it is safe to give before their permission and assignment are looked at again.
  */
 public Optional<Acted> replayed(TrustedAccessContext a,UUID entryId,String action,int expected,String reason,UUID command){return replayed(a,entryId,action,expected,reason,null,List.of(),command);}
 public Optional<Acted> replayed(TrustedAccessContext a,UUID entryId,String action,int expected,String reason,UUID target,List<UUID> seen,UUID command){
  if(command==null)return Optional.empty();
  return tx(c->SafetySql.one(c,"SELECT result_state,result_revision,result_encounter_id FROM consultation_queue_commands WHERE command_id=? AND entry_id=? AND request_digest=? AND actor_id=?",
   r->new Acted(entryId,r.getString(1),r.getInt(2),r.getObject(3,UUID.class),true),command,entryId,requestDigest(a,entryId,action,expected,digestReason(reason,target,seen)),a.actorId()));
 }
 /**
  * Follows a triage command: a destination that is an active point code puts the patient in that point's queue (and takes the same case off another
  * point where it still waits); a priority decision is copied to the case's live entries. Any other destination text stays free text.
  */
 public void followTriage(TrustedAccessContext a,TriageCase after,boolean destinationRecorded,Instant now){
  String destination=after.metadata().get("handoverDestination");
  if(destinationRecorded){
   var target=points().stream().filter(p->p.active()&&p.code().equals(destination)).findFirst();
   tx(c->{
    lockPatient(c,a,after.patient());
    for(var other:SafetySql.query(c,"SELECT entry_id FROM consultation_queue_entries WHERE patient_id=? AND triage_case_id=? AND state IN ('WAITING','CALLED') AND point_id IS DISTINCT FROM ?::uuid FOR NO KEY UPDATE",
       r->r.getObject(1,UUID.class),after.patient(),after.id(),target.map(p->p.pointId().toString()).orElse(null))){
     SafetySql.exec(c,"UPDATE consultation_queue_entries SET state='REMOVED',ended_at=?,end_reason='destination changed',revision=revision+1,updated_by=?,updated_at=? WHERE entry_id=?",now,a.actorId(),now,other);
     audit(c,a,other,after.patient(),"queue.remove","destination changed",now);
    }
    // The new destination is not a consultation point: what triage still holds for this case at a point is no longer wanted. (A destination
    // that is a point replaces those requests itself, when the patient is queued or held there.)
    if(target.isEmpty())for(UUID held:SafetySql.query(c,"SELECT hold_id FROM consultation_held_requests WHERE patient_id=? AND triage_case_id=? AND source='TRIAGE' AND released_at IS NULL ORDER BY held_at,hold_id",
       r->r.getObject(1,UUID.class),after.patient(),after.id()))
     closeHold(c,a,held,after.patient(),"NOT_NEEDED",null,"hold.dropped","destination changed",now);
    return null;
   });
   if(target.isPresent())admit(a,new NewEntry(after.patient(),target.get().pointId(),"TRIAGE",after.id(),null,after.clinicianPriority(),TriageQueueService.emergency(after),after.metadata().get("paymentState")).withTriage(after),now);
   return;
  }
  tx(c->SafetySql.exec(c,"UPDATE consultation_queue_entries SET priority_code=COALESCE(?,priority_code),emergency=emergency OR ?,revision=revision+1,updated_by=?,updated_at=? WHERE patient_id=? AND triage_case_id=? AND state IN "+LIVE,
   after.clinicianPriority(),TriageQueueService.emergency(after),a.actorId(),now,after.patient(),after.id()));
 }
}
