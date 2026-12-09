package org.medicuria.nursing;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.security.TrustedAccessContext;

/**
 * M10 nursing shift handover (V083), structured as SBAR (Situation, Background, Assessment, Recommendation; the industry-standard
 * structured handover format). The SBAR text is clinician-entered; nothing is generated or defaulted. A handover is COMPLETE only after the
 * DESIGNATED receiving nurse acknowledges it (M10-S04): the receiver differs from the sender (service check plus database CHECK), is the
 * named receiver (an IDOR guard: anyone else in the facility is refused), and is on a published shift according to the M24 shift-authority
 * feed contract (stale or unreadable feed: refused, fail closed). The sender must be on a published shift to submit. The receiver may instead
 * reject (machine reason code); the sender may withdraw. At most one handover per encounter is open at a time. The decision is a compare-and-set
 * (UPDATE ... WHERE status='SUBMITTED'), so concurrent acknowledgements yield exactly one winner; a retry of the winning command id is a replay.
 * V497 carry-over: the sender also names the medication doses due for the patient (M08 dose ids of the SAME patient, identifiers only), and
 * on acknowledgement every listed task still assigned to the sender moves to the receiving nurse in the same transaction
 * (NursingTaskJdbc.transferOnHandover); the moved ids are recorded once on the handover.
 */
public final class NursingHandoverJdbc {
 public record Result(UUID handoverId,String status,boolean replayed,List<String> transferredTaskIds){
  public Result(UUID handoverId,String status,boolean replayed){this(handoverId,status,replayed,List.of());}
 }
 public record Sbar(String situation,String background,String assessment,String recommendation){}
 private final BedOccupancyJdbc.Connections connections;private final NursingContext context;private final ShiftAuthority shifts;private final String authRef;
 public NursingHandoverJdbc(BedOccupancyJdbc.Connections connections,NursingContext context,ShiftAuthority shifts,String authorizationRef){
  this.connections=Objects.requireNonNull(connections);this.context=Objects.requireNonNull(context);this.shifts=Objects.requireNonNull(shifts);this.authRef=NursingDb.authRef(authorizationRef);
 }
 private static String part(String s){if(s==null||s.isBlank()||s.length()>1000)throw new Refused("invalid_handover");return s.strip();}

 public Result submit(TrustedAccessContext a,UUID command,UUID encounter,UUID patient,UUID receiver,Sbar sbar,List<UUID> outstandingTasks,Instant now){
  return submit(a,command,encounter,patient,receiver,sbar,outstandingTasks,List.of(),now);
 }
 public Result submit(TrustedAccessContext a,UUID command,UUID encounter,UUID patient,UUID receiver,Sbar sbar,List<UUID> outstandingTasks,List<UUID> dueDoses,Instant now){
  NursingDb.need(a,"nursing_handover:submit");
  if(receiver==null||sbar==null||outstandingTasks==null||outstandingTasks.size()>50||new HashSet<>(outstandingTasks).size()!=outstandingTasks.size())throw new Refused("invalid_handover");
  if(dueDoses==null||dueDoses.size()>50||new HashSet<>(dueDoses).size()!=dueDoses.size())throw new Refused("invalid_handover");
  if(receiver.equals(a.actorId()))throw new Refused("maker_checker_violation");
  String s1=part(sbar.situation()),b=part(sbar.background()),as=part(sbar.assessment()),rec=part(sbar.recommendation());
  UUID senderShift=shifts.covering(a.actorId(),now).orElseThrow(()->new Refused("not_on_shift")).shiftId();
  String tasksJson=NursingJson.canonical(outstandingTasks.stream().map(UUID::toString).sorted().toList());
  String dosesJson=NursingJson.canonical(dueDoses.stream().map(UUID::toString).sorted().toList());
  return NursingDb.tx(connections,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT handover_id,encounter_id,patient_id,receiver_id,situation,background,assessment,recommendation,outstanding_task_ids::text,status,due_dose_ids::text FROM nursing_handovers WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!encounter.equals(r.getObject(2,UUID.class))||!patient.equals(r.getObject(3,UUID.class))||!receiver.equals(r.getObject(4,UUID.class))||!s1.equals(r.getString(5))||!b.equals(r.getString(6))||!as.equals(r.getString(7))||!rec.equals(r.getString(8))
        ||!tasksJson.equals(NursingJson.canonical(NursingJson.parse(r.getString(9).getBytes(java.nio.charset.StandardCharsets.UTF_8))))
        ||!dosesJson.equals(NursingJson.canonical(NursingJson.parse(r.getString(11).getBytes(java.nio.charset.StandardCharsets.UTF_8)))))throw new Refused("command_id_reused");
     return new Result(r.getObject(1,UUID.class),r.getString(10),true);
    }}
   }
   context.requireInpatient(a,encounter,patient);
   NursingDb.checkPatient(c,patient);
   for(UUID t:outstandingTasks){
    try(PreparedStatement s=c.prepareStatement("SELECT patient_id FROM nursing_tasks WHERE task_id=?")){
     s.setQueryTimeout(5);s.setObject(1,t);
     try(ResultSet r=s.executeQuery()){if(!r.next()||!patient.equals(r.getObject(1,UUID.class)))throw new Refused("invalid_task_reference");}
    }
   }
   // due doses: identifiers of M08-issued doses of THIS patient only (the dose itself stays owned by M08/M09)
   for(UUID d:dueDoses){
    try(PreparedStatement s=c.prepareStatement("SELECT patient_id FROM medication_order_doses WHERE dose_id=?")){
     s.setQueryTimeout(5);s.setObject(1,d);
     try(ResultSet r=s.executeQuery()){if(!r.next()||!patient.equals(r.getObject(1,UUID.class)))throw new Refused("invalid_dose_reference");}
    }
   }
   UUID id=UUID.randomUUID();
   NursingDb.exec(c,"INSERT INTO nursing_handovers (tenant_id,facility_id,handover_id,command_id,patient_id,encounter_id,sender_id,receiver_id,sender_shift_id,situation,background,assessment,recommendation,outstanding_task_ids,status,authorization_ref,submitted_at,due_dose_ids) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,'SUBMITTED',?,?,?::jsonb)",
    a.tenantId(),a.facilityId(),id,command,patient,encounter,a.actorId(),receiver,senderShift,s1,b,as,rec,tasksJson,authRef,now,dosesJson);
   NursingDb.outbox(c,a,"nursing_handover",id,1,"nursing_handover.submitted",command,authRef,null);
   return new Result(id,"SUBMITTED",false);
  });
 }

 private record H(UUID sender,UUID receiver,String status,UUID decisionCommand,UUID decidedBy,UUID patient,String outstanding,String transferred){}
 private static H lock(Connection c,UUID id) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT sender_id,receiver_id,status,decision_command_id,decided_by,patient_id,outstanding_task_ids::text,transferred_task_ids::text FROM nursing_handovers WHERE handover_id=? FOR UPDATE")){
   s.setQueryTimeout(5);s.setObject(1,id);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");return new H(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3),r.getObject(4,UUID.class),r.getObject(5,UUID.class),r.getObject(6,UUID.class),r.getString(7),r.getString(8));}
  }
 }

 /** The designated receiving nurse acknowledges; only then is the handover complete. */
 public Result acknowledge(TrustedAccessContext a,UUID command,UUID handoverId,Instant now){
  NursingDb.need(a,"nursing_handover:acknowledge");
  UUID shift=shifts.covering(a.actorId(),now).orElseThrow(()->new Refused("not_on_shift")).shiftId();
  return decide(a,command,handoverId,"ACKNOWLEDGED",null,shift,now);
 }
 public Result reject(TrustedAccessContext a,UUID command,UUID handoverId,String reasonCode,Instant now){
  NursingDb.need(a,"nursing_handover:acknowledge");NursingDb.reason(reasonCode);
  UUID shift=shifts.covering(a.actorId(),now).orElseThrow(()->new Refused("not_on_shift")).shiftId();
  return decide(a,command,handoverId,"REJECTED",reasonCode,shift,now);
 }
 /** The sender withdraws an unacknowledged handover. */
 public Result withdraw(TrustedAccessContext a,UUID command,UUID handoverId,String reasonCode,Instant now){
  NursingDb.need(a,"nursing_handover:submit");NursingDb.reason(reasonCode);
  return decide(a,command,handoverId,"WITHDRAWN",reasonCode,null,now);
 }
 private Result decide(TrustedAccessContext a,UUID command,UUID id,String to,String reason,UUID shift,Instant now){
  return NursingDb.tx(connections,c->{
   H h=lock(c,id);
   if(command.equals(h.decisionCommand())){
    if(!to.equals(h.status())||!a.actorId().equals(h.decidedBy()))throw new Refused("command_id_reused");
    return new Result(id,h.status(),true,ids(h.transferred()));
   }
   if(!"SUBMITTED".equals(h.status()))throw new Refused("already_decided");
   if("WITHDRAWN".equals(to)){if(!a.actorId().equals(h.sender()))throw new Refused("not_sender");}
   else{
    if(a.actorId().equals(h.sender()))throw new Refused("maker_checker_violation");
    if(!a.actorId().equals(h.receiver()))throw new Refused("not_designated_receiver");
   }
   // acknowledgement moves the listed open tasks from the sender to the receiving nurse, in this same transaction
   List<String> moved=List.of();String movedJson=null;
   if("ACKNOWLEDGED".equals(to)){
    List<UUID> listed=new ArrayList<>();for(String t:ids(h.outstanding()))listed.add(UUID.fromString(t));
    moved=NursingTaskJdbc.transferOnHandover(c,a,id,command,h.sender(),h.patient(),listed,shift,now,authRef).stream().map(UUID::toString).sorted().toList();
    movedJson=NursingJson.canonical(moved);
   }
   if(NursingDb.exec(c,"UPDATE nursing_handovers SET status=?,decision_command_id=?,decided_by=?,decided_at=?,decision_shift_id=?,decision_reason_code=?,decision_authorization_ref=?,transferred_task_ids=?::jsonb WHERE handover_id=? AND status='SUBMITTED'",
      to,command,a.actorId(),now,shift,reason,authRef,movedJson,id)!=1)throw new Refused("already_decided");
   NursingDb.outbox(c,a,"nursing_handover",id,2,"nursing_handover."+to.toLowerCase(Locale.ROOT),command,authRef,"ACKNOWLEDGED".equals(to)?"\"transferredTasks\":"+moved.size():null);
   return new Result(id,to,false,moved);
  });
 }

 private static Map<String,Object> row(ResultSet r) throws SQLException {
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("handoverId",r.getString(1));m.put("encounterId",r.getString(2));m.put("patientId",r.getString(3));m.put("senderId",r.getString(4));m.put("receiverId",r.getString(5));
  m.put("situation",r.getString(6));m.put("background",r.getString(7));m.put("assessment",r.getString(8));m.put("recommendation",r.getString(9));
  m.put("outstandingTaskIds",NursingJson.parse(r.getString(10).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
  m.put("status",r.getString(11));m.put("complete","ACKNOWLEDGED".equals(r.getString(11)));m.put("submittedAt",NursingDb.iso(r,12));m.put("decidedBy",r.getString(13));m.put("decidedAt",NursingDb.iso(r,14));m.put("decisionReasonCode",r.getString(15));
  m.put("dueDoseIds",NursingJson.parse(r.getString(16).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
  m.put("transferredTaskIds",r.getString(17)==null?null:NursingJson.parse(r.getString(17).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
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
 private static final String COLS="handover_id,encounter_id,patient_id,sender_id,receiver_id,situation,background,assessment,recommendation,outstanding_task_ids::text,status,submitted_at,decided_by,decided_at,decision_reason_code,due_dose_ids::text,transferred_task_ids::text";

 public Map<String,Object> get(TrustedAccessContext a,UUID id){
  NursingDb.need(a,"nursing_handover:read");
  return NursingDb.tx(connections,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT "+COLS+" FROM nursing_handovers WHERE handover_id=?")){
    s.setQueryTimeout(5);s.setObject(1,id);try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");return row(r);}
   }
  });
 }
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
 /** The receiving nurse's inbox: open handovers addressed to the caller. */
 public List<Map<String,Object>> inbox(TrustedAccessContext a){
  NursingDb.need(a,"nursing_handover:read");
  return NursingDb.tx(connections,c->{
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT "+COLS+" FROM nursing_handovers WHERE receiver_id=? AND status='SUBMITTED' ORDER BY submitted_at,handover_id LIMIT 100")){
    s.setQueryTimeout(5);s.setObject(1,a.actorId());try(ResultSet r=s.executeQuery()){while(r.next())out.add(row(r));}
   }
   return out;
  });
 }
}
