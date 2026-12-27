package org.medicuria.operations.billing;

import java.sql.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

/**
 * Reads billable services from the clinical and pharmacy databases with a read-only login (db/source-authority), by keyset with an overlap,
 * paced by the governed interval and backing off while nothing is new,
 * stores each once and prices what the hospital's tariff covers. Off unless MEDICURIA_M19_CAPTURE_* is configured and M19 is authorized.
 * Nothing before MEDICURIA_M19_CAPTURE_FROM is billed. Logs counts and codes only.
 */
@Component
public class ChargeCaptureWorker implements SmartLifecycle {
 private static final Logger LOG=LoggerFactory.getLogger(ChargeCaptureWorker.class);
 private static final String PREFIX="MEDICURIA_M19_CAPTURE_";
 /** Governed M19 setting: minutes of already-read activity each run reads again (default 15, never less). */
 static final String OVERLAP_SETTING="charge_capture_overlap_minutes";
 /** Governed M19 settings: seconds between runs while there is new activity (default 10, as fixed in code before) and the longest idle back-off (default 20). */
 static final String INTERVAL_SETTING="charge_capture_interval_seconds",IDLE_MAX_SETTING="charge_capture_idle_max_seconds";
 private static final int PAGE=500;
 /** {@code cursor} names the high-water mark; it is the kind itself unless one kind is read from two places. */
 record Source(String kind,String cursor,boolean pharmacy,String sql){
  Source(String kind,boolean pharmacy,String sql){this(kind,kind,pharmacy,sql);}
 }
 /** Each query returns ref, code, label, patient, encounter, quantity, at. Parameters: two scope ids, then after-time and after-ref. */
 static final List<Source> SOURCES=List.of(
  new Source("REGISTRATION",false,"SELECT x.ref,'REGISTRATION','Registration',x.ref,NULL::uuid,1::numeric,x.at FROM (SELECT tenant_id,facility_id,aggregate_id AS ref,created_at AS at FROM clinical_outbox WHERE aggregate_type='patient' AND event_type='patient.registered.provisional') x WHERE x.tenant_id=? AND x.facility_id=?"),
  new Source("LAB_TEST",false,"SELECT x.ref,x.code,x.code,x.patient,x.encounter,1::numeric,x.at FROM (SELECT i.tenant_id,i.facility_id,i.item_id AS ref,i.test_code AS code,o.patient_id AS patient,o.encounter_id AS encounter,o.requested_at AS at "+
   "FROM lab_order_items i JOIN lab_orders o ON o.tenant_id=i.tenant_id AND o.facility_id=i.facility_id AND o.order_id=i.order_id WHERE o.status<>'CANCELLED') x WHERE x.tenant_id=? AND x.facility_id=?"),
  new Source("IMAGING",false,"SELECT x.ref,x.code,x.label,x.patient,x.encounter,1::numeric,x.at FROM (SELECT r.tenant_id,r.facility_id,r.request_id AS ref,r.procedure_code AS code,r.procedure_display AS label,r.patient_id AS patient,r.encounter_id AS encounter,e.created_at AS at "+
   "FROM clinical_outbox e JOIN imaging_requests r ON r.tenant_id=e.tenant_id AND r.facility_id=e.facility_id AND r.request_id=e.aggregate_id WHERE e.aggregate_type='imaging' AND e.event_type='imaging.requested' AND r.cancelled_at IS NULL) x WHERE x.tenant_id=? AND x.facility_id=?"),
  new Source("CONSULTATION",false,"SELECT x.ref,x.code,x.label,x.patient,x.encounter,1::numeric,x.at FROM (SELECT q.tenant_id,q.facility_id,q.entry_id AS ref,p.code,p.name_en AS label,q.patient_id AS patient,q.encounter_id AS encounter,q.started_at AS at "+
   "FROM consultation_queue_entries q JOIN consultation_points p ON p.tenant_id=q.tenant_id AND p.facility_id=q.facility_id AND p.point_id=q.point_id WHERE q.started_at IS NOT NULL AND q.state<>'REMOVED') x WHERE x.tenant_id=? AND x.facility_id=?"),
  // One item per bed assignment. No per-night rule is applied: the hospital has not configured one.
  new Source("BED",false,"SELECT x.ref,x.code,x.label,x.patient,x.encounter,1::numeric,x.at FROM (SELECT a.tenant_id,a.facility_id,a.assignment_id AS ref,w.ward_code AS code,w.ward_name AS label,a.patient_id AS patient,a.encounter_id AS encounter,a.assigned_at AS at "+
   "FROM bed_assignments a JOIN ward_beds b ON b.tenant_id=a.tenant_id AND b.facility_id=a.facility_id AND b.bed_id=a.bed_id JOIN ward_units w ON w.tenant_id=b.tenant_id AND w.facility_id=b.facility_id AND w.ward_id=b.ward_id) x WHERE x.tenant_id=? AND x.facility_id=?"),
  // The consultation fee is not here: it has two references that must not both be charged (ReceptionArrivalCharges).
  // A birth, for the mother: the way of birth is the code, so the hospital can price a normal, an assisted and a caesarean birth.
  // Twins are one delivery (the first baby). Read by the time it was written up, so a birth entered hours later is not missed.
  new Source("BIRTH",false,"SELECT x.ref,x.code,x.label,x.patient,NULL::uuid,1::numeric,x.at FROM (SELECT tenant_id,facility_id,birth_id AS ref,mode AS code,'Birth '||lower(mode) AS label,mother_patient_id AS patient,COALESCE(written_at,born_at) AS at "+
   "FROM maternity_births WHERE baby_number=1) x WHERE x.tenant_id=? AND x.facility_id=?"),
  // An antenatal visit, for the woman (V1332).
  new Source("ANTENATAL",false,"SELECT x.ref,'VISIT','Antenatal visit',x.patient,NULL::uuid,1::numeric,x.at FROM (SELECT v.tenant_id,v.facility_id,v.visit_id AS ref,p.patient_id AS patient,v.visited_at AS at "+
   "FROM maternity_antenatal_visits v JOIN maternity_pregnancies p ON p.tenant_id=v.tenant_id AND p.facility_id=v.facility_id AND p.pregnancy_id=v.pregnancy_id) x WHERE x.tenant_id=? AND x.facility_id=?"),
  // The same visit and birth, charged before they take place where the hospital asks for the payment first (clinical V1396). The visit or birth recorded for
  // it has the same reference, so it is stored once.
  new Source("ANTENATAL","ANTENATAL_PLANNED",false,"SELECT x.ref,'VISIT','Antenatal visit',x.patient,NULL::uuid,1::numeric,x.at FROM (SELECT tenant_id,facility_id,plan_id AS ref,patient_id AS patient,planned_at AS at "+
   "FROM maternity_planned_care WHERE kind='ANTENATAL' AND state<>'CANCELLED') x WHERE x.tenant_id=? AND x.facility_id=?"),
  new Source("BIRTH","BIRTH_PLANNED",false,"SELECT x.ref,x.code,x.label,x.patient,NULL::uuid,1::numeric,x.at FROM (SELECT tenant_id,facility_id,plan_id AS ref,birth_mode AS code,'Birth '||lower(birth_mode) AS label,patient_id AS patient,planned_at AS at "+
   "FROM maternity_planned_care WHERE kind='BIRTH' AND state<>'CANCELLED') x WHERE x.tenant_id=? AND x.facility_id=?"),
  // A deceased patient sent to the mortuary: once per patient, so the reference is the patient (the mortuary's own intake uses the same one).
  new Source("MORTUARY","MORTUARY_WARD",false,"SELECT x.ref,'ADMISSION','Mortuary admission',x.ref,NULL::uuid,1::numeric,x.at FROM (SELECT tenant_id,facility_id,patient_id AS ref,min(confirmed_at) AS at "+
   "FROM death_confirmations WHERE sent_to_mortuary GROUP BY tenant_id,facility_id,patient_id) x WHERE x.tenant_id=? AND x.facility_id=?"),
  new Source("DISPENSE",true,"SELECT x.ref,x.code,x.code,x.patient,NULL::uuid,x.quantity,x.at,x.line FROM (SELECT h.cell_id,h.facility_id,d.order_ref AS line,h.dispense_id AS ref,d.product_code AS code,d.patient_ref AS patient,h.quantity,h.occurred_at AS at "+
   "FROM medicuria_pharmacy.handovers h JOIN medicuria_pharmacy.dispenses d ON d.cell_id=h.cell_id AND d.facility_id=h.facility_id AND d.dispense_id=h.dispense_id) x WHERE x.cell_id=? AND x.facility_id=?"));

 /**
  * M19 setting: when a medicine is on the bill. 2 (shipped) = when its prescription reaches the pharmacy, so the patient pays first
  * ({@link PrescriptionCharges}); 1 = when the pharmacy has prepared it; 0 = at the handover.
  */
 static final String AT_PREPARATION="medicine_charged_when_prepared";
 /** The same dispense as at the handover (same kind, same reference), read as soon as the pharmacy has prepared it. A dispense is billed once. */
 static final Source PREPARED=new Source("DISPENSE","DISPENSE_READY",true,"SELECT x.ref,x.code,x.code,x.patient,NULL::uuid,x.quantity,x.at,x.line FROM (SELECT cell_id,facility_id,order_ref AS line,dispense_id AS ref,product_code AS code,patient_ref AS patient,quantity,prepared_at AS at "+
  "FROM medicuria_pharmacy.dispenses WHERE prepared_at IS NOT NULL AND status NOT IN('DENIED','RESERVATION_RELEASED','RECONCILED')) x WHERE x.cell_id=? AND x.facility_id=?");
 /**
  * Prescription lines in the order they changed: received, changed by the prescriber, prepared, handed over, returned, given in error or not supplied.
  * Read before the supplies, so a line is charged once. Parameters: two scope ids for each part, then after-time and after-ref.
  */
 static final String LINES_CURSOR="PRESCRIPTION_LINES";
 private static final String P="medicuria_pharmacy.";
 static final String LINES_CHANGED="SELECT x.ref,x.at FROM ("+
  "SELECT cell_id,facility_id,order_ref AS ref,updated_at AS at FROM "+P+"order_feed UNION ALL "+
  "SELECT cell_id,facility_id,order_ref,status_changed_at FROM "+P+"dispenses UNION ALL "+
  "SELECT cell_id,facility_id,order_ref,given_in_error_at FROM "+P+"dispenses WHERE given_in_error_at IS NOT NULL UNION ALL "+
  // Medicine brought back for its money, once a second person approved the return (pharmacy V573).
  "SELECT r.cell_id,r.facility_id,d.order_ref,r.decided_at FROM "+P+"movement_requests r JOIN "+P+"dispenses d ON d.cell_id=r.cell_id AND d.facility_id=r.facility_id AND d.dispense_id=r.dispense_id WHERE r.refund_asked AND r.status='APPROVED' UNION ALL "+
  "SELECT cell_id,facility_id,order_ref,recorded_at FROM "+P+"not_supplied_records) x WHERE x.cell_id=? AND x.facility_id=? AND (x.at,x.ref)>(?,?::uuid) ORDER BY x.at,x.ref LIMIT "+PAGE;
 /** The facts of some lines. A "not supplied" ends the line while the prescription is unchanged and nothing was prepared after it. */
 static final String LINE_FACTS="SELECT o.order_ref,o.patient_ref,o.product_code,o.quantity,o.status,o.source_status,COALESCE(o.received_at,o.updated_at),"+
  "(o.status<>'ACTIVE' OR o.supplied_at IS NOT NULL OR EXISTS(SELECT 1 FROM "+P+"not_supplied_records n WHERE n.cell_id=o.cell_id AND n.facility_id=o.facility_id AND n.order_ref=o.order_ref AND n.order_version=o.order_version "+
  "AND NOT EXISTS(SELECT 1 FROM "+P+"dispenses y WHERE y.cell_id=o.cell_id AND y.facility_id=o.facility_id AND y.order_ref=o.order_ref AND y.reserved_at>n.recorded_at))) AS ended,"+
  "d.dispense_id,d.product_code,d.quantity,(d.status NOT IN('DENIED','RESERVATION_RELEASED') AND d.given_in_error_at IS NULL AND (d.status<>'RECONCILED' OR h.dispense_id IS NOT NULL)) AS live,"+
  "(SELECT COALESCE(sum(r.quantity),0) FROM "+P+"movement_requests r WHERE r.cell_id=d.cell_id AND r.facility_id=d.facility_id AND r.dispense_id=d.dispense_id AND r.refund_asked AND r.status='APPROVED') AS brought_back "+
  "FROM "+P+"order_feed o LEFT JOIN "+P+"dispenses d ON d.cell_id=o.cell_id AND d.facility_id=o.facility_id AND d.order_ref=o.order_ref "+
  "LEFT JOIN "+P+"handovers h ON h.cell_id=d.cell_id AND h.facility_id=d.facility_id AND h.dispense_id=d.dispense_id "+
  "WHERE o.cell_id=? AND o.facility_id=? AND o.order_ref=ANY(?) ORDER BY o.order_ref,d.reserved_at,d.dispense_id";
 /** What a department cancelled after it was captured (V1330): reference and time. The kind is that of the captured service. */
 static final List<Source> CANCELLATIONS=List.of(
  new Source("LAB_TEST","LAB_CANCELLED",false,"SELECT x.ref,x.at FROM (SELECT i.tenant_id,i.facility_id,i.item_id AS ref,o.cancelled_at AS at FROM lab_order_items i JOIN lab_orders o ON o.tenant_id=i.tenant_id AND o.facility_id=i.facility_id AND o.order_id=i.order_id "+
   "WHERE o.status='CANCELLED' AND o.cancelled_at IS NOT NULL) x WHERE x.tenant_id=? AND x.facility_id=?"),
  new Source("IMAGING","IMG_CANCELLED",false,"SELECT x.ref,x.at FROM (SELECT tenant_id,facility_id,request_id AS ref,cancelled_at AS at FROM imaging_requests WHERE cancelled_at IS NOT NULL) x WHERE x.tenant_id=? AND x.facility_id=?"),
  // Planned maternity care that does not take place, or a birth in another way than planned (clinical V1396).
  new Source("ANTENATAL","ANTENATAL_CANCELLED",false,"SELECT x.ref,x.at FROM (SELECT tenant_id,facility_id,plan_id AS ref,ended_at AS at FROM maternity_planned_care WHERE kind='ANTENATAL' AND state='CANCELLED') x WHERE x.tenant_id=? AND x.facility_id=?"),
  new Source("BIRTH","BIRTH_CANCELLED",false,"SELECT x.ref,x.at FROM (SELECT tenant_id,facility_id,plan_id AS ref,ended_at AS at FROM maternity_planned_care WHERE kind='BIRTH' AND state='CANCELLED') x WHERE x.tenant_id=? AND x.facility_id=?"),
  // Never after a handover: medicines a patient received stay on the bill.
  new Source("DISPENSE","DISPENSE_BACK",true,"SELECT x.ref,x.at FROM (SELECT d.cell_id,d.facility_id,d.dispense_id AS ref,d.status_changed_at AS at FROM medicuria_pharmacy.dispenses d WHERE d.status IN('DENIED','RESERVATION_RELEASED','RECONCILED') "+
   "AND NOT EXISTS(SELECT 1 FROM medicuria_pharmacy.handovers h WHERE h.cell_id=d.cell_id AND h.facility_id=d.facility_id AND h.dispense_id=d.dispense_id)) x WHERE x.cell_id=? AND x.facility_id=?"),
  // Except a medicine that reached the wrong person (pharmacy V570): the right patient does not pay for it.
  new Source("DISPENSE","DISPENSE_ERROR",true,"SELECT x.ref,x.at FROM (SELECT cell_id,facility_id,dispense_id AS ref,given_in_error_at AS at FROM medicuria_pharmacy.dispenses WHERE given_in_error_at IS NOT NULL) x WHERE x.cell_id=? AND x.facility_id=?"));

 private final BillingCore core;
 private final CancelledServices cancelled;
 private final ChargeCaptureService capture;
 private final PrescriptionCharges prescriptions;
 private final ConsultationFeeService fees;
 /** Consultation fee at reception, read instead of the triage ARRIVAL source when the facility chose RECEPTION (V1277). */
 private final ReceptionArrivalCharges reception;
 /** The fee of the point where the patient consults (V1321), read before pricing at both charge points. */
 private final ConsultationFeePoints points;
 private ScheduledExecutorService exec;
 private volatile boolean running;
 private final CaptureFaults faults;
 /** Something of the current run failed. Only the capture thread touches it. */
 private boolean failed;
 /** Logged as before, and remembered: a capture that keeps failing is told to a person at the end of the run (CaptureFaults). */
 private void fail(String text,Object... values){failed=true;LOG.error(text,values);}
 /** Current wait between runs, in seconds. Reset to the interval when a run finds work, doubled up to the idle maximum when it does not. */
 private long delaySeconds=-1;
 // M39: the source connections declare the cell placement like every other connection of this service.
 private final org.medicuria.operations.CellPlacements placements;
 public ChargeCaptureWorker(BillingCore core,ChargeCaptureService capture,ConsultationFeeService fees,ReceptionArrivalCharges reception,ConsultationFeePoints points,org.medicuria.operations.CellPlacements placements,CancelledServices cancelled,PrescriptionCharges prescriptions,CaptureFaults faults){this.faults=faults;this.prescriptions=prescriptions;this.cancelled=cancelled;this.core=core;this.capture=capture;this.fees=fees;this.reception=reception;this.points=points;this.placements=placements;}

 record Settings(UUID cell,UUID tenant,UUID facility,Instant from,String clinicalUrl,String pharmacyUrl,String user,String password){
  /** Null when capture is not configured. A partly configured capture stops the start instead of billing a guessed scope. */
  static Settings of(Map<String,String> env){
   if(env.getOrDefault(PREFIX+"CLINICAL_JDBC_URL","").isBlank())return null;
   return new Settings(UUID.fromString(need(env,"CELL")),UUID.fromString(need(env,"TENANT")),UUID.fromString(need(env,"FACILITY")),Instant.parse(need(env,"FROM")),
    need(env,"CLINICAL_JDBC_URL"),env.getOrDefault(PREFIX+"PHARMACY_JDBC_URL",""),need(env,"DB_USERNAME"),need(env,"DB_PASSWORD"));
  }
  private static String need(Map<String,String> env,String key){
   String v=env.getOrDefault(PREFIX+key,"");
   if(v.isBlank())throw new IllegalStateException("charge_capture_setting_missing:"+PREFIX+key);
   return v;
  }
 }

 @Override public synchronized void start(){
  if(running)return;
  Settings s=Settings.of(System.getenv());
  if(s==null){LOG.warn("m19 automatic charge capture is not configured ({}*): no charge is captured automatically",PREFIX);return;}
  exec=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"m19-capture");t.setDaemon(true);return t;});
  running=true;
  exec.schedule(()->cycle(s),5,TimeUnit.SECONDS);
 }
 @Override public synchronized void stop(){running=false;if(exec!=null)exec.shutdown();}
 @Override public boolean isRunning(){return running;}

 /** One run, then the next one is scheduled: soon while there is work, backing off (doubling) while nothing is new. */
 private void cycle(Settings s){
  boolean work=true;failed=false;
  try{work=runOnce(s);}catch(RuntimeException e){fail("m19 capture run failed: {}",e.getClass().getSimpleName());}
  long next=10;
  try{next=nextDelay(s,work);}catch(RuntimeException e){fail("m19 capture pacing settings unreadable: {}",e.getClass().getSimpleName());}
  faults.round(s.cell(),s.facility(),CaptureFaults.Link.SERVICES,failed);
  if(running)exec.schedule(()->cycle(s),next,TimeUnit.SECONDS);
 }
 /** Seconds until the next run: the hospital's interval while there is work, growing towards the idle maximum while there is none. */
 private long nextDelay(Settings s,boolean work){
  var actor=ChargeCaptureService.principal(s.cell(),s.facility());
  long interval=core.scoped(actor,()->org.medicuria.operations.FacilitySettings.number(core.jdbc,s.cell(),s.facility(),"M19",INTERVAL_SETTING));
  long idleMax=core.scoped(actor,()->org.medicuria.operations.FacilitySettings.number(core.jdbc,s.cell(),s.facility(),"M19",IDLE_MAX_SETTING));
  delaySeconds=pace(delaySeconds,work,interval,idleMax);
  return delaySeconds;
 }
 /** Next wait: the interval after work; otherwise double the last wait, never below the interval nor above the idle maximum. */
 static long pace(long last,boolean work,long interval,long idleMax){
  long ceiling=Math.max(interval,idleMax);
  if(work||last<interval)return interval;
  return Math.min(ceiling,last*2);
 }

 /** Whether services reach the bill on their own here: M19 is on and the capture is set up. */
 static boolean inUse(){return org.medicuria.operations.Issue71ModuleGateFilter.authorized("M19",System::getenv)&&Settings.of(System.getenv())!=null;}

 /** Returns true when the run stored, charged or prepared anything, so the next run comes at the normal interval. */
 boolean runOnce(Settings s){
  if(!org.medicuria.operations.Issue71ModuleGateFilter.authorized("M19",System::getenv))return false;
  boolean work=false;
  // Where the consultation fee is charged (M19 setting consultation_fee_charge_point). RECEPTION reads the arrivals; the triage cases are read
  // at both points and charged unless their arrival is. Unreadable setting: neither is read and no cursor moves, so the next run finds them all.
  Boolean atReception=null;
  try{atReception=ReceptionArrivalCharges.atReception(reception.chargePoint(s.cell(),s.facility()));}
  catch(RuntimeException e){fail("m19 consultation fee charge point unreadable: {}",e.getClass().getSimpleName());}
  if(Boolean.TRUE.equals(atReception)){
   try{if(reception.read(s,()->source(s,false))>0)work=true;}
   catch(SQLException|RuntimeException e){fail("m19 capture of {} failed: {}",ReceptionArrivalCharges.CURSOR,e.getClass().getSimpleName());}
  }
  if(atReception!=null){
   try{if(reception.cases(s,()->source(s,false))>0)work=true;}
   catch(SQLException|RuntimeException e){fail("m19 capture of {} failed: {}",ConsultationFeeService.KIND,e.getClass().getSimpleName());}
  }
  // The emergency mark of each arrival, for the cashier's list (V1279). Read at both charge points; it never charges anything.
  try{if(reception.marks(s,()->source(s,false))>0)work=true;}
  catch(SQLException|RuntimeException e){fail("m19 capture of {} failed: {}",ReceptionArrivalCharges.MARKS,e.getClass().getSimpleName());}
  // At the charge point TRIAGE the arrivals' cursor stays at now, so switching the setting later never charges the arrivals triage already charged.
  if(Boolean.FALSE.equals(atReception))try{skipTo(s,ReceptionArrivalCharges.CURSOR);}
  catch(RuntimeException e){fail("m19 capture cursor of the unused charge point not moved: {}",e.getClass().getSimpleName());}
  // The prescriptions before the supplies, so a medicine charged with its prescription is not charged again when it is prepared or handed over.
  if(!s.pharmacyUrl().isBlank()){
   try{if(prescriptions(s)>0)work=true;}catch(SQLException|RuntimeException e){fail("m19 capture of {} failed: {}",LINES_CURSOR,e.getClass().getSimpleName());}
  }
  // One failing source never holds back the others, and its cursor stays where it was.
  for(Source source:SOURCES){
   if(source.pharmacy()&&s.pharmacyUrl().isBlank())continue;
   try{if(read(s,source)>0)work=true;}catch(SQLException|RuntimeException e){fail("m19 capture of {} failed: {}",source.cursor(),e.getClass().getSimpleName());}
  }
  if(!s.pharmacyUrl().isBlank()){
   try{
    if(setting(s,AT_PREPARATION)>=1){if(read(s,PREPARED)>0)work=true;}
    // Off: what is being prepared now is billed at its handover, also when the hospital switches the setting on later.
    else skipTo(s,PREPARED.cursor());
   }catch(SQLException|RuntimeException e){fail("m19 capture of {} failed: {}",PREPARED.cursor(),e.getClass().getSimpleName());}
  }
  for(Source source:CANCELLATIONS){
   if(source.pharmacy()&&s.pharmacyUrl().isBlank())continue;
   try{if(cancellations(s,source)>0)work=true;}catch(SQLException|RuntimeException e){fail("m19 capture of {} failed: {}",source.cursor(),e.getClass().getSimpleName());}
  }
  // Before pricing, so a new arrival is charged the fee of its consultation point at once. If it cannot be read, the general fee is charged and
  // corrected on a later run while it is unpaid.
  try{if(points.refresh(s,()->source(s,false))>0)work=true;}
  catch(SQLException|RuntimeException e){fail("m19 consultation fee points not read: {}",e.getClass().getSimpleName());}
  try{int charged=capture.price(s.cell(),s.facility(),200);if(charged>0){work=true;LOG.info("m19 capture charged={}",charged);}}
  catch(RuntimeException e){fail("m19 capture pricing failed: {}",e.getClass().getSimpleName());}
  // The consultation fee is posted and put on a draft invoice at once, so the cashier only issues it and takes the payment.
  try{int ready=fees.prepare(s.cell(),s.facility(),200);if(ready>0){work=true;LOG.info("m19 consultation fees ready={}",ready);}}
  catch(RuntimeException e){fail("m19 consultation fee preparation failed: {}",e.getClass().getSimpleName());}
  try{names(s);}catch(SQLException|RuntimeException e){LOG.error("m19 capture patient names failed: {}",e.getClass().getSimpleName());}
  return work;
 }

 /** Moves one source's cursor to now without reading it (the consultation fee source that is not in force). */
 // Stored as now plus the overlap: the next read starts exactly at the last skip (mark less overlap), never re-reading earlier events.
 private void skipTo(Settings s,String cursor){skipTo(core,s,cursor);}
 /** The same for the sources of {@link FolioCaptureWorker}: what is recorded while a charge is switched off is not charged when it is switched on later. */
 static void skipTo(BillingCore core,Settings s,String cursor){
  var actor=ChargeCaptureService.principal(s.cell(),s.facility());
  int overlap=(int)(long)core.scoped(actor,()->org.medicuria.operations.FacilitySettings.number(core.jdbc,s.cell(),s.facility(),"M19",OVERLAP_SETTING));
  core.scoped(ChargeCaptureService.principal(s.cell(),s.facility()),()->core.jdbc.update("INSERT INTO medicuria_operations.m19_capture_cursors AS k(cell_id,facility_id,source_kind,captured_until) VALUES(?,?,?,clock_timestamp()+make_interval(mins=>?)) "+
   "ON CONFLICT(cell_id,facility_id,source_kind) DO UPDATE SET captured_until=GREATEST(k.captured_until,EXCLUDED.captured_until)",s.cell(),s.facility(),cursor,overlap));
 }
 /**
  * A read-only connection to the clinical or the pharmacy database, bound to this hospital for one transaction. The two databases name the
  * row-level security scope differently. The caller closes it.
  */
 Connection source(Settings s,boolean pharmacy)throws SQLException{
  Connection c=SourcePools.borrow(pharmacy?s.pharmacyUrl():s.clinicalUrl(),placements.connect(s.user(),s.password()),placements);
  try{
   c.setAutoCommit(false);c.setReadOnly(true);
   try(PreparedStatement p=c.prepareStatement("SELECT set_config(?,?,true),set_config(?,?,true)")){
    p.setString(1,pharmacy?"medicuria.cell":"app.tenant_id");p.setString(2,(pharmacy?s.cell():s.tenant()).toString());
    p.setString(3,pharmacy?"medicuria.facility":"app.facility_id");p.setString(4,s.facility().toString());p.execute();
   }
   return c;
  }catch(SQLException e){c.close();throw e;}
 }

 /**
  * Prescription lines that changed since the last run, brought in step with their charges. The first run only marks the present moment: what the pharmacy
  * already had is charged when it is prepared, as before. The mark never passes a line that could not be done. Returns how many lines changed.
  */
 int prescriptions(Settings s)throws SQLException{
  var actor=ChargeCaptureService.principal(s.cell(),s.facility());
  List<Timestamp> mark=core.scoped(actor,()->core.jdbc.queryForList("SELECT captured_until FROM medicuria_operations.m19_capture_cursors WHERE cell_id=? AND facility_id=? AND source_kind=?",Timestamp.class,s.cell(),s.facility(),LINES_CURSOR));
  if(mark.isEmpty()){skipTo(s,LINES_CURSOR);return 0;}
  boolean fresh=setting(s,AT_PREPARATION)==2;
  Instant after=mark.getFirst().toInstant().minus(Duration.ofMinutes(setting(s,OVERLAP_SETTING)));
  if(after.isBefore(s.from()))after=s.from();
  UUID afterRef=new UUID(0,0);Instant high=null;boolean held=false;int changed=0;Set<UUID> done=new HashSet<>();
  try(Connection c=source(s,true);PreparedStatement p=c.prepareStatement(LINES_CHANGED);PreparedStatement f=c.prepareStatement(LINE_FACTS)){
   while(true){
    p.setQueryTimeout(30);p.setObject(1,s.cell());p.setObject(2,s.facility());p.setTimestamp(3,Timestamp.from(after));p.setObject(4,afterRef);
    List<CancelledServices.Cancelled> page=new ArrayList<>();
    try(ResultSet r=p.executeQuery()){while(r.next())page.add(new CancelledServices.Cancelled(r.getObject(1,UUID.class),r.getTimestamp(2).toInstant()));}
    if(page.isEmpty())break;
    Map<UUID,Instant> wanted=new LinkedHashMap<>();
    for(var x:page)if(!done.contains(x.sourceRef()))wanted.put(x.sourceRef(),x.at());
    Map<UUID,PrescriptionCharges.Line> lines=wanted.isEmpty()?Map.of():lines(s,c,f,wanted);
    for(var x:page){
     var line=done.add(x.sourceRef())?lines.get(x.sourceRef()):null;
     try{if(line!=null&&prescriptions.settle(s.cell(),s.facility(),line,fresh))changed++;if(!held)high=x.at();}
     // From here the mark stays before this line, so the next run tries it again; the lines after it are still done now.
     catch(RuntimeException e){held=true;fail("m19 prescription line not charged: {}",e.getClass().getSimpleName());}
    }
    if(page.size()<PAGE)break;
    after=page.getLast().at();afterRef=page.getLast().sourceRef();
   }
  }
  if(high!=null){
   Timestamp until=Timestamp.from(high);
   core.scoped(actor,()->core.jdbc.update("UPDATE medicuria_operations.m19_capture_cursors SET captured_until=GREATEST(captured_until,?) WHERE cell_id=? AND facility_id=? AND source_kind=?",until,s.cell(),s.facility(),LINES_CURSOR));
  }
  if(changed>0)LOG.info("m19 prescription lines changed={}",changed);
  return changed;
 }
 /** The facts of the changed prescription lines, each with the supplies prepared for it (one database row per supply). */
 private static Map<UUID,PrescriptionCharges.Line> lines(Settings s,Connection c,PreparedStatement f,Map<UUID,Instant> wanted)throws SQLException{
  Map<UUID,PrescriptionCharges.Line> out=new HashMap<>();
  f.setQueryTimeout(30);f.setObject(1,s.cell());f.setObject(2,s.facility());f.setArray(3,c.createArrayOf("uuid",wanted.keySet().toArray()));
  try(ResultSet r=f.executeQuery()){
   while(r.next()){
    UUID ref=r.getObject(1,UUID.class);var line=out.get(ref);
    if(line==null){
     line=new PrescriptionCharges.Line(ref,r.getObject(2,UUID.class),r.getString(3),r.getBigDecimal(4),r.getBoolean(8),!"ACTIVE".equals(r.getString(5))&&"HELD".equals(r.getString(6)),
      r.getTimestamp(7).toInstant(),wanted.get(ref),new ArrayList<>());
     out.put(ref,line);
    }
    UUID dispense=r.getObject(9,UUID.class);
    if(dispense!=null)line.supplies().add(new PrescriptionCharges.Supply(dispense,r.getString(10),r.getBigDecimal(11),r.getBoolean(12),r.getBigDecimal(13)));
   }
  }
  return out;
 }
 private long setting(Settings s,String key){
  return core.scoped(ChargeCaptureService.principal(s.cell(),s.facility()),()->org.medicuria.operations.FacilitySettings.number(core.jdbc,s.cell(),s.facility(),"M19",key));
 }
 /**
  * Services cancelled since the last run. The mark never passes one that could not be applied, so it is tried again. The first run looks once at
  * every cancellation since the start of automatic capture. Returns how many items or charges changed.
  */
 int cancellations(Settings s,Source source)throws SQLException{
  var actor=ChargeCaptureService.principal(s.cell(),s.facility());
  List<Timestamp> mark=core.scoped(actor,()->core.jdbc.queryForList("SELECT captured_until FROM medicuria_operations.m19_capture_cursors WHERE cell_id=? AND facility_id=? AND source_kind=?",Timestamp.class,s.cell(),s.facility(),source.cursor()));
  Instant after=mark.isEmpty()?s.from():mark.getFirst().toInstant().minus(Duration.ofMinutes(setting(s,OVERLAP_SETTING)));
  if(after.isBefore(s.from()))after=s.from();
  UUID afterRef=new UUID(0,0);Instant high=null;boolean held=false;int changed=0;
  try(Connection c=source(s,source.pharmacy());
      PreparedStatement p=c.prepareStatement(source.sql()+" AND (x.at,x.ref)>(?,?::uuid) ORDER BY x.at,x.ref LIMIT "+PAGE)){
   while(true){
    p.setQueryTimeout(30);p.setObject(1,source.pharmacy()?s.cell():s.tenant());p.setObject(2,s.facility());p.setTimestamp(3,Timestamp.from(after));p.setObject(4,afterRef);
    List<CancelledServices.Cancelled> page=new ArrayList<>();
    try(ResultSet r=p.executeQuery()){while(r.next())page.add(new CancelledServices.Cancelled(r.getObject(1,UUID.class),r.getTimestamp(2).toInstant()));}
    for(var x:page){
     try{if(cancelled.apply(s.cell(),s.facility(),source.kind(),x))changed++;if(!held)high=x.at();}
     catch(RuntimeException e){held=true;fail("m19 cancelled service of {} not applied: {}",source.kind(),e.getClass().getSimpleName());}
    }
    if(page.size()<PAGE)break;
    after=page.getLast().at();afterRef=page.getLast().sourceRef();
   }
  }
  if(high!=null){
   Timestamp done=Timestamp.from(high);
   core.scoped(actor,()->core.jdbc.update("INSERT INTO medicuria_operations.m19_capture_cursors AS k(cell_id,facility_id,source_kind,captured_until) VALUES(?,?,?,?) ON CONFLICT(cell_id,facility_id,source_kind) DO UPDATE SET captured_until=GREATEST(k.captured_until,EXCLUDED.captured_until)",
    s.cell(),s.facility(),source.cursor(),done));
  }
  if(changed>0)LOG.info("m19 cancelled services of {} applied={}",source.kind(),changed);
  return changed;
 }

 /** Reads one source after its high-water mark (less the overlap) and stores what is not stored yet. Returns how many items were new. */
 int read(Settings s,Source source)throws SQLException{
  var actor=ChargeCaptureService.principal(s.cell(),s.facility());
  List<Timestamp> mark=core.scoped(actor,()->core.jdbc.queryForList("SELECT captured_until FROM medicuria_operations.m19_capture_cursors WHERE cell_id=? AND facility_id=? AND source_kind=?",Timestamp.class,s.cell(),s.facility(),source.cursor()));
  long overlapMinutes=core.scoped(actor,()->org.medicuria.operations.FacilitySettings.number(core.jdbc,s.cell(),s.facility(),"M19",OVERLAP_SETTING));
  Instant after=mark.isEmpty()?s.from():mark.getFirst().toInstant().minus(Duration.ofMinutes(overlapMinutes));
  if(after.isBefore(s.from()))after=s.from();
  UUID afterRef=new UUID(0,0);Instant high=null;int stored=0;
  try(Connection c=source(s,source.pharmacy());
      PreparedStatement p=c.prepareStatement(source.sql()+" AND (x.at,x.ref)>(?,?::uuid) ORDER BY x.at,x.ref LIMIT "+PAGE)){
   while(true){
    p.setQueryTimeout(30);p.setObject(1,source.pharmacy()?s.cell():s.tenant());p.setObject(2,s.facility());p.setTimestamp(3,Timestamp.from(after));p.setObject(4,afterRef);
    List<ChargeCaptureService.Item> page=new ArrayList<>();
    try(ResultSet r=p.executeQuery()){
     while(r.next())page.add(new ChargeCaptureService.Item(source.kind(),r.getObject(1,UUID.class),r.getString(2),r.getString(3),r.getObject(4,UUID.class),r.getObject(5,UUID.class),r.getBigDecimal(6),r.getTimestamp(7).toInstant(),source.pharmacy()?r.getObject(8,UUID.class):null));
    }
    // The overlap window is read again every run: only records not stored yet are inserted (the insert stays ON CONFLICT DO NOTHING).
    Set<UUID> known=page.isEmpty()?Set.of():capture.known(s.cell(),s.facility(),source.kind(),page.stream().map(ChargeCaptureService.Item::sourceRef).toList());
    // A supply of a line that is charged by its prescription adds nothing to the bill.
    Set<UUID> byLine=source.pharmacy()?prescriptions.chargedByPrescription(s.cell(),s.facility(),page.stream().map(ChargeCaptureService.Item::prescriptionRef).filter(Objects::nonNull).distinct().toList()):Set.of();
    for(var item:page)if(!known.contains(item.sourceRef())&&(item.prescriptionRef()==null||!byLine.contains(item.prescriptionRef()))&&capture.record(s.cell(),s.facility(),item))stored++;
    if(page.isEmpty())break;
    after=page.getLast().occurredAt();afterRef=page.getLast().sourceRef();high=after;
    if(page.size()<PAGE)break;
   }
  }
  if(high!=null){
   Timestamp done=Timestamp.from(high);
   core.scoped(actor,()->core.jdbc.update("INSERT INTO medicuria_operations.m19_capture_cursors AS k(cell_id,facility_id,source_kind,captured_until) VALUES(?,?,?,?) ON CONFLICT(cell_id,facility_id,source_kind) DO UPDATE SET captured_until=GREATEST(k.captured_until,EXCLUDED.captured_until)",
    s.cell(),s.facility(),source.cursor(),done));
  }
  if(stored>0)LOG.info("m19 capture {} stored={}",source.cursor(),stored);
  return stored;
 }

 /** Copies the names and hospital numbers of the patients who appear on the billing lists, so the cashier can recognise them. */
 private void names(Settings s)throws SQLException{
  List<UUID> wanted=capture.patientsNeedingNames(s.cell(),s.facility(),200);
  if(wanted.isEmpty())return;
  try(Connection c=source(s,false)){
   // The hospital patient number goes with the name. A clinical database that does not give it to this reader yet still gives the names.
   java.util.Map<UUID,String> numbers=new java.util.HashMap<>();
   boolean numbered;
   try(PreparedStatement q=c.prepareStatement("SELECT COALESCE(has_any_column_privilege(to_regclass('patient_hospital_numbers'),'SELECT'),false)");ResultSet r=q.executeQuery()){r.next();numbered=r.getBoolean(1);}
   if(numbered)try(PreparedStatement p=c.prepareStatement("SELECT patient_id,patient_number FROM patient_hospital_numbers WHERE tenant_id=? AND facility_id=? AND patient_id=ANY(?)")){
    p.setObject(1,s.tenant());p.setObject(2,s.facility());p.setArray(3,c.createArrayOf("uuid",wanted.toArray()));
    try(ResultSet r=p.executeQuery()){while(r.next())numbers.put(r.getObject(1,UUID.class),r.getString(2));}
   }
   try(PreparedStatement p=c.prepareStatement("SELECT patient_id,legal_name FROM patient_registration_demographics WHERE tenant_id=? AND facility_id=? AND patient_id=ANY(?) AND legal_name IS NOT NULL")){
    p.setObject(1,s.tenant());p.setObject(2,s.facility());p.setArray(3,c.createArrayOf("uuid",wanted.toArray()));
    try(ResultSet r=p.executeQuery()){while(r.next()){UUID id=r.getObject(1,UUID.class);capture.label(s.cell(),s.facility(),id,r.getString(2),numbers.get(id));}}
   }
  }
 }
}
