package org.medicuria.operations.billing;

import java.math.BigDecimal;
import java.sql.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Consultation fee charged at reception (owner decision 2026-12-20, operations V1277), the shipped value of the M19 facility setting {@value #SETTING} since
 * 24 December 2026: payment comes before triage, so the fee must exist before triage. With TRIAGE the fee is made only when triage opens the visit.
 *
 * <p>One coming has one fee. The triage cases are read at both charge points ({@link #cases}): a case opened from an arrival has the arrival's id, so
 * its fee is the same item; a case opened apart (the emergency desk, a patient who walked straight into triage) is charged unless the arrival of the same
 * coming already is, and an arrival is not charged when such a case already is. So a change of the setting leaves nobody without a fee and nobody with two.
 * The class also keeps the emergency mark of each arrival for the cashier's unpaid list ({@link #marks}, V1279), which charges nothing.
 *
 * <p>Source: M03 {@code consultation.arrival.identified} in the clinical outbox (the moment reception confirms identity), joined to the arrival
 * for the payment choice reception made. It is read with the capture worker's read-only login, keyset and overlap, under its own cursor
 * {@value #CURSOR}. Each identified arrival becomes one billable item of kind {@link ConsultationFeeService#KIND} keyed on the arrival id
 * (idempotent per arrival), so the existing pricing, cashier list, collection and queue clearance work unchanged with the arrival id as visit ref.
 *
 * <p>The payment choice is kept, append-only, in {@code m19_arrival_payment_intents} in the same transaction as the item and its audit row:
 * SEND_TO_CASHIER (the patient pays at the cashier), INSURANCE_CHECKED (noted on the fee so the cashier sees insurance was checked; the fee
 * still exists for the payer allocation), EMERGENCY_PAY_LATER (a deferred-payment decision with its reason and author; the debt stays,
 * the queue is not held, and an outbox event tells the cashier side).
 */
@Component
public class ReceptionArrivalCharges {
 private static final Logger LOG=LoggerFactory.getLogger(ReceptionArrivalCharges.class);
 /** Governed M19 facility setting: RECEPTION (shipped) or TRIAGE. */
 public static final String SETTING="consultation_fee_charge_point";
 /** Cursor key of this source in m19_capture_cursors; separate from the triage source although both store items of the same kind. */
 static final String CURSOR="RECEPTION_ARRIVAL";
 static final Set<String> INTENTS=Set.of("SEND_TO_CASHIER","INSURANCE_CHECKED","EMERGENCY_PAY_LATER");
 private static final int PAGE=500;
 /**
  * The triage case of the same coming that was opened apart from the arrival, if any: near the arrival in time (parameters: hours before, hours after) and
  * not itself opened from an arrival.
  */
 private static final String CASE_OF="(SELECT t.case_id FROM medicuria_triage_secure_outbox_quarantine t WHERE t.tenant_id=a.tenant_id AND t.facility_id=a.facility_id AND t.patient_id=a.patient_id "+
  "AND t.event_type='ARRIVAL' AND t.case_id<>a.arrival_id AND t.created_at>a.recorded_at-make_interval(hours=>?) AND t.created_at<a.recorded_at+make_interval(hours=>?) "+
  "AND NOT EXISTS(SELECT 1 FROM consultation_arrivals o WHERE o.tenant_id=t.tenant_id AND o.facility_id=t.facility_id AND o.arrival_id=t.case_id) ORDER BY t.created_at DESC,t.case_id LIMIT 1)";
 /** The arrival of the same coming that no triage case was opened from, if any. Same two parameters. */
 private static final String ARRIVAL_OF="(SELECT a.arrival_id FROM consultation_arrivals a WHERE a.tenant_id=e.tenant_id AND a.facility_id=e.facility_id AND a.patient_id=e.patient_id "+
  "AND a.state='REGISTERED' AND a.arrival_id<>e.case_id AND a.recorded_at>e.created_at-make_interval(hours=>?) AND a.recorded_at<e.created_at+make_interval(hours=>?) "+
  "AND NOT EXISTS(SELECT 1 FROM medicuria_triage_secure_outbox_quarantine t WHERE t.tenant_id=a.tenant_id AND t.facility_id=a.facility_id AND t.event_type='ARRIVAL' AND t.case_id=a.arrival_id) "+
  "ORDER BY a.recorded_at DESC,a.arrival_id LIMIT 1)";
 /** The triage cases at their first event, in the columns of {@link #SQL}. A case has no payment choice of its own. */
 static final String CASES_SQL="SELECT e.case_id AS ref,e.patient_id,e.created_at AS at,NULL::text,NULL::text,NULL::uuid,NULL::text,"+ARRIVAL_OF+" AS other "+
  "FROM medicuria_triage_secure_outbox_quarantine e WHERE e.tenant_id=? AND e.facility_id=? AND e.event_type='ARRIVAL' AND (e.created_at,e.case_id)>(?,?::uuid) ORDER BY e.created_at,e.case_id LIMIT "+PAGE;
 /** Parameters: hours twice, tenant, facility, after-time, after-ref. Only identified arrivals still REGISTERED (a cancelled arrival is not charged). */
 static final String SQL="SELECT e.aggregate_id AS ref,a.patient_id,e.created_at AS at,a.payment_intent,a.pay_later_reason,a.updated_by,a.visit_type,"+CASE_OF+" AS other "+
  "FROM clinical_outbox e JOIN consultation_arrivals a ON a.tenant_id=e.tenant_id AND a.facility_id=e.facility_id AND a.arrival_id=e.aggregate_id "+
  "WHERE e.tenant_id=? AND e.facility_id=? AND e.aggregate_type='consultation_arrival' AND e.event_type='consultation.arrival.identified' "+
  "AND a.state='REGISTERED' AND a.patient_id IS NOT NULL AND (e.created_at,e.aggregate_id)>(?,?::uuid) ORDER BY e.created_at,e.aggregate_id LIMIT "+PAGE;

 /** One identified arrival as read from the clinical side. */
 record Arrival(UUID arrivalRef,UUID patientRef,Instant identifiedAt,String intent,String payLaterReason,UUID decidedBy,String visitType,/** The other reference of the same coming: its triage case, or for a case its arrival. */UUID other){
  Arrival(UUID arrivalRef,UUID patientRef,Instant identifiedAt,String intent,String payLaterReason,UUID decidedBy){this(arrivalRef,patientRef,identifiedAt,intent,payLaterReason,decidedBy,null,null);}
  /** An emergency by its visit type or by the payment choice, as the clinical rule reads it (V1249). */
  boolean emergency(){return "EMERGENCY".equals(visitType)||"EMERGENCY_PAY_LATER".equals(intent);}
 }

 private final BillingCore core;
 private final ChargeCaptureService capture;
 public ReceptionArrivalCharges(BillingCore core,ChargeCaptureService capture){this.core=core;this.capture=capture;}

 /** The charge point in force for this facility (stored value or the shipped RECEPTION). */
 String chargePoint(UUID cell,UUID facility){
  return core.scoped(ChargeCaptureService.principal(cell,facility),
   ()->String.valueOf(org.medicuria.operations.FacilitySettings.valueOrDefault(core.jdbc,cell,facility,"M19",SETTING)));
 }
 static boolean atReception(String chargePoint){return "RECEPTION".equals(chargePoint);}

 /** Cursor key of the arrival marks (V1279), kept apart from the fee cursor: the marks are read at both charge points. */
 static final String MARKS="ARRIVAL_MARK";
 /** Opens the read-only, facility-scoped clinical connection (the capture worker's). */
 interface Opener{Connection open()throws SQLException;}
 /** Charges the arrivals identified after the cursor (charge point RECEPTION only); returns how many were new. */
 int read(ChargeCaptureWorker.Settings s,Opener source)throws SQLException{return scan(s,source,SQL,CURSOR,a->store(s.cell(),s.facility(),a));}
 /**
  * Charges the triage cases opened after the cursor, at both charge points, unless the same coming is already charged on its arrival. Read after
  * {@link #read}, so an arrival and its case that are both new share the arrival's fee. Returns how many were new.
  */
 int cases(ChargeCaptureWorker.Settings s,Opener source)throws SQLException{return scan(s,source,CASES_SQL,ConsultationFeeService.KIND,a->storeCase(s.cell(),s.facility(),a));}
 boolean storeCase(UUID cell,UUID facility,Arrival a){
  return core.scoped(ChargeCaptureService.principal(cell,facility),()->!charged(cell,facility,a.other(),a.patientRef())&&capture.record(cell,facility,fee(a)));
 }
 private static ChargeCaptureService.Item fee(Arrival a){
  return new ChargeCaptureService.Item(ConsultationFeeService.KIND,a.arrivalRef(),ConsultationFeePoints.GENERAL,"Consultation fee",a.patientRef(),null,BigDecimal.ONE,a.identifiedAt());
 }
 /** Whether this visit of the patient has a consultation fee that stands (paid, owed or still without a price). Call inside a scoped transaction. */
 private boolean charged(UUID cell,UUID facility,UUID visit,UUID patient){
  return visit!=null&&!core.jdbc.queryForList("SELECT 1 FROM medicuria_operations.m19_billable_items b LEFT JOIN medicuria_operations.m19_charges c ON c.cell_id=b.cell_id AND c.facility_id=b.facility_id AND c.charge_id=b.charge_id "+
   "WHERE b.cell_id=? AND b.facility_id=? AND b.source_kind=? AND b.source_ref=? AND b.patient_ref=? AND b.service_cancelled_at IS NULL AND (b.status='UNPRICED' OR c.status<>'REVERSED')",
   Integer.class,cell,facility,ConsultationFeeService.KIND,visit,patient).isEmpty();
 }
 /** Marks the arrivals identified after the cursor (emergency or not, insurance card checked or not), whatever the charge point; returns how many were new. */
 int marks(ChargeCaptureWorker.Settings s,Opener source)throws SQLException{return scan(s,source,SQL,MARKS,a->mark(s.cell(),s.facility(),a));}
 /**
  * Stores the mark of one arrival, once. It charges nothing and changes no debt. "Insurance card checked" also lets the patient into the queue
  * ({@link PaymentClearance#visit}), so that mark writes its audit row, with who checked the card, in the same transaction.
  */
 boolean mark(UUID cell,UUID facility,Arrival a){
  OperationWorkflow.Actor actor=ChargeCaptureService.principal(cell,facility);boolean insured="INSURANCE_CHECKED".equals(a.intent());
  return core.scoped(actor,()->{
   boolean stored=core.jdbc.update("INSERT INTO medicuria_operations.m19_patient_arrivals(cell_id,facility_id,arrival_ref,patient_ref,emergency,insurance_checked,identified_at) "+
    "VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",cell,facility,a.arrivalRef(),a.patientRef(),a.emergency(),insured,Timestamp.from(a.identifiedAt()))==1;
   if(stored&&insured){
    Map<String,Object> detail=new LinkedHashMap<>();detail.put("arrivalRef",a.arrivalRef().toString());
    if(a.decidedBy()!=null)detail.put("decidedBy",a.decidedBy().toString());
    core.event(new Cmd(actor,UUID.nameUUIDFromBytes(("m19-arrival-insurance|"+a.arrivalRef()).getBytes(java.nio.charset.StandardCharsets.UTF_8))),
     "ARRIVAL_PAYMENT",a.arrivalRef(),"INSURANCE_CHECK_NOTED",null,"INSURANCE_CHECKED",null,detail);
   }
   return stored;
  });
 }
 /** Reads arrivals identified after the cursor (less the governed overlap) through {@code source} and hands each to {@code keep}; returns how many were new. */
 private int scan(ChargeCaptureWorker.Settings s,Opener source,String sql,String cursor,java.util.function.Predicate<Arrival> keep)throws SQLException{
  var actor=ChargeCaptureService.principal(s.cell(),s.facility());
  List<Timestamp> mark=core.scoped(actor,()->core.jdbc.queryForList("SELECT captured_until FROM medicuria_operations.m19_capture_cursors WHERE cell_id=? AND facility_id=? AND source_kind=?",Timestamp.class,s.cell(),s.facility(),cursor));
  long overlap=core.scoped(actor,()->org.medicuria.operations.FacilitySettings.number(core.jdbc,s.cell(),s.facility(),"M19",ChargeCaptureWorker.OVERLAP_SETTING));
  // How far apart the two references of one coming may lie: the window of the cashier's fee list, as the insurance check reads it.
  int hours=(int)(long)core.scoped(actor,()->org.medicuria.operations.FacilitySettings.number(core.jdbc,s.cell(),s.facility(),"M19",ConsultationFeeService.WINDOW_SETTING));
  Instant after=mark.isEmpty()?s.from():mark.getFirst().toInstant().minus(Duration.ofMinutes(overlap));
  if(after.isBefore(s.from()))after=s.from();
  UUID afterRef=new UUID(0,0);Instant high=null;boolean held=false;int stored=0;
  try(Connection c=source.open();PreparedStatement p=c.prepareStatement(sql)){
   while(true){
    p.setQueryTimeout(30);p.setInt(1,hours);p.setInt(2,hours);p.setObject(3,s.tenant());p.setObject(4,s.facility());p.setTimestamp(5,Timestamp.from(after));p.setObject(6,afterRef);
    List<Arrival> page=new ArrayList<>();
    try(ResultSet r=p.executeQuery()){
     while(r.next())page.add(new Arrival(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getTimestamp(3).toInstant(),r.getString(4),r.getString(5),r.getObject(6,UUID.class),r.getString(7),r.getObject(8,UUID.class)));
    }
    for(Arrival a:page){
     try{if(keep.test(a))stored++;if(!held)high=a.identifiedAt();}
     // The mark stays before an arrival that could not be stored, so the next run tries it again; the ones after it are still done now.
     catch(RuntimeException e){held=true;LOG.error("m19 reception arrival not stored: {}",e.getClass().getSimpleName());}
    }
    if(page.isEmpty())break;
    after=page.getLast().identifiedAt();afterRef=page.getLast().arrivalRef();
    if(page.size()<PAGE)break;
   }
  }
  if(high!=null){
   Timestamp done=Timestamp.from(high);
   core.scoped(actor,()->core.jdbc.update("INSERT INTO medicuria_operations.m19_capture_cursors AS k(cell_id,facility_id,source_kind,captured_until) VALUES(?,?,?,?) ON CONFLICT(cell_id,facility_id,source_kind) DO UPDATE SET captured_until=GREATEST(k.captured_until,EXCLUDED.captured_until)",
    s.cell(),s.facility(),cursor,done));
  }
  if(stored>0)LOG.info("m19 capture {} stored={}",cursor,stored);
  // The worker counts it as a failed run, so a fee that keeps failing is told to a person (CaptureFaults), not only written in the log.
  if(held)throw new IllegalStateException("arrival_not_stored");
  return stored;
 }

 /**
  * Stores one arrival: the consultation fee item (idempotent on the arrival id) and reception's payment choice with its audit row, in one
  * transaction. When a triage case of the same coming already carries the fee, only the choice is kept. A replay (the overlap re-reads) inserts nothing and writes no audit. Returns true when the item was new.
  * An arrival identified before V521 has no payment choice: it is charged like SEND_TO_CASHIER and no choice row is written.
  */
 boolean store(UUID cell,UUID facility,Arrival a){
  OperationWorkflow.Actor actor=ChargeCaptureService.principal(cell,facility);
  if(a.intent()!=null&&!INTENTS.contains(a.intent()))throw new IllegalStateException("unknown_payment_intent");
  return core.scoped(actor,()->{
   boolean item=!charged(cell,facility,a.other(),a.patientRef())&&capture.record(cell,facility,fee(a));
   if(a.intent()==null)return item;
   boolean payLater="EMERGENCY_PAY_LATER".equals(a.intent());
   int n=core.jdbc.update("INSERT INTO medicuria_operations.m19_arrival_payment_intents(cell_id,facility_id,arrival_ref,patient_ref,payment_intent,pay_later_reason,decided_by,identified_at,charge_point) "+
    "VALUES(?,?,?,?,?,?,?,?,'RECEPTION') ON CONFLICT DO NOTHING",cell,facility,a.arrivalRef(),a.patientRef(),a.intent(),payLater?cut(a.payLaterReason(),300):null,a.decidedBy(),Timestamp.from(a.identifiedAt()));
   if(n==1){
    // Audit always; an outbox event only for a deferred payment, which the cashier side must follow up. The reason text stays out of the event.
    Map<String,Object> detail=new LinkedHashMap<>();
    detail.put("arrivalRef",a.arrivalRef().toString());detail.put("paymentIntent",a.intent());
    if(a.decidedBy()!=null)detail.put("decidedBy",a.decidedBy().toString());
    core.event(new Cmd(actor,UUID.nameUUIDFromBytes(("m19-arrival-intent|"+a.arrivalRef()).getBytes(java.nio.charset.StandardCharsets.UTF_8))),
     "ARRIVAL_PAYMENT",a.arrivalRef(),a.intent(),null,a.intent(),payLater?"m19.consultation_fee.deferred":null,detail);
   }
   return item;
  });
 }

 /** The payment choice reception recorded for one arrival, if any. Call inside a scoped transaction. */
 Optional<Map<String,Object>> intent(OperationWorkflow.Actor a,UUID arrivalRef,UUID patientRef){
  return core.jdbc.queryForList("SELECT payment_intent,pay_later_reason,decided_by,identified_at FROM medicuria_operations.m19_arrival_payment_intents WHERE cell_id=? AND facility_id=? AND arrival_ref=? AND patient_ref=?",
   a.cell(),a.facility(),arrivalRef,patientRef).stream().findFirst();
 }
 private static String cut(String s,int max){return s==null?null:s.length()>max?s.substring(0,max):s;}
}
