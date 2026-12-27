package org.medicuria.operations.billing;

import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;
import org.medicuria.operations.FacilitySettings;
import org.medicuria.operations.FacilityZones;
import org.medicuria.operations.api.AmbulanceTripReads;
import org.medicuria.operations.api.BillableEvents;
import org.medicuria.operations.api.TheatreCaseReads;
import org.medicuria.operations.blood.api.TransfusionReads;
import org.medicuria.operations.mortuary.api.MortuaryIntakeReads;

/**
 * Inpatient side of automatic charge capture (V499), on the same switch, scope and read-only capture login as {@link ChargeCaptureWorker}
 * (MEDICURIA_M19_CAPTURE_*, db/source-authority/clinical__m19_inpatient_folios.sql). Each run:
 * <ol>
 *  <li>copies the bed stays of admitted patients (open, or released since the last run) into {@code m19_inpatient_stays};</li>
 *  <li>stores ward rounds of the billable round types, administered eMAR doses (only when the hospital turned on emar_dose_billing) and started
 *      theatre procedures (M14, this database) as billable services, a dose or procedure given during a stay going to that stay's admission;</li>
 *  <li>runs the bed-day census ({@link FolioService#censusScheduled}).</li>
 * </ol>
 * Pricing is the capture worker's pass (and {@link FolioService} prices at once on demand). Off unless capture is configured and M19 authorized.
 * Logs counts and codes only.
 */
@Component
public class FolioCaptureWorker implements SmartLifecycle {
 private static final Logger LOG=LoggerFactory.getLogger(FolioCaptureWorker.class);
 private static final int PAGE=500;
 static final String STAYS="STAY_SYNC",ROUNDS="WARD_ROUND",DOSES="EMAR_DOSE",PROCEDURES="PROCEDURE";
 static final String STAY_SQL="SELECT a.assignment_id,a.patient_id,a.encounter_id,w.ward_code,w.ward_name,b.bed_code,m.acuity,m.expected_discharge,a.assigned_at,a.released_at,a.release_reason "+
  "FROM bed_assignments a JOIN ward_beds b ON b.tenant_id=a.tenant_id AND b.facility_id=a.facility_id AND b.bed_id=a.bed_id "+
  "JOIN ward_units w ON w.tenant_id=b.tenant_id AND w.facility_id=b.facility_id AND w.ward_id=b.ward_id "+
  "LEFT JOIN LATERAL (SELECT k.acuity,k.expected_discharge FROM ward_bed_markers k WHERE k.tenant_id=a.tenant_id AND k.facility_id=a.facility_id AND k.bed_id=a.bed_id ORDER BY k.revision DESC LIMIT 1) m ON true "+
  "WHERE a.tenant_id=? AND a.facility_id=? AND (a.released_at IS NULL OR a.released_at>?)";
 /** Discharges the ward signed and has not finished: the admission and the time only, never the reason. Parameters: two scope ids. */
 static final String SIGNED_SQL="SELECT encounter_id,proposed_at FROM encounter_outcomes WHERE tenant_id=? AND facility_id=? AND status='PROPOSED' AND outcome IN('DISCHARGED','LEFT_AGAINST_ADVICE')";
 /** Night releases of unpaid patients (clinical V1393): the reader's row rule shows no other release. Parameters: two scope ids, after-time and after-ref. */
 static final String NIGHTS="NIGHT_RELEASE",NIGHT_SQL="SELECT k.check_id,k.encounter_id,(SELECT a.patient_id FROM bed_assignments a WHERE a.tenant_id=k.tenant_id AND a.facility_id=k.facility_id AND a.encounter_id=k.encounter_id LIMIT 1),"+
  "k.decided_at,k.decided_by,k.reason,k.billing_state,k.billing_ref FROM discharge_payment_checks k WHERE k.tenant_id=? AND k.facility_id=? AND k.basis='NIGHT_RELEASE' AND (k.decided_at,k.check_id)>(?,?::uuid) ORDER BY k.decided_at,k.check_id LIMIT "+PAGE;
 /** Parameters: round types, two scope ids, after-time and after-ref. */
 static final String ROUND_SQL="SELECT x.ref,x.code,x.patient,x.encounter,x.at,x.at FROM (SELECT tenant_id,facility_id,round_id AS ref,round_type AS code,patient_id AS patient,encounter_id AS encounter,recorded_at AS at "+
  "FROM ward_rounds WHERE round_type=ANY(?)) x WHERE x.tenant_id=? AND x.facility_id=? AND (x.at,x.ref)>(?,?::uuid) ORDER BY x.at,x.ref LIMIT "+PAGE;
 /** Keyset on the time the dose was recorded (a late entry is still read); the item carries the time it was given. Parameters: none, scope, after. */
 static final String DOSE_SQL="SELECT x.ref,x.code,x.patient,NULL::uuid,x.given,x.at,x.label FROM (SELECT tenant_id,facility_id,dose_id AS ref,medication_code AS code,COALESCE(medication_display,medication_code) AS label,"+
  "patient_id AS patient,occurred_at AS given,recorded_at AS at FROM medication_dose_records WHERE outcome='ADMINISTERED' AND medication_code IS NOT NULL) x "+
  "WHERE x.tenant_id=? AND x.facility_id=? AND (x.at,x.ref)>(?,?::uuid) ORDER BY x.at,x.ref LIMIT "+PAGE;
 static final java.util.regex.Pattern UUID_TEXT=java.util.regex.Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");

 private final BillingCore core;
 private final DischargeClearance discharges;
 private final ChargeCaptureService capture;
 private final FolioService folios;
 private final CancelledServices cancelled;
 /** The facility time zone: M02's setting when the M02 client is configured, else the install default medicuria.ops.facility-zone
  *  (application.yml, overridable per hospital). Before this, an empty default left the bed-day census without a zone on installs
  *  that have no M02 client keys, so it was skipped with "facility time zone is not configured". */
 private volatile FacilityZones zones=FacilityZones.from(System.getenv(),"MEDICURIA_OPERATIONS_",System.getenv().getOrDefault("MEDICURIA_OPERATIONS_FACILITY_ZONE",""),Clock.systemUTC());
 /** Spring: the install default comes from application.yml (medicuria.ops.facility-zone), never from a Java constant. */
 @org.springframework.beans.factory.annotation.Autowired(required=false)
 void installZone(@org.springframework.beans.factory.annotation.Value("${medicuria.ops.facility-zone:}") String facilityZone){zones=FacilityZones.operations(facilityZone);}
 private ScheduledExecutorService exec;
 private volatile boolean running;
 private final CaptureFaults faults;
 /** Something of the current run failed. Only the folio thread touches it. */
 private boolean failed;
 /** The current run stored or changed something, so the next one comes at the normal pace. Only the folio thread touches it. */
 private boolean work;
 /** Current wait between runs, in seconds. */
 private long delay=-1;
 private void fail(String text,Object... values){failed=true;LOG.error(text,values);}
 // M39: the clinical source connection declares the cell placement like every other connection of this service.
 private final org.medicuria.operations.CellPlacements placements;
 public FolioCaptureWorker(BillingCore core,ChargeCaptureService capture,FolioService folios,org.medicuria.operations.CellPlacements placements,DischargeClearance discharges,CancelledServices cancelled,CaptureFaults faults){this.faults=faults;this.cancelled=cancelled;this.discharges=discharges;this.core=core;this.capture=capture;this.folios=folios;this.placements=placements;}

 @Override public synchronized void start(){
  if(running)return;
  ChargeCaptureWorker.Settings s=ChargeCaptureWorker.Settings.of(System.getenv());
  if(s==null){LOG.warn("m19 inpatient folio capture is not configured: no bed day, ward round, eMAR dose or procedure is captured automatically");return;}
  exec=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"m19-folios");t.setDaemon(true);return t;});
  running=true;
  exec.schedule(()->cycle(s),15,TimeUnit.SECONDS);
 }
 @Override public synchronized void stop(){running=false;if(exec!=null)exec.shutdown();}
 @Override public boolean isRunning(){return running;}

 /** One run, then the next one is planned with the hospital's own pace (the settings {@link ChargeCaptureWorker} follows). */
 private void cycle(ChargeCaptureWorker.Settings s){
  round(s);
  long next=30;
  try{
   var actor=ChargeCaptureService.principal(s.cell(),s.facility());
   long interval=core.scoped(actor,()->FacilitySettings.number(core.jdbc,s.cell(),s.facility(),"M19",ChargeCaptureWorker.INTERVAL_SETTING));
   long idleMax=core.scoped(actor,()->FacilitySettings.number(core.jdbc,s.cell(),s.facility(),"M19",ChargeCaptureWorker.IDLE_MAX_SETTING));
   next=delay=pause(delay,work||failed,interval,idleMax);
  }catch(RuntimeException e){LOG.error("m19 folio pacing settings unreadable: {}",e.getClass().getSimpleName());}
  if(running)exec.schedule(()->cycle(s),next,TimeUnit.SECONDS);
 }
 /** This worker copies every open stay in each run, so it never runs more often than every 30 seconds, as before; a longer interval or idle limit is followed. */
 static long pause(long last,boolean work,long interval,long idleMax){return ChargeCaptureWorker.pace(last,work,Math.max(30,interval),idleMax);}

 /** One run, and whether it failed. A failure outside the steps is caught here: thrown to the scheduler it would end the capture for good. */
 private void round(ChargeCaptureWorker.Settings s){
  failed=false;work=false;
  try{runOnce(s);}catch(RuntimeException e){fail("m19 folio run failed: {}",e.getClass().getSimpleName());}
  faults.round(s.cell(),s.facility(),CaptureFaults.Link.STAYS,failed);
 }
 /** One full pass, in the order of the class description. Each step fails alone and is retried by the next run; nothing runs while M19 is not authorized. */
 void runOnce(ChargeCaptureWorker.Settings s){
  if(!org.medicuria.operations.Issue71ModuleGateFilter.authorized("M19",System::getenv))return;
  var actor=ChargeCaptureService.principal(s.cell(),s.facility());
  record Rules(boolean doses,List<String> rounds){}
  Rules rules=core.scoped(actor,()->new Rules(FacilitySettings.number(core.jdbc,s.cell(),s.facility(),"M19","emar_dose_billing")==1,
   List.copyOf(FacilitySettings.codes(core.jdbc,s.cell(),s.facility(),"M19","billable_ward_round_types"))));
  // One failing step never holds back the others; its cursor stays where it was.
  try{stays(s);}catch(SQLException|RuntimeException e){fail("m19 folio stay copy failed: {}",e.getClass().getSimpleName());}
  // Without it the cashier still sees who owes; only "discharge signed" is missing (grant: db/source-authority/clinical__m19_inpatient_folios.sql).
  try{signed(s);}catch(SQLException|RuntimeException e){fail("m19 signed discharges copy failed: {}",e.getClass().getSimpleName());}
  try{nights(s);}catch(SQLException|RuntimeException e){fail("m19 night releases copy failed: {}",e.getClass().getSimpleName());}
  try{clinical(s,ROUNDS,ROUND_SQL,rules.rounds().toArray(String[]::new));}catch(SQLException|RuntimeException e){fail("m19 folio ward round capture failed: {}",e.getClass().getSimpleName());}
  try{doses(s,rules.doses());}catch(SQLException|RuntimeException e){fail("m19 folio eMAR capture failed: {}",e.getClass().getSimpleName());}
  try{procedures(s);}catch(RuntimeException e){fail("m19 folio procedure capture failed: {}",e.getClass().getSimpleName());}
  for(Local x:LOCAL)try{local(s,x);}catch(RuntimeException e){fail("m19 folio capture of {} failed: {}",x.cursor(),e.getClass().getSimpleName());}
  for(Local x:NOT_GIVEN)try{notGiven(s,x);}catch(RuntimeException e){fail("m19 cancelled services of {} not applied: {}",x.kind(),e.getClass().getSimpleName());}
  try{
   Optional<ZoneId> zone=zones.read(s.cell(),s.facility());
   if(zone.isEmpty())LOG.warn("m19 bed-day census skipped: the facility time zone is not configured");
   else{int n=folios.censusScheduled(s.cell(),s.facility(),zone.get(),s.from());if(n>0){work=true;LOG.info("m19 bed days accrued={}",n);}}
  }catch(RuntimeException e){fail("m19 bed-day census failed: {}",e.getClass().getSimpleName());}
 }

 /** A read-only clinical connection bound to this hospital for one transaction. The caller closes it. */
 private Connection clinicalSource(ChargeCaptureWorker.Settings s)throws SQLException{
  Connection c=SourcePools.borrow(s.clinicalUrl(),placements.connect(s.user(),s.password()),placements);
  try{
   c.setAutoCommit(false);c.setReadOnly(true);
   try(PreparedStatement p=c.prepareStatement("SELECT set_config('app.tenant_id',?,true),set_config('app.facility_id',?,true)")){
    p.setString(1,s.tenant().toString());p.setString(2,s.facility().toString());p.execute();
   }
   return c;
  }catch(SQLException e){c.close();throw e;}
 }
 /**
  * Where a source is read from: its stored mark less the overlap, never before the day billing starts. The overlap finds rows committed late;
  * a row read twice is stored once.
  */
 Instant since(ChargeCaptureWorker.Settings s,String kind){
  var actor=ChargeCaptureService.principal(s.cell(),s.facility());
  List<Timestamp> mark=core.scoped(actor,()->core.jdbc.queryForList("SELECT captured_until FROM medicuria_operations.m19_capture_cursors WHERE cell_id=? AND facility_id=? AND source_kind=?",Timestamp.class,s.cell(),s.facility(),kind));
  long overlap=core.scoped(actor,()->FacilitySettings.number(core.jdbc,s.cell(),s.facility(),"M19",ChargeCaptureWorker.OVERLAP_SETTING));
  Instant after=mark.isEmpty()?s.from():mark.getFirst().toInstant().minus(Duration.ofMinutes(overlap));
  return after.isBefore(s.from())?s.from():after;
 }
 private void mark(ChargeCaptureWorker.Settings s,String kind,Instant high){
  var actor=ChargeCaptureService.principal(s.cell(),s.facility());
  core.scoped(actor,()->core.jdbc.update("INSERT INTO medicuria_operations.m19_capture_cursors AS k(cell_id,facility_id,source_kind,captured_until) VALUES(?,?,?,?) "+
   "ON CONFLICT(cell_id,facility_id,source_kind) DO UPDATE SET captured_until=GREATEST(k.captured_until,EXCLUDED.captured_until)",s.cell(),s.facility(),kind,Timestamp.from(high)));
 }

 /** Open stays, and stays released since the last copy (minus the overlap), are copied again: the latest ward record wins. */
 void stays(ChargeCaptureWorker.Settings s)throws SQLException{
  Instant started=Instant.now(),after=since(s,STAYS).minus(FolioService.RELEASED_LOOKBACK);
  int n=0;
  try(Connection c=clinicalSource(s);PreparedStatement p=c.prepareStatement(STAY_SQL)){
   p.setQueryTimeout(30);p.setObject(1,s.tenant());p.setObject(2,s.facility());p.setTimestamp(3,Timestamp.from(after));
   try(ResultSet r=p.executeQuery()){
    while(r.next()){
     java.sql.Date exp=r.getDate(8);Timestamp rel=r.getTimestamp(10);
     folios.copyStay(s.cell(),s.facility(),new FolioService.StayCopy(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getString(4),r.getString(5),r.getString(6),
      r.getString(7),exp==null?null:exp.toLocalDate(),r.getTimestamp(9).toInstant(),rel==null?null:rel.toInstant(),r.getString(11)));
     n++;
    }
   }
  }
  mark(s,STAYS,started);
  if(n>0)LOG.debug("m19 folio stays copied={}",n);
 }

 /** Copies which admissions have a signed discharge, for the cashier's "who may leave" list. */
 void signed(ChargeCaptureWorker.Settings s)throws SQLException{
  Map<UUID,Instant> out=new HashMap<>();
  try(Connection c=clinicalSource(s);PreparedStatement p=c.prepareStatement(SIGNED_SQL)){
   p.setQueryTimeout(30);p.setObject(1,s.tenant());p.setObject(2,s.facility());
   try(ResultSet r=p.executeQuery()){while(r.next())out.put(r.getObject(1,UUID.class),r.getTimestamp(2).toInstant());}
  }
  discharges.markSigned(s.cell(),s.facility(),out);
 }

 /** The ward's night releases since the last copy, each stored once, for the list of finance. */
 void nights(ChargeCaptureWorker.Settings s)throws SQLException{
  Instant after=since(s,NIGHTS),high=null;UUID afterRef=new UUID(0,0);
  try(Connection c=clinicalSource(s);PreparedStatement p=c.prepareStatement(NIGHT_SQL)){
   for(int rows=PAGE;rows==PAGE;){
    rows=0;p.setQueryTimeout(30);p.setObject(1,s.tenant());p.setObject(2,s.facility());p.setTimestamp(3,Timestamp.from(after));p.setObject(4,afterRef);
    try(ResultSet r=p.executeQuery()){
     while(r.next()){
      rows++;afterRef=r.getObject(1,UUID.class);after=high=r.getTimestamp(4).toInstant();
      discharges.copyNightRelease(s.cell(),s.facility(),new DischargeClearance.NightRelease(afterRef,r.getObject(2,UUID.class),r.getObject(3,UUID.class),after,r.getObject(5,UUID.class),r.getString(6),r.getString(7),r.getString(8)));
     }
    }
   }
  }
  if(high!=null)mark(s,NIGHTS,high);
 }

 /** Doses are read only where they are charged. Otherwise the mark moves on, so that switching emar_dose_billing on charges the doses from then on and none before. */
 void doses(ChargeCaptureWorker.Settings s,boolean charged)throws SQLException{
  if(charged)clinical(s,DOSES,DOSE_SQL,null);else ChargeCaptureWorker.skipTo(core,s,DOSES);
 }
 /** Stores one service; one that is already stored stays as it is. */
 private void store(ChargeCaptureWorker.Settings s,ChargeCaptureService.Item item){if(capture.record(s.cell(),s.facility(),item))work=true;}
 /** Keyset read of one clinical source (ward rounds or eMAR doses), stored once each. While no round type is charged, the mark of the rounds moves on in the same way. */
 void clinical(ChargeCaptureWorker.Settings s,String kind,String sql,String[] roundTypes)throws SQLException{
  if(roundTypes!=null&&roundTypes.length==0){ChargeCaptureWorker.skipTo(core,s,kind);return;}
  Instant after=since(s,kind),high=null;UUID afterRef=new UUID(0,0);
  try(Connection c=clinicalSource(s);PreparedStatement p=c.prepareStatement(sql)){
   while(true){
    int i=1;p.setQueryTimeout(30);
    if(roundTypes!=null)p.setArray(i++,c.createArrayOf("text",roundTypes));
    p.setObject(i++,s.tenant());p.setObject(i++,s.facility());p.setTimestamp(i++,Timestamp.from(after));p.setObject(i,afterRef);
    int rows=0;UUID lastRef=null;Instant lastAt=null;
    try(ResultSet r=p.executeQuery()){
     while(r.next()){
      rows++;
      UUID ref=r.getObject(1,UUID.class),patient=r.getObject(3,UUID.class);UUID encounter=r.getObject(4,UUID.class);
      Instant given=r.getTimestamp(5).toInstant();lastAt=r.getTimestamp(6).toInstant();lastRef=ref;
      String code=r.getString(2);
      if(encounter==null)encounter=folios.encounterAt(s.cell(),s.facility(),patient,given);
      String label=ROUNDS.equals(kind)?"Ward round "+code:r.getString(7);
      store(s,new ChargeCaptureService.Item(kind,ref,code,label,patient,encounter,java.math.BigDecimal.ONE,given));
     }
    }
    if(rows==0)break;
    after=lastAt;afterRef=lastRef;high=lastAt;
    if(rows<PAGE)break;
   }
  }
  if(high!=null)mark(s,kind,high);
 }

 /** A service another module of this database recorded, read through that module's api after the mark. */
 private record Local(String kind,String cursor,BillableEvents source){}
 private static final List<Local> LOCAL=List.of(
  // Charged when it is ordered, so that the patient can pay first (V1336); the reference stays the same when it is given, so it is charged once.
  new Local("PROCEDURE","PROCEDURE_BOOKED",TheatreCaseReads::booked),
  new Local("TRANSFUSION","TRANSFUSION_RESERVED",TransfusionReads::reserved),
  new Local("AMBULANCE","AMBULANCE_ASKED",AmbulanceTripReads::asked),
  // One per unit of blood started, coded by the blood product.
  new Local("TRANSFUSION","TRANSFUSION",TransfusionReads::started),
  // An ambulance trip that ended with its patient handed over. A trip without a patient, or for a patient not registered, has nobody to bill.
  new Local("AMBULANCE","AMBULANCE",AmbulanceTripReads::completed),
  // The mortuary's own intake; the same reference as a death confirmed on the ward, so a patient is charged one admission.
  new Local("MORTUARY","MORTUARY",MortuaryIntakeReads::received));
 /** Ordered and then not given: the charge is taken back, or listed for correction when money is on the bill. */
 private static final List<Local> NOT_GIVEN=List.of(
  new Local("PROCEDURE","PROCEDURE_CANCELLED",TheatreCaseReads::cancelled),
  new Local("TRANSFUSION","TRANSFUSION_NOT_USED",TransfusionReads::notUsed),
  new Local("AMBULANCE","AMBULANCE_GIVEN_UP",AmbulanceTripReads::givenUp));
 /** Services of one local module cancelled since the last run: each is taken off or listed for correction by {@link CancelledServices}. */
 private void notGiven(ChargeCaptureWorker.Settings s,Local x){
  var actor=ChargeCaptureService.principal(s.cell(),s.facility());
  Instant after=since(s,x.cursor()),high=null;
  for(BillableEvents.Event r:core.scoped(actor,()->x.source().after(core.jdbc,s.cell(),s.facility(),Timestamp.from(after),PAGE))){
   if(cancelled.apply(s.cell(),s.facility(),x.kind(),new CancelledServices.Cancelled(r.ref(),r.at().toInstant())))work=true;
   high=r.at().toInstant();
  }
  if(high!=null)mark(s,x.cursor(),high);
 }
 /**
  * New billable services of one module of this database, stored once each on the admission the patient was in at that moment. The mark moves
  * only after the whole page was stored.
  */
 private void local(ChargeCaptureWorker.Settings s,Local x){
  var actor=ChargeCaptureService.principal(s.cell(),s.facility());
  Instant after=since(s,x.cursor()),high=null;
  List<BillableEvents.Event> found=core.scoped(actor,()->x.source().after(core.jdbc,s.cell(),s.facility(),Timestamp.from(after),PAGE));
  Set<UUID> before=capture.known(s.cell(),s.facility(),x.kind(),found.stream().map(BillableEvents.Event::was).filter(Objects::nonNull).toList());
  for(BillableEvents.Event r:found){
   high=r.at().toInstant();UUID patient=r.patient();
   // Charged by an earlier release under its old reference.
   if(r.was()!=null&&before.contains(r.was()))continue;
   store(s,new ChargeCaptureService.Item(x.kind(),r.ref(),r.code(),r.label(),patient,
    folios.encounterAt(s.cell(),s.facility(),patient,high),java.math.BigDecimal.ONE,high));
  }
  if(high!=null)mark(s,x.cursor(),high);
 }

 /** Theatre cases that started (M14, same database and scope). A case whose patient reference is not a patient id is counted in the log. */
 void procedures(ChargeCaptureWorker.Settings s){
  var actor=ChargeCaptureService.principal(s.cell(),s.facility());
  Instant after=since(s,PROCEDURES);
  List<Map<String,Object>> rows=core.scoped(actor,()->core.jdbc.queryForList("SELECT c.case_id,c.procedure_code,c.patient_ref,min(e.occurred_at) AS at FROM medicuria_operations.m14_audit_events e "+
   "JOIN medicuria_operations.m14_cases c ON c.cell_id=e.cell_id AND c.facility_id=e.facility_id AND c.case_id=e.case_id "+
   "WHERE e.cell_id=? AND e.facility_id=? AND e.action='PROCEDURE_STARTED' AND e.occurred_at>? GROUP BY c.case_id,c.procedure_code,c.patient_ref ORDER BY at LIMIT "+PAGE,
   s.cell(),s.facility(),Timestamp.from(after)));
  Instant high=null;int unusable=0;
  for(Map<String,Object> r:rows){
   Instant at=((Timestamp)r.get("at")).toInstant();high=high==null||at.isAfter(high)?at:high;
   String ref=String.valueOf(r.get("patient_ref")).strip();
   if(!UUID_TEXT.matcher(ref).matches()){unusable++;continue;}
   UUID patient=UUID.fromString(ref);
   store(s,new ChargeCaptureService.Item("PROCEDURE",(UUID)r.get("case_id"),(String)r.get("procedure_code"),"Procedure "+r.get("procedure_code"),patient,
    folios.encounterAt(s.cell(),s.facility(),patient,at),java.math.BigDecimal.ONE,at));
  }
  if(unusable>0)LOG.warn("m19 procedure capture: {} theatre case(s) carry a patient reference that is not a patient id and were not billed automatically",unusable);
  if(high!=null)mark(s,PROCEDURES,high);
 }
}
