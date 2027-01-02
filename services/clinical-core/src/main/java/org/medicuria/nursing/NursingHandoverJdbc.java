package org.medicuria.nursing;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.api.WardShiftReads;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * M10 nursing shift handover (V083), structured as SBAR (Situation, Background, Assessment, Recommendation; the industry-standard
 * structured handover format). The SBAR text is clinician-entered; nothing is generated or defaulted. A handover is COMPLETE only after the
 * DESIGNATED receiving nurse acknowledges it (M10-S04): the receiver differs from the sender (service check plus database CHECK), is the
 * named receiver (an IDOR guard: anyone else in the facility is refused), and is on a published shift according to the M24 shift-authority
 * feed contract, as the sender is. When no shift covers one of them, or the roster cannot be read, the rule nursing.handover_without_verified_shift
 * decides (V1385, on by default: the handover goes on and says so). A person whom HR has stopped is refused in every case. The receiver may instead
 * reject (machine reason code); the sender may withdraw, and so may a colleague while the rule nursing.handover_withdrawn_by_colleague is on (V1500). At most one handover per encounter is open at a time. The decision is a compare-and-set
 * (UPDATE ... WHERE status='SUBMITTED'), so concurrent acknowledgements yield exactly one winner; a retry of the winning command id is a replay.
 * V497 carry-over: the sender also names the medication doses due for the patient (M08 dose ids of the SAME patient, identifiers only), and
 * on acknowledgement every listed task still assigned to the sender moves to the receiving nurse in the same transaction
 * (NursingTaskJdbc.transferOnHandover); the moved ids are recorded once on the handover.
 * V1642: a handover names one person or a ward ("the next shift of this ward"). One given to a ward is accepted by one nurse whose shift runs on that
 * ward at that moment, never by its sender; then it is hers and the others read who took it (decided_by, decided_at). It is accepted or withdrawn,
 * never refused. A ward with no shift planned for that hour keeps nobody out: the patients do not wait for a plan. When nobody accepted it after the
 * hospital's minutes (stamped on the row by the database), {@link #flagLate} tells the head nurse once.
 */
public final class NursingHandoverJdbc {
 public record Result(UUID handoverId,String status,boolean replayed,List<String> transferredTaskIds){
  public Result(UUID handoverId,String status,boolean replayed){this(handoverId,status,replayed,List.of());}
 }
 public record Sbar(String situation,String background,String assessment,String recommendation){}
 /**
  * V1175: what the patients of one drawn handover share (one number, the shift, the general message, the ward), and what this patient still
  * waits for. The caller sends the same sendId with every patient of one handover; without one, the handover is a send of its own.
  */
 public record Envelope(UUID sendId,String shiftLabel,String generalMessage,UUID wardId,String waitingFor){
  public static final Envelope NONE=new Envelope(null,null,null,null,null);
 }
 private final BedOccupancyJdbc.Connections connections;private final NursingContext context;private final ShiftAuthority shifts;private final BedOccupancyJdbc bedApi;private final String authRef;
 public NursingHandoverJdbc(BedOccupancyJdbc.Connections connections,NursingContext context,ShiftAuthority shifts,BedOccupancyJdbc bedApi,String authorizationRef){
  this.connections=Objects.requireNonNull(connections);this.context=Objects.requireNonNull(context);this.shifts=Objects.requireNonNull(shifts);this.bedApi=Objects.requireNonNull(bedApi);this.authRef=NursingDb.authRef(authorizationRef);
 }
 /** Background and Assessment may be left empty, as drawn (V1175). */
 private static String optional(String s){if(s==null||s.isBlank())return "";return part(s);}
 /**
  * Writes the send once and checks that every later patient of it has the same sender, receiver, shift and message. The database gives the number.
  */
 private static void send(Connection c,TrustedAccessContext a,UUID sendId,UUID receiver,UUID receiverWard,String shift,String general,String authRef,Instant now) throws SQLException {
  NursingDb.exec(c,"INSERT INTO nursing_handover_sends (tenant_id,facility_id,send_id,handover_number,sender_id,receiver_id,receiver_ward_id,shift_label,general_message,authorization_ref,sent_at) VALUES (?,?,?,1,?,?,?,?,?,?,?) ON CONFLICT (tenant_id,facility_id,send_id) DO NOTHING",
   a.tenantId(),a.facilityId(),sendId,a.actorId(),receiver,receiverWard,shift,general,authRef,now);
  try(PreparedStatement s=c.prepareStatement("SELECT sender_id,receiver_id,shift_label,general_message,receiver_ward_id FROM nursing_handover_sends WHERE send_id=?")){
   s.setQueryTimeout(5);s.setObject(1,sendId);
   try(ResultSet r=s.executeQuery()){
    if(!r.next())throw new Refused("unavailable");
    if(!a.actorId().equals(r.getObject(1,UUID.class))||!Objects.equals(receiver,r.getObject(2,UUID.class))||!Objects.equals(receiverWard,r.getObject(5,UUID.class))||!Objects.equals(shift,r.getString(3))||!Objects.equals(general,r.getString(4)))throw new Refused("command_id_reused");
   }
  }
 }
 /** What the roster and HR say about this person now. A person whom HR has stopped goes no further, whatever the hospital's rule says. */
 private ShiftAuthority.Standing verifiedShift(UUID actor,Instant now){
  var s=shifts.standing(actor,now);
  if("WITHHELD".equals(s.check()))throw new Refused("withheld_by_hr");
  return s;
 }
 /** Without a verified shift the step goes on only while the hospital allows it; the database checks the row against the same rule (V1385). */
 private static void allowed(Connection c,TrustedAccessContext a,ShiftAuthority.Standing s) throws SQLException {
  if(s.shiftId()!=null||WorkflowRules.on(c,a,WorkflowRule.NURSING_HANDOVER_WITHOUT_VERIFIED_SHIFT))return;
  throw new Refused("ROSTER_UNREADABLE".equals(s.check())?"shift_authority_unavailable":"handover_needs_shift");
 }
 private static String taskList(List<UUID> tasks){return NursingJson.canonical(tasks.stream().map(UUID::toString).sorted().toList());}
 /** The doses of the stay nobody recorded yet, the soonest due first: at most the 50 a handover may name. */
 private static List<UUID> dosesToGive(Connection c,TrustedAccessContext a,UUID encounter,UUID patient) throws SQLException {
  List<UUID> all=org.medicuria.medication.api.OpenDoseReads.ofStay(c,a.tenantId(),a.facilityId(),encounter,patient);
  var recorded=org.medicuria.doseadministration.api.RecordedDoseReads.among(c,a.tenantId(),a.facilityId(),all);
  return all.stream().filter(d->!recorded.contains(d)).limit(50).toList();
 }
 private static String part(String s){if(s==null||s.isBlank()||s.length()>1000)throw new Refused("invalid_handover");return s.strip();}

 public Result submit(TrustedAccessContext a,UUID command,UUID encounter,UUID patient,UUID receiver,Sbar sbar,List<UUID> outstandingTasks,Instant now){
  return submit(a,command,encounter,patient,receiver,sbar,outstandingTasks,List.of(),now);
 }
 public Result submit(TrustedAccessContext a,UUID command,UUID encounter,UUID patient,UUID receiver,Sbar sbar,List<UUID> outstandingTasks,List<UUID> dueDoses,Instant now){
  return submit(a,command,encounter,patient,receiver,sbar,outstandingTasks,dueDoses,Envelope.NONE,now);
 }
 /**
  * Hands one patient over to a named nurse. Needs nursing_handover:submit; nobody hands over to themselves.
  * Refuses a patient without a bed or admission, and a task or dose of another patient.
  * Without a list of tasks (null) the sender's own open tasks of the stay go with the handover, so nothing stays with a nurse who has gone home;
  * a list, even an empty one, is the sender's choice and is kept as it is. The same holds for the doses still to be given.
  */
 public Result submit(TrustedAccessContext a,UUID command,UUID encounter,UUID patient,UUID receiver,Sbar sbar,List<UUID> outstandingTasks,List<UUID> dueDoses,Envelope env,Instant now){
  return submit(a,command,encounter,patient,receiver,null,sbar,outstandingTasks,dueDoses,env,now);
 }
 /**
  * Hands one patient over to the next shift of a ward (V1642): no person is named. The patient must hold a bed of that ward.
  * Everything else is as for a named nurse.
  */
 public Result submitToWard(TrustedAccessContext a,UUID command,UUID encounter,UUID patient,UUID receiverWard,Sbar sbar,List<UUID> outstandingTasks,List<UUID> dueDoses,Envelope env,Instant now){
  if(receiverWard==null)throw new Refused("invalid_handover");
  return submit(a,command,encounter,patient,null,receiverWard,sbar,outstandingTasks,dueDoses,env,now);
 }
 /** The patient is in a bed of the ward. The beds module answers through its own API, before the transaction opens. */
 private void requireBedOfWard(TrustedAccessContext a,UUID ward,UUID encounter,UUID patient){
  try{
   for(var bed:bedApi.bedsOfWard(a,ward))if(encounter.toString().equalsIgnoreCase(String.valueOf(bed.get("encounterId")))&&patient.toString().equalsIgnoreCase(String.valueOf(bed.get("patientId"))))return;
  }catch(BedOccupancyJdbc.Refused r){throw new Refused("not_found".equals(r.code())?"invalid_ward":r.code());}
  throw new Refused("invalid_ward");
 }
 private Result submit(TrustedAccessContext a,UUID command,UUID encounter,UUID patient,UUID receiver,UUID receiverWard,Sbar sbar,List<UUID> outstandingTasks,List<UUID> dueDoses,Envelope env,Instant now){
  NursingDb.need(a,"nursing_handover:submit");
  if((receiver==null)==(receiverWard==null)||sbar==null||outstandingTasks!=null&&(outstandingTasks.size()>50||new HashSet<>(outstandingTasks).size()!=outstandingTasks.size()))throw new Refused("invalid_handover");
  if(dueDoses!=null&&(dueDoses.size()>50||new HashSet<>(dueDoses).size()!=dueDoses.size()))throw new Refused("invalid_handover");
  if(a.actorId().equals(receiver))throw new Refused("maker_checker_violation");
  String s1=part(sbar.situation()),b=optional(sbar.background()),as=optional(sbar.assessment()),rec=part(sbar.recommendation());
  UUID sendId=env.sendId()==null?command:env.sendId();
  String shiftLabel=optPart(env.shiftLabel(),80),general=optPart(env.generalMessage(),1000),waiting=optPart(env.waitingFor(),500);
  var senderShift=verifiedShift(a.actorId(),now);
  if(receiverWard!=null)requireBedOfWard(a,receiverWard,encounter,patient);
  String givenTasks=outstandingTasks==null?null:taskList(outstandingTasks);
  String givenDoses=dueDoses==null?null:taskList(dueDoses);
  return NursingDb.tx(connections,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT handover_id,encounter_id,patient_id,receiver_id,situation,background,assessment,recommendation,outstanding_task_ids::text,status,due_dose_ids::text,waiting_for,send_id,receiver_ward_id FROM nursing_handovers WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!encounter.equals(r.getObject(2,UUID.class))||!patient.equals(r.getObject(3,UUID.class))||!Objects.equals(receiver,r.getObject(4,UUID.class))||!Objects.equals(receiverWard,r.getObject(14,UUID.class))||!s1.equals(r.getString(5))||!b.equals(r.getString(6))||!as.equals(r.getString(7))||!rec.equals(r.getString(8))
        ||givenTasks!=null&&!givenTasks.equals(NursingJson.canonical(NursingJson.parse(r.getString(9).getBytes(java.nio.charset.StandardCharsets.UTF_8))))
        ||givenDoses!=null&&!givenDoses.equals(NursingJson.canonical(NursingJson.parse(r.getString(11).getBytes(java.nio.charset.StandardCharsets.UTF_8))))
        ||!Objects.equals(waiting,r.getString(12))||(r.getObject(13)!=null&&!sendId.equals(r.getObject(13,UUID.class))))throw new Refused("command_id_reused");
     return new Result(r.getObject(1,UUID.class),r.getString(10),true);
    }}
   }
   allowed(c,a,senderShift);
   context.requireInpatient(a,encounter,patient);
   NursingDb.checkPatient(c,a,patient);
   List<UUID> tasks=outstandingTasks==null?NursingTaskJdbc.openOf(c,a.actorId(),encounter,patient):outstandingTasks;
   String tasksJson=taskList(tasks);
   for(UUID t:tasks){
    try(PreparedStatement s=c.prepareStatement("SELECT patient_id FROM nursing_tasks WHERE task_id=?")){
     s.setQueryTimeout(5);s.setObject(1,t);
     try(ResultSet r=s.executeQuery()){if(!r.next()||!patient.equals(r.getObject(1,UUID.class)))throw new Refused("invalid_task_reference");}
    }
   }
   // due doses: identifiers of M08-issued doses of THIS patient only (the dose itself stays owned by M08/M09)
   List<UUID> doses=dueDoses==null?dosesToGive(c,a,encounter,patient):dueDoses;
   String dosesJson=taskList(doses);
   for(UUID d:doses){
    try(PreparedStatement s=c.prepareStatement("SELECT patient_id FROM medication_order_doses WHERE dose_id=?")){
     s.setQueryTimeout(5);s.setObject(1,d);
     try(ResultSet r=s.executeQuery()){if(!r.next()||!patient.equals(r.getObject(1,UUID.class)))throw new Refused("invalid_dose_reference");}
    }
   }
   send(c,a,sendId,receiver,receiverWard,shiftLabel,general,authRef,now);
   UUID id=UUID.randomUUID();
   NursingDb.exec(c,"INSERT INTO nursing_handovers (tenant_id,facility_id,handover_id,command_id,patient_id,encounter_id,sender_id,receiver_id,sender_shift_id,situation,background,assessment,recommendation,outstanding_task_ids,status,authorization_ref,submitted_at,due_dose_ids,send_id,ward_id,waiting_for,sender_shift_check,receiver_ward_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,'SUBMITTED',?,?,?::jsonb,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,patient,encounter,a.actorId(),receiver,senderShift.shiftId(),s1,b,as,rec,tasksJson,authRef,now,dosesJson,sendId,env.wardId()==null?receiverWard:env.wardId(),waiting,senderShift.check(),receiverWard);
   NursingDb.outbox(c,a,"nursing_handover",id,1,"nursing_handover.submitted",command,authRef,null);
   return new Result(id,"SUBMITTED",false);
  });
 }

 private record H(UUID sender,UUID receiver,String status,UUID decisionCommand,UUID decidedBy,UUID patient,String outstanding,String transferred,UUID receiverWard){}
 private static H lock(Connection c,UUID id) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT sender_id,receiver_id,status,decision_command_id,decided_by,patient_id,outstanding_task_ids::text,transferred_task_ids::text,receiver_ward_id FROM nursing_handovers WHERE handover_id=? FOR UPDATE")){
   s.setQueryTimeout(5);s.setObject(1,id);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");return new H(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3),r.getObject(4,UUID.class),r.getObject(5,UUID.class),r.getObject(6,UUID.class),r.getString(7),r.getString(8),r.getObject(9,UUID.class));}
  }
 }

 /** The designated receiving nurse acknowledges; only then is the handover complete. */
 public Result acknowledge(TrustedAccessContext a,UUID command,UUID handoverId,Instant now){
  NursingDb.need(a,"nursing_handover:acknowledge");
  var shift=verifiedShift(a.actorId(),now);
  return decide(a,command,handoverId,"ACKNOWLEDGED",null,shift,now);
 }
 public Result reject(TrustedAccessContext a,UUID command,UUID handoverId,String reasonCode,Instant now){
  NursingDb.need(a,"nursing_handover:acknowledge");NursingDb.reason(reasonCode);
  var shift=verifiedShift(a.actorId(),now);
  return decide(a,command,handoverId,"REJECTED",reasonCode,shift,now);
 }
 /** An unacknowledged handover is taken back by its sender, or by another person who may hand patients over where the hospital allows it (V1500). */
 public Result withdraw(TrustedAccessContext a,UUID command,UUID handoverId,String reasonCode,Instant now){
  NursingDb.need(a,"nursing_handover:submit");NursingDb.reason(reasonCode);
  var shift=verifiedShift(a.actorId(),now);
  return decide(a,command,handoverId,"WITHDRAWN",reasonCode,shift,now);
 }
 /**
  * Accepts, rejects or withdraws one handover. The sender or, by the hospital's rule, a colleague withdraws; the named receiver accepts or rejects.
  * Accepting moves the sender's listed open tasks to the receiver in the same transaction.
  */
 private Result decide(TrustedAccessContext a,UUID command,UUID id,String to,String reason,ShiftAuthority.Standing shift,Instant now){
  return NursingDb.tx(connections,c->{
   H h=lock(c,id);
   if(command.equals(h.decisionCommand())){
    if(!to.equals(h.status())||!a.actorId().equals(h.decidedBy()))throw new Refused("command_id_reused");
    return new Result(id,h.status(),true,ids(h.transferred()));
   }
   if(!"SUBMITTED".equals(h.status()))throw new Refused("already_decided");
   // A patient has one open handover at a time: a colleague may clear it, so the patient never waits for somebody who has gone home. The database checks the same rule.
   boolean byColleague="WITHDRAWN".equals(to)&&!a.actorId().equals(h.sender());
   if("WITHDRAWN".equals(to)){if(byColleague&&!WorkflowRules.on(c,a,WorkflowRule.NURSING_HANDOVER_WITHDRAWN_BY_COLLEAGUE))throw new Refused("not_sender");}
   else{
    if(a.actorId().equals(h.sender()))throw new Refused("maker_checker_violation");
    if(h.receiverWard()!=null){
     // given to a ward: there is nobody to send it back to, and the nurse who takes it works on that ward now
     if(!"ACKNOWLEDGED".equals(to))throw new Refused("not_designated_receiver");
     if(!onWard(c,a,h.receiverWard(),now))throw new Refused("not_on_ward_shift");
    }else if(!a.actorId().equals(h.receiver()))throw new Refused("not_designated_receiver");
    allowed(c,a,shift);
   }
   // acknowledgement moves the listed open tasks from the sender to the receiving nurse, in this same transaction
   List<String> moved=List.of();String movedJson=null;
   if("ACKNOWLEDGED".equals(to)){
    List<UUID> listed=new ArrayList<>();for(String t:ids(h.outstanding()))listed.add(UUID.fromString(t));
    moved=NursingTaskJdbc.transferOnHandover(c,a,id,command,h.sender(),h.patient(),listed,shift.shiftId(),now,authRef).stream().map(UUID::toString).sorted().toList();
    movedJson=NursingJson.canonical(moved);
   }
   if(NursingDb.exec(c,"UPDATE nursing_handovers SET status=?,decision_command_id=?,decided_by=?,decided_at=?,decision_shift_id=?,decision_reason_code=?,decision_authorization_ref=?,transferred_task_ids=?::jsonb,decision_shift_check=? WHERE handover_id=? AND status='SUBMITTED'",
      to,command,a.actorId(),now,shift.shiftId(),reason,authRef,movedJson,shift.check(),id)!=1)throw new Refused("already_decided");
   NursingDb.outbox(c,a,"nursing_handover",id,2,"nursing_handover."+to.toLowerCase(Locale.ROOT),command,authRef,"ACKNOWLEDGED".equals(to)?"\"transferredTasks\":"+moved.size():byColleague?"\"withdrawnByColleague\":true":null);
   return new Result(id,to,false,moved);
  });
 }

 /**
  * A nurse whose shift runs on the ward now may take what was given to the ward. A ward with no shift planned for this hour keeps nobody out
  * (the right nursing_handover:acknowledge is still needed): the patients never wait for a plan.
  */
 private static boolean onWard(Connection c,TrustedAccessContext a,UUID ward,Instant now) throws SQLException {
  var running=WardShiftReads.running(c,a.tenantId(),a.facilityId(),ward,null,now);
  return running.isEmpty()||running.stream().anyMatch(s->a.actorId().equals(s.nurse()));
 }
 /** One handover for the answer. The numbers follow the order of COLS: a new column goes at the end of both. */
 private static Map<String,Object> row(ResultSet r) throws SQLException {
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("handoverId",r.getString(1));m.put("encounterId",r.getString(2));m.put("patientId",r.getString(3));m.put("senderId",r.getString(4));m.put("receiverId",r.getString(5));
  m.put("situation",r.getString(6));m.put("background",r.getString(7));m.put("assessment",r.getString(8));m.put("recommendation",r.getString(9));
  m.put("outstandingTaskIds",NursingJson.parse(r.getString(10).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
  m.put("status",r.getString(11));m.put("complete","ACKNOWLEDGED".equals(r.getString(11)));m.put("submittedAt",NursingDb.iso(r,12));m.put("decidedBy",r.getString(13));m.put("decidedAt",NursingDb.iso(r,14));m.put("decisionReasonCode",r.getString(15));
  m.put("dueDoseIds",NursingJson.parse(r.getString(16).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
  m.put("transferredTaskIds",r.getString(17)==null?null:NursingJson.parse(r.getString(17).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
  m.put("sendId",r.getString(18));long number=r.getLong(19);m.put("number",r.wasNull()?null:number);
  m.put("shiftLabel",r.getString(20));m.put("generalMessage",r.getString(21));m.put("wardId",r.getString(22));m.put("waitingFor",r.getString(23));m.put("stability",r.getString(24));
  m.put("senderShiftVerified",r.getBoolean(25));m.put("receiverShiftVerified",r.getObject(26));
  // V1642: given to a ward and not to a person; who took it and when; late = nobody took it within the hospital's minutes.
  boolean taken="ACKNOWLEDGED".equals(r.getString(11));
  m.put("receiverWardId",r.getString(27));m.put("acceptDueAt",NursingDb.iso(r,28));m.put("late",r.getBoolean(29));
  m.put("acceptedBy",taken?r.getString(13):null);m.put("acceptedAt",taken?NursingDb.iso(r,14):null);
  return m;
 }
 /** The ids of a stored jsonb array of uuid strings (written only by this service). */
 static List<String> ids(String json){
  if(json==null)return List.of();
  Object v=NursingJson.parse(json.getBytes(java.nio.charset.StandardCharsets.UTF_8));
  if(!(v instanceof List<?> l))throw new Refused("unavailable");
  List<String> out=new ArrayList<>();for(Object o:l){if(!(o instanceof String s))throw new Refused("unavailable");out.add(s);}
  return out;
 }
 private static final String COLS="handover_id,encounter_id,patient_id,sender_id,receiver_id,situation,background,assessment,recommendation,outstanding_task_ids::text,status,submitted_at,decided_by,decided_at,decision_reason_code,due_dose_ids::text,transferred_task_ids::text"
  // V1175: the number, shift and general message of the send (a ward handover written before V1175 keeps its own shift and message), the ward,
  // what is awaited, and the newest stability judgement (V612) or the one written with the handover.
  +",send_id,(SELECT x.handover_number FROM nursing_handover_sends x WHERE x.tenant_id=nursing_handovers.tenant_id AND x.facility_id=nursing_handovers.facility_id AND x.send_id=nursing_handovers.send_id)"
  +",COALESCE((SELECT x.shift_label FROM nursing_handover_sends x WHERE x.tenant_id=nursing_handovers.tenant_id AND x.facility_id=nursing_handovers.facility_id AND x.send_id=nursing_handovers.send_id),(SELECT w.shift_label FROM nursing_ward_handovers w WHERE w.tenant_id=nursing_handovers.tenant_id AND w.facility_id=nursing_handovers.facility_id AND w.batch_id=nursing_handovers.ward_batch_id))"
  +",COALESCE((SELECT x.general_message FROM nursing_handover_sends x WHERE x.tenant_id=nursing_handovers.tenant_id AND x.facility_id=nursing_handovers.facility_id AND x.send_id=nursing_handovers.send_id),(SELECT w.general_message FROM nursing_ward_handovers w WHERE w.tenant_id=nursing_handovers.tenant_id AND w.facility_id=nursing_handovers.facility_id AND w.batch_id=nursing_handovers.ward_batch_id))"
  +",ward_id,waiting_for,COALESCE((SELECT m.stability FROM nursing_handover_stability_marks m WHERE m.tenant_id=nursing_handovers.tenant_id AND m.facility_id=nursing_handovers.facility_id AND m.handover_id=nursing_handovers.handover_id ORDER BY m.recorded_at DESC,m.mark_id LIMIT 1),stability)"
  // V1240: no published shift covered the person at that moment; the receiver is not known before the decision.
  +",sender_shift_id IS NOT NULL,CASE WHEN status='ACKNOWLEDGED' THEN decision_shift_id IS NOT NULL END"
  // V1642: the ward that receives, the time by which somebody should have taken it, and whether that time has passed (database clock).
  +",receiver_ward_id,accept_due_at,(status='SUBMITTED' AND accept_due_at IS NOT NULL AND clock_timestamp()>accept_due_at)";

 /** One handover. Needs nursing_handover:read. */
 public Map<String,Object> get(TrustedAccessContext a,UUID id){
  NursingDb.need(a,"nursing_handover:read");
  return NursingDb.tx(connections,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT "+COLS+" FROM nursing_handovers WHERE handover_id=?")){
    s.setQueryTimeout(5);s.setObject(1,id);try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");return row(r);}
   }
  });
 }
 /** The latest 100 handovers of one stay. Needs nursing_handover:read. */
 public List<Map<String,Object>> forEncounter(TrustedAccessContext a,UUID encounter){
  NursingDb.need(a,"nursing_handover:read");
  return NursingDb.tx(connections,c->{
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT "+COLS+" FROM nursing_handovers WHERE encounter_id=? ORDER BY submitted_at DESC,handover_id LIMIT 100")){
    s.setQueryTimeout(5);s.setObject(1,encounter);try(ResultSet r=s.executeQuery()){while(r.next())out.add(row(r));}
   }
   return out;
  });
 }
 // ---- V515 whole-ward batches, scoped lists, role notes and settings ----
 public record WardResult(UUID batchId,String status,boolean replayed,int patientCount,List<LeftOut> leftOut){}
 /** A patient the ward handover does not hold, so that the nurse's words for them are never lost unseen. */
 public record LeftOut(UUID encounterId,UUID patientId,String reason){}
 public record WardPatient(UUID encounterId,UUID patientId,String stability,String situation,String background,String assessment,String recommendation,List<String> todos,String waitingFor,List<UUID> outstandingTasks){}
 private static void needAny(TrustedAccessContext a,String... caps){
  Refused last=null;
  for(String cap:caps){try{NursingDb.need(a,cap);return;}catch(Refused r){last=r;}}
  throw last==null?new Refused("permission_denied"):last;
 }
 private static String optPart(String s,int max){if(s==null)return null;String v=s.strip();if(v.length()>max)throw new Refused("invalid_handover");return v.isEmpty()?null:v;}
 private static List<String> boundedStrings(List<String> in,int maxItems,int maxLen){
  if(in==null)return List.of();
  if(in.size()>maxItems)throw new Refused("invalid_handover");
  List<String> out=new ArrayList<>();
  for(String v:in){if(v==null||v.strip().length()>maxLen)throw new Refused("invalid_handover");out.add(v.strip());}
  return out;
 }
 private record SettingsNow(long version,int hours,int wardMinutes){}
 private SettingsNow settingsNow(Connection c,TrustedAccessContext a) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT version,unaccepted_escalation_hours,nursing_ward_handover_minutes(?,?) FROM nursing_handover_settings_current(?,?)")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,a.tenantId());s.setObject(4,a.facilityId());
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("unavailable");return new SettingsNow(r.getLong(1),r.getInt(2),r.getInt(3));}
  }
 }
 public Map<String,Object> settingsView(TrustedAccessContext a){
  needAny(a,"nursing_handover:read","clinical:workflow_rules");
  return NursingDb.tx(connections,c->{SettingsNow cur=settingsNow(c,a);Map<String,Object> m=new LinkedHashMap<>();m.put("version",cur.version());m.put("unacceptedEscalationHours",cur.hours());m.put("wardUnacceptedMinutes",cur.wardMinutes());return m;});
 }
 public Map<String,Object> changeSettings(TrustedAccessContext a,UUID command,long expectedVersion,int hours,String reasonCode,Instant now){
  return changeSettings(a,command,expectedVersion,Integer.valueOf(hours),null,reasonCode,now);
 }
 /**
  * Changes the hours after which an unaccepted handover is escalated (1 to 720) and the minutes after which a handover given to a ward that nobody
  * accepted is told to the head nurse (5 to 1440, V1642). A value left out (null) stays as it is; one of the two is needed.
  * Needs clinical:workflow_rules. Writes a new version and refuses one the caller did not see.
  */
 public Map<String,Object> changeSettings(TrustedAccessContext a,UUID command,long expectedVersion,Integer newHours,Integer newWardMinutes,String reasonCode,Instant now){
  NursingDb.need(a,"clinical:workflow_rules");NursingDb.reason(reasonCode);
  if(newHours==null&&newWardMinutes==null||newHours!=null&&(newHours<1||newHours>720)||newWardMinutes!=null&&(newWardMinutes<5||newWardMinutes>1440))throw new Refused("invalid_handover");
  SettingsNow before=NursingDb.tx(connections,c->settingsNow(c,a));
  int hours=newHours==null?before.hours():newHours,wardMinutes=newWardMinutes==null?before.wardMinutes():newWardMinutes;
  String digest;
  try{var md=java.security.MessageDigest.getInstance("SHA-256");byte[] h=md.digest((hours+":"+wardMinutes+":"+reasonCode).getBytes(java.nio.charset.StandardCharsets.UTF_8));StringBuilder sb=new StringBuilder();for(byte b:h)sb.append(String.format("%02x",b));digest=sb.toString();}
  catch(java.security.NoSuchAlgorithmException e){throw new Refused("unavailable");}
  String dg=digest;
  return NursingDb.tx(connections,c->{
   SettingsNow cur=settingsNow(c,a);
   if(cur.version()!=expectedVersion)throw new Refused("version_conflict");
   NursingDb.exec(c,"INSERT INTO nursing_handover_settings (tenant_id,facility_id,settings_id,version,command_id,unaccepted_escalation_hours,ward_unaccepted_minutes,content_digest,reason_code,authorization_ref,changed_by,changed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),expectedVersion+1,command,hours,wardMinutes,dg,reasonCode,authRef,a.actorId(),now);
   // Audit row in this transaction; the value, the one before it and the reason stay in the versions of the setting, found by the command id.
   NursingDb.audit(c,a,"nursing_handover_settings",a.facilityId(),"nursing_handover.settings_changed",command,authRef);
   Map<String,Object> m=new LinkedHashMap<>();m.put("version",expectedVersion+1);m.put("unacceptedEscalationHours",hours);m.put("wardUnacceptedMinutes",wardMinutes);return m;
  });
 }
 /**
  * Hands over every occupied bed of a ward at once. Needs nursing_handover:submit.
  * A patient's own entry wins over the ward's text; without a list of tasks the sender's own open tasks go along; a patient who already has an open handover is left out. Refuses when no patient remains.
  * Writes one handover for each patient and one ward handover, in one transaction.
  */
 public WardResult submitWard(TrustedAccessContext a,UUID command,UUID wardId,UUID receiver,String shiftLabel,String generalMessage,Sbar wardSbar,String stability,List<String> todos,String waitingFor,List<String> questions,List<WardPatient> patients,Instant now){
  NursingDb.need(a,"nursing_handover:submit");
  if(receiver==null||wardId==null||receiver.equals(a.actorId()))throw new Refused("maker_checker_violation");
  if(patients==null)patients=List.of();
  if(patients.size()>100)throw new Refused("invalid_handover");
  List<String> wardTodos=boundedStrings(todos,20,300);
  List<String> wardQuestions=boundedStrings(questions,20,500);
  String wardStability=stability==null?null:stability.strip().toUpperCase(Locale.ROOT);
  if(wardStability!=null&&!Set.of("STABLE","WATCH","UNSTABLE").contains(wardStability))throw new Refused("invalid_handover");
  String wSit=wardSbar==null?null:optPart(wardSbar.situation(),1000),wBkg=wardSbar==null?null:optPart(wardSbar.background(),1000),
   wAss=wardSbar==null?null:optPart(wardSbar.assessment(),1000),wRec=wardSbar==null?null:optPart(wardSbar.recommendation(),1000);
  String label=optPart(shiftLabel,80),general=optPart(generalMessage,1000),waiting=optPart(waitingFor,500);
  var senderShift=verifiedShift(a.actorId(),now);
  Map<UUID,WardPatient> byEncounter=new HashMap<>();
  for(WardPatient p:patients){if(p==null||p.encounterId()==null||p.patientId()==null)throw new Refused("invalid_handover");if(byEncounter.put(p.encounterId(),p)!=null)throw new Refused("invalid_handover");}
  record BedRow(UUID encounter,UUID patient){}
  // The beds module answers through its own API, before this transaction opens.
  List<BedRow> bedsPreRead;
  try{var board=bedApi.bedsOfWard(a,wardId);bedsPreRead=new ArrayList<>();for(var m:board){Object e=m.get("encounterId"),p=m.get("patientId");if(e!=null&&p!=null)bedsPreRead.add(new BedRow(UUID.fromString(String.valueOf(e)),UUID.fromString(String.valueOf(p))));}}
  catch(BedOccupancyJdbc.Refused r){throw new Refused("not_found".equals(r.code())?"invalid_ward":r.code());}
  // Everybody the nurse wrote for and everybody in a bed of the ward: who of them is not in the handover is named in the answer.
  Map<UUID,UUID> stays=new LinkedHashMap<>();Set<UUID> inBed=new HashSet<>();
  for(BedRow bed:bedsPreRead){stays.put(bed.encounter(),bed.patient());inBed.add(bed.encounter());}
  for(WardPatient p:patients)stays.putIfAbsent(p.encounterId(),p.patientId());
  return NursingDb.tx(connections,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT batch_id,status,patient_count,ward_id,sender_id,receiver_id FROM nursing_ward_handovers WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!wardId.equals(r.getObject(4,UUID.class))||!a.actorId().equals(r.getObject(5,UUID.class))||!receiver.equals(r.getObject(6,UUID.class)))throw new Refused("command_id_reused");
     UUID batch=r.getObject(1,UUID.class);return new WardResult(batch,r.getString(2),true,r.getInt(3),leftOut(c,batch,stays,inBed));
    }}
   }
   // occupied beds were pre-read through the M04 beds API (bedsPreRead)
   allowed(c,a,senderShift);
   SettingsNow cur=settingsNow(c,a);
   UUID batchId=UUID.randomUUID();
   send(c,a,batchId,receiver,null,label,general,authRef,now); // V1175: a ward handover has a number too
   String questionsJson=NursingJson.canonical(wardQuestions);
   // A patient whose handover still waits for its receiver is left out.
   List<BedRow> going=new ArrayList<>();
   for(BedRow bed:bedsPreRead)try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM nursing_handovers WHERE encounter_id=? AND status='SUBMITTED'")){
    s.setQueryTimeout(5);s.setObject(1,bed.encounter());try(ResultSet r=s.executeQuery()){if(!r.next())going.add(bed);}
   }
   if(going.isEmpty())throw new Refused(bedsPreRead.isEmpty()?"invalid_handover":"handover_open_exists");
   // The ward handover comes first: every patient's handover points at it (nursing_handovers_batch_fk).
   NursingDb.exec(c,"INSERT INTO nursing_ward_handovers (tenant_id,facility_id,batch_id,command_id,ward_id,sender_id,receiver_id,sender_shift_id,shift_label,general_message,questions,patient_count,status,authorization_ref,submitted_at,settings_version,escalation_due_at,sender_shift_check) VALUES (?,?,?,?,?,?,?,?,?,?,?::jsonb,?,'SUBMITTED',?,?,?,?,?)",
    a.tenantId(),a.facilityId(),batchId,command,wardId,a.actorId(),receiver,senderShift.shiftId(),label,general,questionsJson,going.size(),authRef,now,cur.version(),java.sql.Timestamp.from(now.plus(cur.hours(),java.time.temporal.ChronoUnit.HOURS)),senderShift.check());
   for(BedRow bed:going){
    WardPatient entry=byEncounter.get(bed.encounter());
    if(entry!=null&&!bed.patient().equals(entry.patientId()))throw new Refused("invalid_handover");
    context.requireInpatient(a,bed.encounter(),bed.patient());
    String sit=entry!=null&&entry.situation()!=null?optPart(entry.situation(),1000):wSit;
    String rec=entry!=null&&entry.recommendation()!=null?optPart(entry.recommendation(),1000):wRec;
    if(sit==null||rec==null)throw new Refused("invalid_handover");
    String bkg=entry!=null&&entry.background()!=null?optPart(entry.background(),1000):wBkg;
    String ass=entry!=null&&entry.assessment()!=null?optPart(entry.assessment(),1000):wAss;
    String stab=entry!=null&&entry.stability()!=null?entry.stability().strip().toUpperCase(Locale.ROOT):wardStability;
    if(stab!=null&&!Set.of("STABLE","WATCH","UNSTABLE").contains(stab))throw new Refused("invalid_handover");
    List<String> pTodos=entry!=null&&entry.todos()!=null?boundedStrings(entry.todos(),20,300):wardTodos;
    String pWaiting=entry!=null&&entry.waitingFor()!=null?optPart(entry.waitingFor(),500):waiting;
    List<UUID> tasks=entry!=null&&entry.outstandingTasks()!=null?entry.outstandingTasks():NursingTaskJdbc.openOf(c,a.actorId(),bed.encounter(),bed.patient());
    if(tasks.size()>50||new HashSet<>(tasks).size()!=tasks.size())throw new Refused("invalid_handover");
    for(UUID t:tasks){
     try(PreparedStatement s=c.prepareStatement("SELECT patient_id FROM nursing_tasks WHERE task_id=?")){
      s.setQueryTimeout(5);s.setObject(1,t);try(ResultSet r=s.executeQuery()){if(!r.next()||!bed.patient().equals(r.getObject(1,UUID.class)))throw new Refused("invalid_task_reference");}
     }
    }
    String tasksJson=taskList(tasks),dosesJson=taskList(dosesToGive(c,a,bed.encounter(),bed.patient()));
    String todosJson=NursingJson.canonical(pTodos);
    NursingDb.exec(c,"INSERT INTO nursing_handovers (tenant_id,facility_id,handover_id,command_id,patient_id,encounter_id,sender_id,receiver_id,sender_shift_id,situation,background,assessment,recommendation,outstanding_task_ids,status,authorization_ref,submitted_at,due_dose_ids,ward_batch_id,ward_id,stability,todos,waiting_for,send_id,sender_shift_check) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,'SUBMITTED',?,?,?::jsonb,?,?,?,?::jsonb,?,?,?)",
     a.tenantId(),a.facilityId(),UUID.randomUUID(),UUID.nameUUIDFromBytes((command+"|"+bed.encounter()).getBytes(java.nio.charset.StandardCharsets.UTF_8)),bed.patient(),bed.encounter(),a.actorId(),receiver,senderShift.shiftId(),sit,bkg==null?"":bkg,ass==null?"":ass,rec,tasksJson,authRef,now,dosesJson,batchId,wardId,stab,todosJson,pWaiting,batchId,senderShift.check());
   }
   NursingDb.outbox(c,a,"nursing_ward_handover",batchId,1,"nursing_ward_handover.submitted",command,authRef,null);
   return new WardResult(batchId,"SUBMITTED",false,going.size(),leftOut(c,batchId,stays,inBed));
  });
 }
 /**
  * Of these stays, those the ward handover does not hold, with the reason: NOT_IN_BED (no longer in a bed of the ward), HANDOVER_OPEN (an earlier
  * handover still waits for its receiver) or NOT_INCLUDED (a retry only: the patient came to the ward, or the earlier handover was decided, since).
  */
 private static List<LeftOut> leftOut(Connection c,UUID batch,Map<UUID,UUID> stays,Set<UUID> inBed)throws SQLException{
  List<LeftOut> out=new ArrayList<>();
  try(PreparedStatement s=c.prepareStatement("SELECT COALESCE(bool_or(ward_batch_id=?),false),COALESCE(bool_or(status='SUBMITTED'),false) FROM nursing_handovers WHERE encounter_id=?")){
   s.setQueryTimeout(5);
   for(var stay:stays.entrySet()){
    s.setObject(1,batch);s.setObject(2,stay.getKey());
    try(ResultSet r=s.executeQuery()){r.next();if(!r.getBoolean(1))out.add(new LeftOut(stay.getKey(),stay.getValue(),!inBed.contains(stay.getKey())?"NOT_IN_BED":r.getBoolean(2)?"HANDOVER_OPEN":"NOT_INCLUDED"));}
   }
  }
  return out;
 }
 /** Accepts a ward handover: every open patient handover in it, and the listed tasks of each. Only the named receiver may. */
 public WardResult ackWard(TrustedAccessContext a,UUID command,UUID batchId,Instant now){
  NursingDb.need(a,"nursing_handover:acknowledge");
  var shift=verifiedShift(a.actorId(),now);
  return NursingDb.tx(connections,c->{
   UUID sender,receiver,decidedBy,decisionCommand;String status;int count;
   try(PreparedStatement s=c.prepareStatement("SELECT sender_id,receiver_id,status,patient_count,decision_command_id,decided_by FROM nursing_ward_handovers WHERE batch_id=? FOR UPDATE")){
    s.setQueryTimeout(5);s.setObject(1,batchId);
    try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");sender=r.getObject(1,UUID.class);receiver=r.getObject(2,UUID.class);status=r.getString(3);count=r.getInt(4);decisionCommand=r.getObject(5,UUID.class);decidedBy=r.getObject(6,UUID.class);}
   }
   if(command.equals(decisionCommand)){
    if(!a.actorId().equals(decidedBy))throw new Refused("command_id_reused");
    return new WardResult(batchId,status,true,count,List.of());
   }
   if(a.actorId().equals(sender))throw new Refused("maker_checker_violation");
   if(!a.actorId().equals(receiver))throw new Refused("not_designated_receiver");
   if(!"SUBMITTED".equals(status))throw new Refused("already_decided");
   allowed(c,a,shift);
   record OpenRow(UUID id,UUID patient,String outstanding){}
   List<OpenRow> open=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT handover_id,patient_id,outstanding_task_ids::text FROM nursing_handovers WHERE ward_batch_id=? AND status='SUBMITTED' FOR UPDATE")){
    s.setQueryTimeout(5);s.setObject(1,batchId);try(ResultSet r=s.executeQuery()){while(r.next())open.add(new OpenRow(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3)));}
   }
   for(OpenRow row:open){
    List<UUID> listed=new ArrayList<>();for(String t:ids(row.outstanding()))listed.add(UUID.fromString(t));
    List<String> moved=NursingTaskJdbc.transferOnHandover(c,a,row.id(),command,sender,row.patient(),listed,shift.shiftId(),now,authRef).stream().map(UUID::toString).sorted().toList();
    // A decision command id is unique per handover: the id of the ward's decision itself would be refused at the second patient.
    UUID decision=UUID.nameUUIDFromBytes((command+"|"+row.id()).getBytes(java.nio.charset.StandardCharsets.UTF_8));
    if(NursingDb.exec(c,"UPDATE nursing_handovers SET status='ACKNOWLEDGED',decision_command_id=?,decided_by=?,decided_at=?,decision_shift_id=?,decision_authorization_ref=?,transferred_task_ids=?::jsonb,decision_shift_check=? WHERE handover_id=? AND status='SUBMITTED'",
     decision,a.actorId(),now,shift.shiftId(),authRef,NursingJson.canonical(moved),shift.check(),row.id())!=1)throw new Refused("already_decided");
   }
   if(NursingDb.exec(c,"UPDATE nursing_ward_handovers SET status='ACKNOWLEDGED',decision_command_id=?,decided_by=?,decided_at=?,decision_shift_id=?,decision_authorization_ref=?,decision_shift_check=? WHERE batch_id=?",
    command,a.actorId(),now,shift.shiftId(),authRef,shift.check(),batchId)!=1)throw new Refused("already_decided");
   NursingDb.outbox(c,a,"nursing_ward_handover",batchId,2,"nursing_ward_handover.acknowledged",command,authRef,null);
   return new WardResult(batchId,"ACKNOWLEDGED",false,count,List.of());
  });
 }
 /**
  * A list of handovers: "mine" (sent by the caller), "myHistory" (sent or received, decided), "history" (all decided), "unit" (all) or
  * "toWard" (V1642: given to the next shift of the ward named by wardId, waiting or taken, so the ward reads who took what). Needs nursing_handover:read.
  */
 public List<Map<String,Object>> listScoped(TrustedAccessContext a,String scope,UUID wardId,Instant from,Instant to,int limit){
  NursingDb.need(a,"nursing_handover:read");
  int lim=Math.max(1,Math.min(100,limit<=0?50:limit));
  String sc=scope==null?"mine":scope;
  return NursingDb.tx(connections,c->{
   StringBuilder sql=new StringBuilder("SELECT "+COLS+" FROM nursing_handovers WHERE 1=1");
   List<Object> binds=new ArrayList<>();
   if("mine".equals(sc)){sql.append(" AND sender_id=?");binds.add(a.actorId());}
   else if("history".equals(sc))sql.append(" AND status<>'SUBMITTED'");
   else if("myHistory".equals(sc)){sql.append(" AND status<>'SUBMITTED' AND (sender_id=? OR receiver_id=? OR (receiver_ward_id IS NOT NULL AND status='ACKNOWLEDGED' AND decided_by=?))");binds.add(a.actorId());binds.add(a.actorId());binds.add(a.actorId());}
   else if("toWard".equals(sc)){if(wardId==null)throw new Refused("filter_required");sql.append(" AND receiver_ward_id=?");binds.add(wardId);}
   else if(!"unit".equals(sc))throw new Refused("invalid_filter");
   if(wardId!=null&&!"toWard".equals(sc)){sql.append(" AND ward_id=?");binds.add(wardId);}
   if(from!=null){sql.append(" AND submitted_at>=?");binds.add(java.sql.Timestamp.from(from));}
   if(to!=null){sql.append(" AND submitted_at<=?");binds.add(java.sql.Timestamp.from(to));}
   sql.append(" ORDER BY submitted_at DESC,handover_id LIMIT ?");binds.add(lim);
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement(sql.toString())){
    s.setQueryTimeout(5);for(int i=0;i<binds.size();i++)s.setObject(i+1,binds.get(i));
    try(ResultSet r=s.executeQuery()){while(r.next())out.add(row(r));}
   }
   return out;
  });
 }
 /** The roles whose notes the caller may read, taken from the caller's own permissions. */
 private static Set<String> noteRoles(TrustedAccessContext a){
  Set<String> roles=new HashSet<>();
  for(String cap:a.capabilities()){
   // bare "nursing_handover_note:read" carries no role; only the role-scoped form
   // nursing_handover_note:<ROLE>:read adds a role (guard avoids substring(22,21)).
   if(cap.startsWith("nursing_handover_note:")&&cap.endsWith(":read")&&cap.length()>"nursing_handover_note:".length()+":read".length()){
    String mid=cap.substring("nursing_handover_note:".length(),cap.length()-":read".length()).toUpperCase(Locale.ROOT);
    if(mid.matches("[A-Z][A-Z0-9_]{1,31}"))roles.add(mid);
   }
  }
  if(a.capabilities().contains("nursing_handover:read")){roles.add("NURSE");roles.add("CHARGE_NURSE");}
  return roles;
 }
 /** Note read gate: bare note read, nursing handover read, or any role-scoped
  *  nursing_handover_note:<ROLE>:read (e.g. registrar's reception role). Rows stay
  *  limited to the caller's own notes, notes to them, and notes to roles they hold. */
 static void needNoteRead(TrustedAccessContext a){
  if(a.capabilities().contains("nursing_handover_note:read")||a.capabilities().contains("nursing_handover:read")||!noteRoles(a).isEmpty())return;
  throw new Refused("permission_denied");
 }
 private static Map<String,Object> noteRow(ResultSet r) throws SQLException {
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("noteId",r.getString(1));m.put("toRole",r.getString(2));m.put("toUserId",r.getString(3));m.put("wardId",r.getString(4));
  m.put("senderId",r.getString(5));m.put("body",r.getString(6));m.put("status",r.getString(7));m.put("createdAt",NursingDb.iso(r,8));
  m.put("acknowledgedBy",r.getString(9));m.put("acknowledgedAt",NursingDb.iso(r,10));
  return m;
 }
 private static final String NOTE_COLS="note_id,to_role,to_user_id,ward_id,sender_id,body,status,created_at,acknowledged_by,acknowledged_at";
 /** Leaves a note for a role, or for one person in that role. Needs nursing_handover:submit or nursing_handover_note:write. */
 public Map<String,Object> createNote(TrustedAccessContext a,UUID command,String toRole,UUID toUserId,UUID wardId,String body,Instant now){
  needAny(a,"nursing_handover:submit","nursing_handover_note:write");
  if(toRole==null||!toRole.strip().toUpperCase(Locale.ROOT).matches("[A-Z][A-Z0-9_]{2,31}"))throw new Refused("invalid_note");
  String role=toRole.strip().toUpperCase(Locale.ROOT);
  if(body==null||body.strip().isEmpty()||body.strip().length()>1000||body.strip().chars().anyMatch(ch->ch<0x20||ch==0x7F))throw new Refused("invalid_note");
  String text=body.strip();
  return NursingDb.tx(connections,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT "+NOTE_COLS+" FROM nursing_handover_notes WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!role.equals(r.getString(2))||!text.equals(r.getString(6))||!a.actorId().equals(r.getObject(5,UUID.class)))throw new Refused("command_id_reused");
     return noteRow(r);
    }}
   }
   SettingsNow cur=settingsNow(c,a);
   UUID id=UUID.randomUUID();
   NursingDb.exec(c,"INSERT INTO nursing_handover_notes (tenant_id,facility_id,note_id,command_id,to_role,to_user_id,ward_id,sender_id,body,status,authorization_ref,created_at,settings_version,escalation_due_at) VALUES (?,?,?,?,?,?,?,?,?,'OPEN',?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,role,toUserId,wardId,a.actorId(),text,authRef,now,cur.version(),java.sql.Timestamp.from(now.plus(cur.hours(),java.time.temporal.ChronoUnit.HOURS)));
   NursingDb.outbox(c,a,"nursing_handover_note",id,1,"nursing_handover_note.created",command,authRef,null);
   try(PreparedStatement s=c.prepareStatement("SELECT "+NOTE_COLS+" FROM nursing_handover_notes WHERE note_id=?")){
    s.setQueryTimeout(5);s.setObject(1,id);try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("unavailable");return noteRow(r);}
   }
  });
 }
 /** Notes: "mine" (written by the caller), "inbox" (open, to the caller or to a role of the caller) or "unit" (the same with the accepted ones). */
 public List<Map<String,Object>> listNotes(TrustedAccessContext a,String scope,int limit){
  needNoteRead(a);
  int lim=Math.max(1,Math.min(100,limit<=0?50:limit));
  String sc=scope==null?"inbox":scope;
  Set<String> roles=noteRoles(a);
  return NursingDb.tx(connections,c->{
   StringBuilder sql=new StringBuilder("SELECT "+NOTE_COLS+" FROM nursing_handover_notes WHERE 1=1");
   List<Object> binds=new ArrayList<>();
   if("mine".equals(sc)){sql.append(" AND sender_id=?");binds.add(a.actorId());}
   else if("unit".equals(sc)||"inbox".equals(sc)){
    if("inbox".equals(sc))sql.append(" AND status='OPEN'");
    sql.append(" AND (sender_id=? OR to_user_id=?");
    binds.add(a.actorId());binds.add(a.actorId());
    if(!roles.isEmpty()){sql.append(" OR (to_user_id IS NULL AND to_role IN (");for(String role:roles){sql.append("?,");binds.add(role);}sql.setLength(sql.length()-1);sql.append("))");}
    sql.append(")");
   }else throw new Refused("invalid_filter");
   sql.append(" ORDER BY created_at DESC,note_id LIMIT ?");binds.add(lim);
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement(sql.toString())){
    s.setQueryTimeout(5);for(int i=0;i<binds.size();i++)s.setObject(i+1,binds.get(i));
    try(ResultSet r=s.executeQuery()){while(r.next())out.add(noteRow(r));}
   }
   return out;
  });
 }
 /** Accepts a note, once. Only the person it names, or anyone in its role when it names nobody; never its author. */
 public Map<String,Object> ackNote(TrustedAccessContext a,UUID command,UUID noteId,Instant now){
  needNoteRead(a);
  return NursingDb.tx(connections,c->{
   UUID sender,toUser,ackCommand,ackBy;String toRole,status;
   try(PreparedStatement s=c.prepareStatement("SELECT sender_id,to_user_id,to_role,status,ack_command_id,acknowledged_by FROM nursing_handover_notes WHERE note_id=? FOR UPDATE")){
    s.setQueryTimeout(5);s.setObject(1,noteId);
    try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");sender=r.getObject(1,UUID.class);toUser=r.getObject(2,UUID.class);toRole=r.getString(3);status=r.getString(4);ackCommand=r.getObject(5,UUID.class);ackBy=r.getObject(6,UUID.class);}
   }
   if(command.equals(ackCommand)){
    if(!a.actorId().equals(ackBy))throw new Refused("command_id_reused");
   }else{
    if(!"OPEN".equals(status))throw new Refused("already_decided");
    if(a.actorId().equals(sender))throw new Refused("maker_checker_violation");
    boolean addressee=toUser!=null?a.actorId().equals(toUser):noteRoles(a).contains(toRole);
    if(!addressee)throw new Refused("not_designated_receiver");
    if(NursingDb.exec(c,"UPDATE nursing_handover_notes SET status='ACKNOWLEDGED',ack_command_id=?,acknowledged_by=?,acknowledged_at=?,ack_authorization_ref=? WHERE note_id=? AND status='OPEN'",
     command,a.actorId(),now,authRef,noteId)!=1)throw new Refused("already_decided");
    NursingDb.outbox(c,a,"nursing_handover_note",noteId,2,"nursing_handover_note.acknowledged",command,authRef,null);
   }
   try(PreparedStatement s=c.prepareStatement("SELECT "+NOTE_COLS+" FROM nursing_handover_notes WHERE note_id=?")){
    s.setQueryTimeout(5);s.setObject(1,noteId);try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("unavailable");return noteRow(r);}
   }
  });
 }

 /**
  * The receiving nurse's inbox: first the open handovers given to the next shift of a ward where the caller works now (V1642; forMyWard is true,
  * late ones first), then the open handovers addressed to the caller by name. The caller's own handovers to a ward are not hers to take and are left out.
  */
 public List<Map<String,Object>> inbox(TrustedAccessContext a){return inbox(a,Instant.now());}
 public List<Map<String,Object>> inbox(TrustedAccessContext a,Instant now){
  NursingDb.need(a,"nursing_handover:read");
  return NursingDb.tx(connections,c->{
   List<Map<String,Object>> out=new ArrayList<>();
   Map<UUID,Boolean> mine=new HashMap<>();
   try(PreparedStatement s=c.prepareStatement("SELECT "+COLS+" FROM nursing_handovers WHERE receiver_ward_id IS NOT NULL AND status='SUBMITTED' AND sender_id<>? ORDER BY accept_due_at,handover_id LIMIT 200")){
    s.setQueryTimeout(5);s.setObject(1,a.actorId());
    try(ResultSet r=s.executeQuery()){while(r.next()&&out.size()<100){
     UUID ward=r.getObject(27,UUID.class);
     Boolean on=mine.get(ward);
     if(on==null){on=onWard(c,a,ward,now);mine.put(ward,on);}
     if(on){var m=row(r);m.put("forMyWard",true);out.add(m);}
    }}
   }
   try(PreparedStatement s=c.prepareStatement("SELECT "+COLS+" FROM nursing_handovers WHERE receiver_id=? AND status='SUBMITTED' ORDER BY submitted_at,handover_id LIMIT 100")){
    s.setQueryTimeout(5);s.setObject(1,a.actorId());try(ResultSet r=s.executeQuery()){while(r.next())out.add(row(r));}
   }
   return out;
  });
 }

 public static final String LATE="nursing_handover.late";
 /**
  * V1642: tells the head nurse, once, of each handover given to a ward that nobody accepted within the hospital's minutes (accept_due_at, stamped by the
  * database; database clock). The head nurse is who planned a shift running on the ward now and is at work; when there is none, the nurses of that
  * shift and the sender: too many people is better than nobody. One row in nursing_handover_late_flags and one outbox event (handover id and the
  * people, no patient), in one transaction; NursingTaskReminderRelay brings it to their inbox. Needs nursing_task:escalate (the sweep's identity).
  */
 public List<UUID> flagLate(TrustedAccessContext a,int limit,Instant now){
  NursingDb.need(a,"nursing_task:escalate");
  if(limit<1||limit>200)throw new Refused("invalid_limit");
  Map<UUID,Boolean> working=new HashMap<>();
  return NursingDb.tx(connections,c->{
   record Late(UUID id,UUID ward,UUID sender){}
   List<Late> late=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT h.handover_id,h.receiver_ward_id,h.sender_id FROM nursing_handovers h WHERE h.status='SUBMITTED' AND h.receiver_ward_id IS NOT NULL AND clock_timestamp()>h.accept_due_at "
     +"AND NOT EXISTS (SELECT 1 FROM nursing_handover_late_flags f WHERE f.tenant_id=h.tenant_id AND f.facility_id=h.facility_id AND f.handover_id=h.handover_id) ORDER BY h.accept_due_at,h.handover_id LIMIT ? FOR UPDATE OF h SKIP LOCKED")){
    s.setQueryTimeout(5);s.setInt(1,limit);
    try(ResultSet r=s.executeQuery()){while(r.next())late.add(new Late(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class)));}
   }
   List<UUID> out=new ArrayList<>();
   for(Late h:late){
    var running=WardShiftReads.running(c,a.tenantId(),a.facilityId(),h.ward(),null,now);
    Set<UUID> nurses=new LinkedHashSet<>(),heads=new LinkedHashSet<>();
    for(var s:running)nurses.add(s.nurse());
    for(var s:running)if(nurses.contains(s.plannedBy())||working.computeIfAbsent(s.plannedBy(),p->"VERIFIED".equals(shifts.standing(p,now).check())))heads.add(s.plannedBy());
    if(heads.isEmpty()){nurses.add(h.sender());heads=nurses;}
    String people=heads.stream().limit(40).map(p->NursingJson.quote(p.toString())).collect(java.util.stream.Collectors.joining(","));
    if(NursingDb.exec(c,"INSERT INTO nursing_handover_late_flags (tenant_id,facility_id,handover_id,flagged_at,told,authorization_ref) VALUES (?,?,?,?,?::jsonb,?) ON CONFLICT (tenant_id,facility_id,handover_id) DO NOTHING",
      a.tenantId(),a.facilityId(),h.id(),now,"["+people+"]",authRef)!=1)continue;
    NursingDb.outbox(c,a,"nursing_handover",h.id(),1,LATE,UUID.randomUUID(),authRef,"\"handoverId\":"+NursingJson.quote(h.id().toString())+",\"recipientIds\":["+people+"]");
    out.add(h.id());
   }
   return out;
  });
 }
}
