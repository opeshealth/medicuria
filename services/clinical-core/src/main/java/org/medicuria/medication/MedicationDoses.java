package org.medicuria.medication;

import java.math.BigDecimal;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Order-owned dose issuance and the read side M09 needs. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off] Contract: docs/program/mega600/M08_DOSE_ISSUANCE_CONTRACT_2026-11-09.md.
 * dose_id is minted here, when the times are issued, never at administration. The times come from the hospital's round times (DoseTimes) when a ward order is signed, or from a person.
 */
public final class MedicationDoses extends MedicationSupport {
 public static final String HIGH_ALERT_FLAG="HIGH_ALERT";
 public MedicationDoses(BedOccupancyJdbc.Connections connections,ModuleGate gate){super(connections,gate);}

 /** status is the M08 lifecycle state of the order now, and orderVersion its current version. alertFlags is never null: an empty set is M30's explicit statement that the drug is not flagged. assessedPost is the safety revision the order was last assessed at; null when never assessed. */
 public record DoseView(UUID doseId,UUID patientId,UUID orderId,long orderVersion,String status,UUID formularyEntryId,long formularyVersion,String display,BigDecimal doseValue,String unitSystem,String unitCode,String routeSystem,String routeCode,Instant scheduledAt,Set<String> alertFlags,UUID encounterId,Long assessedPost){}

 public Map<String,Object> issue(TrustedAccessContext a,UUID command,UUID order,int ifVersion,List<Instant> scheduledTimes,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:dose:issue");
  if(scheduledTimes==null)return issueRounds(a,command,order,ifVersion,auth,now);
  if(scheduledTimes.isEmpty()||scheduledTimes.size()>100||new HashSet<>(scheduledTimes).size()!=scheduledTimes.size())throw new SafetyRefused("invalid_order");
  List<Instant> times=scheduledTimes.stream().sorted().toList();
  String hash=MedicationModel.fingerprint(order,ifVersion,times);UUID patient=patientOf(a,order);
  return guarded(a,patient,"medication.dose.issue",command,auth,"medication:dose:issue",c->{
   PatientSafetyState.Locked l=PatientSafetyState.lock(c,a,patient);
   var prior=replay(c,a,command,"medication.dose.issue",hash);if(prior.isPresent())return prior.get();
   OrderHead h=lockOrder(c,a,order);
   if(!"AUTHORIZED".equals(h.status()))throw new SafetyRefused("order_not_active");
   if(h.version()!=ifVersion)throw new SafetyRefused("stale_version");
   if(PatientSafetyState.orderReviewRequired(h.assessedPost(),l.revision()))throw new SafetyRefused("order_review_required");
   List<Object> ids=new ArrayList<>();
   for(Instant t:times){
    UUID dose=UUID.randomUUID();
    if(insert(c,a,dose,order,h.version(),patient,t,command,now,auth))ids.add(map("doseId",dose.toString(),"scheduledAt",t.toString()));
   }
   if(ids.isEmpty())throw new SafetyRefused("conflict");   // every time given has its dose already
   return finish(c,a,command,"medication.dose.issue",hash,auth,patient,map("orderId",order.toString(),"orderVersion",(long)h.version(),"doses",ids));
  });
 }

 /** One dose row with its event. A dose of this order at this moment that exists already stays as it is: false. */
 private static boolean insert(Connection c,TrustedAccessContext a,UUID dose,UUID order,int version,UUID patient,Instant at,UUID command,Instant now,String auth) throws SQLException {
  if(SafetySql.one(c,"SELECT 1 FROM medication_order_doses WHERE tenant_id=? AND order_id=? AND scheduled_at=?",r->1,a.tenantId(),order,at).isPresent())return false;   // the order row is locked
  SafetySql.exec(c,"INSERT INTO medication_order_doses (tenant_id,facility_id,dose_id,order_id,order_version,patient_id,scheduled_at,command_id,issued_by,issued_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?)",a.tenantId(),a.facilityId(),dose,order,version,patient,at,command,a.actorId(),now,auth);
  event(c,a,"medication_order_dose",dose,1,"medication.dose.issued",command,map("doseId",dose.toString(),"orderId",order.toString(),"orderVersion",(long)version,"patientId",patient.toString(),"scheduledAt",at.toString()));
  return true;
 }
 private static Instant courseStart(Connection c,TrustedAccessContext a,UUID order,Instant now) throws SQLException {
  return SafetySql.one(c,"SELECT min(recorded_at) FROM medication_order_versions WHERE tenant_id=? AND order_id=? AND status='AUTHORIZED'",r->r.getTimestamp(1),a.tenantId(),order).map(Timestamp::toInstant).orElse(now);
 }
 /** The doses of a signed order at the hospital's round times; the caller holds the order row. 0 when it still has doses to come, or when no times can be worked out. */
 static int generate(Connection c,TrustedAccessContext a,UUID order,MedicationModel.OrderContent x,UUID command,Instant now) throws SQLException {
  if(SafetySql.one(c,"SELECT 1 FROM medication_order_doses WHERE tenant_id=? AND order_id=? AND scheduled_at>=?",r->1,a.tenantId(),order,now).isPresent())return 0;
  var in=x.in();
  if(DoseTimes.single(in.frequency().code())&&SafetySql.one(c,"SELECT 1 FROM medication_order_doses WHERE tenant_id=? AND order_id=? LIMIT 1",r->1,a.tenantId(),order).isPresent())return 0;
  Instant at=now.truncatedTo(java.time.temporal.ChronoUnit.MINUTES);
  var times=DoseTimes.from(in.frequency().code(),in.priority(),in.duration()==null?null:in.duration().value(),in.duration()==null?null:in.duration().unitCode(),
   courseStart(c,a,order,at),at,MedicationRoundTimes.inForce(c,a),HospitalDay.zone(a));
  int version=SafetySql.one(c,"SELECT current_version FROM medication_orders WHERE tenant_id=? AND order_id=?",r->r.getInt(1),a.tenantId(),order).orElseThrow(()->new SafetyRefused("not_found"));
  String auth=SafetySql.one(c,"SELECT authorization_ref FROM medication_order_versions WHERE tenant_id=? AND order_id=? AND version=?",r->r.getString(1),a.tenantId(),order,version).orElseThrow(()->new SafetyRefused("unavailable"));
  int n=0;
  for(Instant t:times)if(insert(c,a,UUID.randomUUID(),order,version,in.patientId(),t,command,now,auth))n++;
  return n;
 }
 /** "Use the hospital's round times" for an order that has none to come, for example after its first days. */
 private Map<String,Object> issueRounds(TrustedAccessContext a,UUID command,UUID order,int ifVersion,String auth,Instant now){
  String hash=MedicationModel.fingerprint(order,ifVersion,"ROUND_TIMES");UUID patient=patientOf(a,order);
  return guarded(a,patient,"medication.dose.issue",command,auth,"medication:dose:issue",c->{
   PatientSafetyState.Locked l=PatientSafetyState.lock(c,a,patient);
   var prior=replay(c,a,command,"medication.dose.issue",hash);if(prior.isPresent())return prior.get();
   OrderHead h=lockOrder(c,a,order);
   if(!"AUTHORIZED".equals(h.status()))throw new SafetyRefused("order_not_active");
   if(h.version()!=ifVersion)throw new SafetyRefused("stale_version");
   if(PatientSafetyState.orderReviewRequired(h.assessedPost(),l.revision()))throw new SafetyRefused("order_review_required");
   int n=generate(c,a,order,MedicationJdbc.load(c,a,h),command,now);
   if(n==0)throw new SafetyRefused("no_round_times");
   return finish(c,a,command,"medication.dose.issue",hash,auth,patient,map("orderId",order.toString(),"orderVersion",(long)h.version(),"dosesScheduled",(long)n));
  });
 }
 /**
  * "Give an as-needed dose now": one dose of a signed as-needed order, due at this moment, for the nurse who then checks and records it like any other. A dose of this
  * order that is still open is given back instead of a second one, so asking twice never makes two.
  */
 public Map<String,Object> issueNow(TrustedAccessContext a,UUID command,UUID order,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:administer");
  String hash=MedicationModel.fingerprint(order,"AS_NEEDED");UUID patient=patientOf(a,order);
  return guarded(a,patient,"medication.dose.as_needed",command,auth,"medication:administer",c->{
   PatientSafetyState.Locked l=PatientSafetyState.lock(c,a,patient);
   var prior=replay(c,a,command,"medication.dose.as_needed",hash);if(prior.isPresent())return prior.get();
   OrderHead h=lockOrder(c,a,order);
   if(!"AUTHORIZED".equals(h.status()))throw new SafetyRefused("order_not_active");
   if(!MedicationJdbc.load(c,a,h).in().asNeeded())throw new SafetyRefused("order_not_as_needed");
   if(!org.medicuria.facility.api.StayReads.now(c,a.tenantId(),a.facilityId(),h.encounterId()).inBed())throw new SafetyRefused("patient_not_in_bed");
   if(PatientSafetyState.orderReviewRequired(h.assessedPost(),l.revision()))throw new SafetyRefused("order_review_required");
   var open=SafetySql.one(c,"SELECT d.dose_id FROM medication_order_doses d WHERE d.tenant_id=? AND d.facility_id=? AND d.order_id=? AND NOT EXISTS (SELECT 1 FROM medication_dose_records r WHERE r.tenant_id=d.tenant_id AND r.facility_id=d.facility_id AND r.dose_id=d.dose_id) ORDER BY d.scheduled_at LIMIT 1",
    r->r.getObject(1,UUID.class),a.tenantId(),a.facilityId(),order);
   UUID dose=open.orElseGet(UUID::randomUUID);
   if(open.isEmpty())insert(c,a,dose,order,h.version(),patient,now.truncatedTo(java.time.temporal.ChronoUnit.MICROS),command,now,auth);
   return finish(c,a,command,"medication.dose.as_needed",hash,auth,patient,map("orderId",order.toString(),"doseId",dose.toString()));
  });
 }
 /** need: NO_TIMES (signed, no times yet), TIMES_ENDED (the last entered time is past and the order goes on) or AS_NEEDED. */
 public record RoundOrder(UUID orderId,long orderVersion,UUID patientId,UUID encounterId,UUID prescriberId,String display,BigDecimal doseValue,String unitCode,String routeCode,String frequencyCode,String need,Instant lastGivenAt){}
 /** For the medicine round, display only: signed ward orders of patients in a bed that have no dose to come, and the as-needed ones. patients null: the whole facility. */
 public List<RoundOrder> withoutTimes(Connection c,TrustedAccessContext a,Set<UUID> patients,Instant now,int limit) throws SQLException {
  gate.authorizationRef();inTransaction(c);
  if(patients!=null&&patients.isEmpty())return List.of();
  record Row(RoundOrder order,boolean asNeeded,Instant last,Instant start,BigDecimal duration,String unit){}
  var rows=SafetySql.query(c,"SELECT o.order_id,o.current_version,o.patient_id,o.encounter_id,o.prescriber_id,v.medication_display,v.dose_value,v.dose_unit_code,v.route_code,v.frequency_code,v.as_needed,"
    +"(SELECT max(d.scheduled_at) FROM medication_order_doses d WHERE d.tenant_id=o.tenant_id AND d.order_id=o.order_id),"
    +"(SELECT max(r.occurred_at) FROM medication_dose_records r JOIN medication_order_doses d ON d.tenant_id=r.tenant_id AND d.facility_id=r.facility_id AND d.dose_id=r.dose_id WHERE d.tenant_id=o.tenant_id AND d.order_id=o.order_id AND r.outcome='ADMINISTERED'),"
    +"(SELECT min(x.recorded_at) FROM medication_order_versions x WHERE x.tenant_id=o.tenant_id AND x.order_id=o.order_id AND x.status='AUTHORIZED'),v.duration_value,v.duration_unit_code"
    +" FROM medication_orders o JOIN medication_order_versions v ON v.tenant_id=o.tenant_id AND v.order_id=o.order_id AND v.version=o.current_version"
    +" WHERE o.tenant_id=? AND o.facility_id=? AND o.status='AUTHORIZED' AND COALESCE(o.category,'INPATIENT')='INPATIENT' AND (? OR o.patient_id=ANY(?)) AND "+org.medicuria.facility.api.StayReads.inBed("o")
    +" AND (v.as_needed OR NOT EXISTS (SELECT 1 FROM medication_order_doses d WHERE d.tenant_id=o.tenant_id AND d.order_id=o.order_id AND d.scheduled_at>=?)) ORDER BY o.updated_at,o.order_id LIMIT ?",
   r->{
    Timestamp last=r.getTimestamp(12),given=r.getTimestamp(13),start=r.getTimestamp(14);boolean prn=r.getBoolean(11);
    var order=new RoundOrder(r.getObject(1,UUID.class),r.getInt(2),r.getObject(3,UUID.class),r.getObject(4,UUID.class),r.getObject(5,UUID.class),r.getString(6),r.getBigDecimal(7),r.getString(8),r.getString(9),r.getString(10),
     prn?"AS_NEEDED":last==null?"NO_TIMES":"TIMES_ENDED",given==null?null:given.toInstant());
    return new Row(order,prn,last==null?null:last.toInstant(),start==null?now:start.toInstant(),r.getBigDecimal(15),r.getString(16));
   },a.tenantId(),a.facilityId(),patients==null,c.createArrayOf("uuid",patients==null?new UUID[0]:patients.toArray()),Timestamp.from(now),limit);
  List<RoundOrder> out=new ArrayList<>();
  for(Row x:rows){
   if(!x.asNeeded()&&x.last()!=null){
    if(DoseTimes.single(x.order().frequencyCode()))continue;   // one dose was ordered and one was made
    var end=DoseTimes.courseEnd(x.start(),x.duration(),x.unit(),HospitalDay.zone(a));
    if(end!=null&&end.isPresent()&&!end.get().isAfter(now))continue;   // the course is over
   }
   out.add(x.order());
  }
  return out;
 }

 private static final String COLS="d.dose_id,d.patient_id,d.order_id,o.current_version,o.status,v.formulary_entry_id,v.formulary_version,v.medication_display,v.dose_value,v.dose_unit_system,v.dose_unit_code,v.route_system,v.route_code,d.scheduled_at,v.high_alert,o.encounter_id,o.assessed_post_revision";
 private static final String FROM=" FROM medication_order_doses d JOIN medication_orders o ON o.tenant_id=d.tenant_id AND o.order_id=d.order_id JOIN medication_order_versions v ON v.tenant_id=o.tenant_id AND v.order_id=o.order_id AND v.version=o.current_version";
 private static DoseView view(ResultSet r) throws SQLException {
  return new DoseView(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getInt(4),r.getString(5),r.getObject(6,UUID.class),r.getLong(7),r.getString(8),r.getBigDecimal(9),r.getString(10),r.getString(11),r.getString(12),r.getString(13),r.getTimestamp(14).toInstant(),r.getBoolean(15)?Set.of(HIGH_ALERT_FLAG):Set.of(),r.getObject(16,UUID.class),r.getObject(17,Long.class));
 }
 private static void inTransaction(Connection c) throws SQLException {if(c.getAutoCommit()||c.isReadOnly())throw new SafetyRefused("unavailable");}

 /** For M09, on the caller's transaction and after the caller locked the safety row: locks the order row, then reads. Empty means not in scope. */
 public Optional<DoseView> lockDose(Connection c,TrustedAccessContext a,UUID doseId) throws SQLException {
  gate.authorizationRef();inTransaction(c);
  var order=SafetySql.one(c,"SELECT order_id FROM medication_order_doses WHERE tenant_id=? AND facility_id=? AND dose_id=?",r->r.getObject(1,UUID.class),a.tenantId(),a.facilityId(),doseId);
  if(order.isEmpty())return Optional.empty();
  lockOrder(c,a,order.get());
  return SafetySql.one(c,"SELECT "+COLS+FROM+" WHERE d.tenant_id=? AND d.facility_id=? AND d.dose_id=?",MedicationDoses::view,a.tenantId(),a.facilityId(),doseId);
 }
 /** For M09, before the safety lock: no lock. It tells which content to read early. The decision compares it with lockDose. */
 public Optional<DoseView> readDose(Connection c,TrustedAccessContext a,UUID doseId) throws SQLException {
  gate.authorizationRef();inTransaction(c);
  return SafetySql.one(c,"SELECT "+COLS+FROM+" WHERE d.tenant_id=? AND d.facility_id=? AND d.dose_id=?",MedicationDoses::view,a.tenantId(),a.facilityId(),doseId);
 }
 /** Staff worklist, display only: AUTHORIZED orders' doses due by dueBy, in the facility (patients null) or for the listed patients. No lock. */
 public List<DoseView> dueInScope(Connection c,TrustedAccessContext a,Set<UUID> patients,Instant dueBy,int limit) throws SQLException {
  gate.authorizationRef();inTransaction(c);
  if(limit<1||limit>1001)throw new SafetyRefused("unavailable");
  // Recorded doses are excluded here, before LIMIT: otherwise a facility's oldest already-recorded doses fill the cap and hide every dose now due.
  String where=" WHERE d.tenant_id=? AND d.facility_id=? AND o.status='AUTHORIZED' AND d.scheduled_at<=?"
   +" AND NOT "+org.medicuria.facility.api.StayReads.ended("o")   // nothing is due after the patient left or died
   +" AND NOT EXISTS (SELECT 1 FROM medication_dose_records r WHERE r.tenant_id=d.tenant_id AND r.facility_id=d.facility_id AND r.dose_id=d.dose_id)";
  if(patients==null)return SafetySql.query(c,"SELECT "+COLS+FROM+where+" ORDER BY d.scheduled_at,d.dose_id LIMIT ?",MedicationDoses::view,a.tenantId(),a.facilityId(),Timestamp.from(dueBy),limit);
  if(patients.isEmpty())return List.of();
  return SafetySql.query(c,"SELECT "+COLS+FROM+where+" AND d.patient_id=ANY(?) ORDER BY d.scheduled_at,d.dose_id LIMIT ?",MedicationDoses::view,a.tenantId(),a.facilityId(),Timestamp.from(dueBy),c.createArrayOf("uuid",patients.toArray()),limit);
 }
 /** Display only: no lock, and it must not feed a decision. */
 public List<DoseView> dueDoses(Connection c,TrustedAccessContext a,UUID patient) throws SQLException {
  gate.authorizationRef();inTransaction(c);
  return SafetySql.query(c,"SELECT "+COLS+FROM+" WHERE d.tenant_id=? AND d.facility_id=? AND d.patient_id=? AND o.status IN ('AUTHORIZED','HELD') ORDER BY d.scheduled_at,d.dose_id LIMIT 500",MedicationDoses::view,a.tenantId(),a.facilityId(),patient);
 }
}
