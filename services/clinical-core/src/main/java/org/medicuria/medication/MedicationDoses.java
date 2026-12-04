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
 * dose_id is minted here, when the times are issued, never at administration. The times are supplied by the caller: working out times from a frequency code is clinical content, and no schedule generator ships.
 */
public final class MedicationDoses extends MedicationSupport {
 public static final String HIGH_ALERT_FLAG="HIGH_ALERT";
 public MedicationDoses(BedOccupancyJdbc.Connections connections,ModuleGate gate){super(connections,gate);}

 /** status is the M08 lifecycle state of the order now, and orderVersion its current version. alertFlags is never null: an empty set is M30's explicit statement that the drug is not flagged. assessedPost is the safety revision the order was last assessed at; null when never assessed. */
 public record DoseView(UUID doseId,UUID patientId,UUID orderId,long orderVersion,String status,UUID formularyEntryId,long formularyVersion,String display,BigDecimal doseValue,String unitSystem,String unitCode,String routeSystem,String routeCode,Instant scheduledAt,Set<String> alertFlags,UUID encounterId,Long assessedPost){}

 public Map<String,Object> issue(TrustedAccessContext a,UUID command,UUID order,int ifVersion,List<Instant> scheduledTimes,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:dose:issue");
  if(scheduledTimes==null||scheduledTimes.isEmpty()||scheduledTimes.size()>100||new HashSet<>(scheduledTimes).size()!=scheduledTimes.size())throw new SafetyRefused("invalid_order");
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
    SafetySql.exec(c,"INSERT INTO medication_order_doses (tenant_id,facility_id,dose_id,order_id,order_version,patient_id,scheduled_at,command_id,issued_by,issued_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?)",a.tenantId(),a.facilityId(),dose,order,h.version(),patient,t,command,a.actorId(),now,auth);
    event(c,a,"medication_order_dose",dose,1,"medication.dose.issued",command,map("doseId",dose.toString(),"orderId",order.toString(),"orderVersion",(long)h.version(),"patientId",patient.toString(),"scheduledAt",t.toString()));
    ids.add(map("doseId",dose.toString(),"scheduledAt",t.toString()));
   }
   return finish(c,a,command,"medication.dose.issue",hash,auth,patient,map("orderId",order.toString(),"orderVersion",(long)h.version(),"doses",ids));
  });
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
