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
 * Consultation fee charged at reception (owner decision 2026-12-20, operations V1277). Used only when the M19 facility setting
 * {@value #SETTING} is RECEPTION; with the shipped TRIAGE the {@link ChargeCaptureWorker} keeps charging at the triage ARRIVAL event and this
 * class only keeps the emergency mark of each arrival for the cashier's unpaid list ({@link #marks}, V1279), which charges nothing. Exactly one of the two sources is read per run, so one visit is never charged both at reception and at triage.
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
 /** Governed M19 facility setting: TRIAGE (shipped) or RECEPTION. */
 public static final String SETTING="consultation_fee_charge_point";
 /** Cursor key of this source in m19_capture_cursors; separate from the triage source although both store items of the same kind. */
 static final String CURSOR="RECEPTION_ARRIVAL";
 static final Set<String> INTENTS=Set.of("SEND_TO_CASHIER","INSURANCE_CHECKED","EMERGENCY_PAY_LATER");
 private static final int PAGE=500;
 /** Parameters: tenant, facility, after-time, after-ref. Only identified arrivals still REGISTERED (a cancelled arrival is not charged). */
 static final String SQL="SELECT e.aggregate_id AS ref,a.patient_id,e.created_at AS at,a.payment_intent,a.pay_later_reason,a.updated_by,a.visit_type "+
  "FROM clinical_outbox e JOIN consultation_arrivals a ON a.tenant_id=e.tenant_id AND a.facility_id=e.facility_id AND a.arrival_id=e.aggregate_id "+
  "WHERE e.tenant_id=? AND e.facility_id=? AND e.aggregate_type='consultation_arrival' AND e.event_type='consultation.arrival.identified' "+
  "AND a.state='REGISTERED' AND a.patient_id IS NOT NULL AND (e.created_at,e.aggregate_id)>(?,?::uuid) ORDER BY e.created_at,e.aggregate_id LIMIT "+PAGE;

 /** One identified arrival as read from the clinical side. */
 record Arrival(UUID arrivalRef,UUID patientRef,Instant identifiedAt,String intent,String payLaterReason,UUID decidedBy,String visitType){
  Arrival(UUID arrivalRef,UUID patientRef,Instant identifiedAt,String intent,String payLaterReason,UUID decidedBy){this(arrivalRef,patientRef,identifiedAt,intent,payLaterReason,decidedBy,null);}
  /** An emergency by its visit type or by the payment choice, as the clinical rule reads it (V1249). */
  boolean emergency(){return "EMERGENCY".equals(visitType)||"EMERGENCY_PAY_LATER".equals(intent);}
 }

 private final BillingCore core;
 private final ChargeCaptureService capture;
 public ReceptionArrivalCharges(BillingCore core,ChargeCaptureService capture){this.core=core;this.capture=capture;}

 /** The charge point in force for this facility (stored value or the shipped TRIAGE). */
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
 int read(ChargeCaptureWorker.Settings s,Opener source)throws SQLException{return scan(s,source,CURSOR,a->store(s.cell(),s.facility(),a));}
 /** Marks the arrivals identified after the cursor (emergency or not, insurance card checked or not), whatever the charge point; returns how many were new. */
 int marks(ChargeCaptureWorker.Settings s,Opener source)throws SQLException{return scan(s,source,MARKS,a->mark(s.cell(),s.facility(),a));}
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
 private int scan(ChargeCaptureWorker.Settings s,Opener source,String cursor,java.util.function.Predicate<Arrival> keep)throws SQLException{
  var actor=ChargeCaptureService.principal(s.cell(),s.facility());
  List<Timestamp> mark=core.scoped(actor,()->core.jdbc.queryForList("SELECT captured_until FROM medicuria_operations.m19_capture_cursors WHERE cell_id=? AND facility_id=? AND source_kind=?",Timestamp.class,s.cell(),s.facility(),cursor));
  long overlap=core.scoped(actor,()->org.medicuria.operations.FacilitySettings.number(core.jdbc,s.cell(),s.facility(),"M19",ChargeCaptureWorker.OVERLAP_SETTING));
  Instant after=mark.isEmpty()?s.from():mark.getFirst().toInstant().minus(Duration.ofMinutes(overlap));
  if(after.isBefore(s.from()))after=s.from();
  UUID afterRef=new UUID(0,0);Instant high=null;int stored=0;
  try(Connection c=source.open();PreparedStatement p=c.prepareStatement(SQL)){
   while(true){
    p.setQueryTimeout(30);p.setObject(1,s.tenant());p.setObject(2,s.facility());p.setTimestamp(3,Timestamp.from(after));p.setObject(4,afterRef);
    List<Arrival> page=new ArrayList<>();
    try(ResultSet r=p.executeQuery()){
     while(r.next())page.add(new Arrival(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getTimestamp(3).toInstant(),r.getString(4),r.getString(5),r.getObject(6,UUID.class),r.getString(7)));
    }
    for(Arrival a:page){
     try{if(keep.test(a))stored++;}
     catch(RuntimeException e){LOG.error("m19 reception arrival not stored: {}",e.getClass().getSimpleName());}
    }
    if(page.isEmpty())break;
    after=page.getLast().identifiedAt();afterRef=page.getLast().arrivalRef();high=after;
    if(page.size()<PAGE)break;
   }
  }
  if(high!=null){
   Timestamp done=Timestamp.from(high);
   core.scoped(actor,()->core.jdbc.update("INSERT INTO medicuria_operations.m19_capture_cursors AS k(cell_id,facility_id,source_kind,captured_until) VALUES(?,?,?,?) ON CONFLICT(cell_id,facility_id,source_kind) DO UPDATE SET captured_until=GREATEST(k.captured_until,EXCLUDED.captured_until)",
    s.cell(),s.facility(),cursor,done));
  }
  if(stored>0)LOG.info("m19 capture {} stored={}",cursor,stored);
  return stored;
 }

 /**
  * Stores one arrival: the consultation fee item (idempotent on the arrival id) and reception's payment choice with its audit row, in one
  * transaction. A replay (the overlap re-reads) inserts nothing and writes no audit. Returns true when the item was new.
  * An arrival identified before V521 has no payment choice: it is charged like SEND_TO_CASHIER and no choice row is written.
  */
 boolean store(UUID cell,UUID facility,Arrival a){
  OperationWorkflow.Actor actor=ChargeCaptureService.principal(cell,facility);
  if(a.intent()!=null&&!INTENTS.contains(a.intent()))throw new IllegalStateException("unknown_payment_intent");
  return core.scoped(actor,()->{
   boolean item=capture.record(cell,facility,new ChargeCaptureService.Item(ConsultationFeeService.KIND,a.arrivalRef(),ConsultationFeePoints.GENERAL,"Consultation fee",a.patientRef(),null,BigDecimal.ONE,a.identifiedAt()));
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
