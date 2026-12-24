package org.medicuria.nursing;

import java.sql.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.medicuria.doseadministration.api.DoseReportReads;
import org.medicuria.medication.api.DoseRoundOrderReads;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.security.TrustedAccessContext;

/**
 * V1165: the one shared way a nurse's report reaches the doctor (3-nurse.html). A report is an append-only row written in one transaction with
 * its hash-chained audit row and the outbox event nursing_report.raised (ids and the kind, no clinical words). {@link NurseDoctorReportRelay}
 * hands the event to M37 and records the delivery here. Three entrances:
 *  - {@link #report}: the nurse presses "Tell the doctor" (worry on the round, vital sign outside the range, medicine order she cannot do);
 *  - {@link #raise}: another M10 command adds the report inside its own transaction (death, side effect after a dose);
 *  - {@link #fromDose}: the relay turns M09's "dose not given" event into a report, so M09 never depends on nursing.
 * Who receives it is a facility setting ({@link NurseDoctorReportSettings}). A report never confirms a death and never changes an order or a dose.
 */
public final class NurseDoctorReportJdbc {
 public static final String AGGREGATE="nurse_doctor_report",RAISED="nursing_report.raised",DELIVERED="nursing_report.delivered";
 /** What a nurse may send herself. The other kinds are written only by the command or event they belong to. */
 static final Set<String> BY_HAND=Set.of("WARD_CONCERN","VITAL_SIGN","ORDER_NOT_DONE");
 private static final Set<String> ABOUT_MEDICINES=Set.of("DOSE_NOT_GIVEN","SIDE_EFFECT","ORDER_NOT_DONE");
 /** order: the medicine order behind the report, used only to find its prescriber; it is not stored. happenedAt: the time a death was found or a dose recorded. */
 record New(String kind,UUID patient,UUID encounter,UUID source,UUID order,String outcome,String reasonCode,String subject,String note,UUID reportedBy,Instant happenedAt){}
 public record Input(String kind,UUID patient,UUID encounter,UUID order,String reasonCode,String subject,String note){}
 public record Result(UUID reportId,boolean replayed){}
 /** What the relay needs to address one report. recipient is null for the doctor on duty; delivered: M37 has it already. A report never goes back to its sender. */
 record Address(String kind,String outcome,UUID recipient,boolean delivered,UUID reportedBy){}
 private final NursingDb.Open connections;private final String authRef;
 public NurseDoctorReportJdbc(NursingDb.Open connections,String authorizationRef){this.connections=Objects.requireNonNull(connections);this.authRef=NursingDb.authRef(authorizationRef);}

 private static String strip(String s,int max){
  if(s==null)return null;
  String v=s.strip();
  if(v.isEmpty()||v.length()>max)throw new Refused("invalid_report");
  return v;
 }
 /** A medicine's name as the report's subject, cut to the column's length; null when the record has none. */
 static String subject(String medicine){
  if(medicine==null||medicine.isBlank())return null;
  String v=medicine.strip();
  return v.length()<=200?v:v.substring(0,200).strip();
 }
 private static String text(UUID u){return u==null?null:u.toString();}

 /** Writes the report, its audit row and its event in the caller's transaction. */
 static UUID raise(Connection c,TrustedAccessContext a,String authRef,UUID command,New n,Instant now)throws SQLException{
  UUID recipient=null;
  if(n.order()!=null&&ABOUT_MEDICINES.contains(n.kind())&&"PRESCRIBER_FOR_MEDICINES".equals(NurseDoctorReportSettings.inForce(c,a).receiver())){
   var order=DoseRoundOrderReads.forOrders(c,a.tenantId(),a.facilityId(),List.of(n.order())).get(n.order());
   if(order!=null)recipient=order.prescriberId();
  }
  UUID id=UUID.randomUUID();
  NursingDb.exec(c,"INSERT INTO nurse_doctor_reports (tenant_id,facility_id,report_id,command_id,kind,patient_id,encounter_id,source_id,outcome,reason_code,subject,note,recipient_id,happened_at,reported_by,reported_at,recorded_by,authorization_ref) VALUES (?,?,?,?,?,?,?::uuid,?::uuid,?,?,?,?,?::uuid,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),id,command,n.kind(),n.patient(),text(n.encounter()),text(n.source()),n.outcome(),n.reasonCode(),n.subject(),n.note(),text(recipient),n.happenedAt(),n.reportedBy(),now,a.actorId(),authRef);
  NursingDb.outbox(c,a,AGGREGATE,id,1,RAISED,command,authRef,"\"reportId\":"+NursingJson.quote(id.toString())+",\"kind\":"+NursingJson.quote(n.kind()));
  return id;
 }

 /** The nurse tells the doctor. Idempotent by command id: a retry after a lost reply finds the same report. */
 public Result report(TrustedAccessContext a,UUID command,Input in,Instant now){
  NursingDb.need(a,"nursing_task:perform");
  if(command==null||in==null||in.patient()==null||in.kind()==null||!BY_HAND.contains(in.kind()))throw new Refused("invalid_report");
  String subject=strip(in.subject(),200),note=strip(in.note(),1000);
  boolean order="ORDER_NOT_DONE".equals(in.kind());
  if(order!=(in.order()!=null)||order!=(in.reasonCode()!=null)||("WARD_CONCERN".equals(in.kind())&&note==null))throw new Refused("invalid_report");
  if(order)NursingDb.reason(in.reasonCode());
  return NursingDb.inTx(connections,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT report_id,kind,patient_id,encounter_id,source_id,reason_code,subject,note,reported_by FROM nurse_doctor_reports WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     if(!in.kind().equals(r.getString(2))||!in.patient().equals(r.getObject(3,UUID.class))||!Objects.equals(in.encounter(),r.getObject(4,UUID.class))||!Objects.equals(in.order(),r.getObject(5,UUID.class))
        ||!Objects.equals(in.reasonCode(),r.getString(6))||!Objects.equals(subject,r.getString(7))||!Objects.equals(note,r.getString(8))||!a.actorId().equals(r.getObject(9,UUID.class)))throw new Refused("command_id_reused");
     return new Result(r.getObject(1,UUID.class),true);
    }}
   }
   NursingDb.checkPatient(c,a,in.patient());
   if(order){
    // the order must be this patient's, in this hospital
    var o=DoseRoundOrderReads.forOrders(c,a.tenantId(),a.facilityId(),List.of(in.order())).get(in.order());
    if(o==null||!in.patient().equals(o.patientId()))throw new Refused("not_found");
   }
   return new Result(raise(c,a,authRef,command,new New(in.kind(),in.patient(),in.encounter(),in.order(),in.order(),null,in.reasonCode(),subject,note,a.actorId(),now),now),false);
  });
 }

 /**
  * The relay's step for M09's "dose not given" event: one report per event, unless the hospital's setting leaves that outcome out or the
  * event is older than the late limit. {@code event} is the outbox event id, so a repeated delivery of the event finds the report.
  */
 void fromDose(TrustedAccessContext relay,UUID event,UUID dose,Instant now){
  NursingDb.<Void>inTx(connections,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM nurse_doctor_reports WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,event);
    try(ResultSet r=s.executeQuery()){if(r.next())return null;}
   }
   var settings=NurseDoctorReportSettings.inForce(c,relay);
   if("OFF".equals(settings.doseNotGiven()))return null;
   var d=DoseReportReads.find(c,relay.tenantId(),relay.facilityId(),dose).orElseThrow(()->new Refused("not_found"));
   if("HELD_ONLY".equals(settings.doseNotGiven())&&!"HELD".equals(d.outcome()))return null;
   if(d.recordedAt().plus(Duration.ofHours(settings.lateLimit())).isBefore(now))return null;
   raise(c,relay,authRef,event,new New("DOSE_NOT_GIVEN",d.patientId(),null,dose,d.orderId(),d.outcome(),d.reasonCode(),subject(d.medication()),d.details(),d.recordedBy(),d.recordedAt()),now);
   return null;
  });
 }

 /** Who the relay sends a report to, and whether it was delivered already. */
 Address address(TrustedAccessContext relay,UUID report){
  return NursingDb.inTx(connections,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT r.kind,r.outcome,r.recipient_id,d.report_id IS NOT NULL,r.reported_by FROM nurse_doctor_reports r LEFT JOIN nurse_doctor_report_deliveries d ON d.tenant_id=r.tenant_id AND d.facility_id=r.facility_id AND d.report_id=r.report_id WHERE r.tenant_id=? AND r.facility_id=? AND r.report_id=?")){
    s.setQueryTimeout(5);s.setObject(1,relay.tenantId());s.setObject(2,relay.facilityId());s.setObject(3,report);
    try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");
     // The prescriber who reports on their own order: a colleague on duty is called, not themselves.
     UUID to=r.getObject(3,UUID.class),by=r.getObject(5,UUID.class);return new Address(r.getString(1),r.getString(2),by.equals(to)?null:to,r.getBoolean(4),by);}
   }
  });
 }
 /** M37 holds the message. Recorded once, with its audit row; message is null when M37 only confirmed that it had it already. */
 void delivered(TrustedAccessContext relay,UUID report,UUID event,UUID message,Instant now){
  NursingDb.<Void>inTx(connections,c->{
   int n=NursingDb.exec(c,"INSERT INTO nurse_doctor_report_deliveries (tenant_id,facility_id,report_id,event_id,message_id,delivered_at,recorded_by) VALUES (?,?,?,?,?::uuid,?,?) ON CONFLICT (tenant_id,facility_id,report_id) DO NOTHING",
    relay.tenantId(),relay.facilityId(),report,event,text(message),now,relay.actorId());
   if(n==1)NursingDb.audit(c,relay,AGGREGATE,report,DELIVERED,event,authRef);
   return null;
  });
 }

 /** One report, for the nurse who sent it (has it arrived?) and for the doctor who received it. */
 public Map<String,Object> get(TrustedAccessContext a,UUID report){return read(a,"r.report_id=?",report);}
 /** The report behind an M37 message, for the doctor's Notifications page. */
 public Map<String,Object> byMessage(TrustedAccessContext a,UUID message){return read(a,"d.message_id=?",message);}
 /** One report with its delivery. Needs nursing_task:perform or nursing_task:read. */
 private Map<String,Object> read(TrustedAccessContext a,String where,UUID id){
  if(!a.capabilities().contains("nursing_task:perform"))NursingDb.need(a,"nursing_task:read");
  return NursingDb.inTx(connections,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT r.report_id,r.kind,r.patient_id,r.encounter_id,r.source_id,r.outcome,r.reason_code,r.subject,r.note,r.recipient_id,r.reported_by,r.reported_at,d.delivered_at,r.happened_at"
     +" FROM nurse_doctor_reports r LEFT JOIN nurse_doctor_report_deliveries d ON d.tenant_id=r.tenant_id AND d.facility_id=r.facility_id AND d.report_id=r.report_id WHERE r.tenant_id=? AND r.facility_id=? AND "+where)){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,id);
    try(ResultSet r=s.executeQuery()){
     if(!r.next())throw new Refused("not_found");
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("reportId",r.getString(1));m.put("kind",r.getString(2));m.put("patientId",r.getString(3));m.put("encounterId",r.getString(4));m.put("sourceId",r.getString(5));
     m.put("outcome",r.getString(6));m.put("reasonCode",r.getString(7));m.put("subject",r.getString(8));m.put("note",r.getString(9));m.put("recipientId",r.getString(10));
     m.put("reportedBy",r.getString(11));m.put("reportedAt",NursingDb.iso(r,12));m.put("deliveredAt",NursingDb.iso(r,13));m.put("happenedAt",NursingDb.iso(r,14));
     return m;
    }
   }
  });
 }
}
