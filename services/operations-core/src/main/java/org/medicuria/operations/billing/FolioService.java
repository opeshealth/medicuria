package org.medicuria.operations.billing;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.function.BiFunction;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.medicuria.operations.FacilitySettings;
import org.medicuria.operations.FacilityZones;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.billing.BillingCore.Line;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Inpatient folios (owner's 8 December billing screens, V499/V500): while an admitted patient is cared for, every chargeable service reaches the
 * folio by itself and the running balance is the patient's debt on the billing lists.
 * <ul>
 *  <li>Clinical services arrive through charge capture (the clinical outbox and records read by the capture login, V440; {@link FolioCaptureWorker}
 *      adds bed stays, ward rounds, eMAR doses and theatre procedures). Each is priced only by the governed service mapping and tariff; without one it
 *      stays UNPRICED on the billing team's list.</li>
 *  <li>Bed days: once per patient per hospital day ({@link BedDays}), on a schedule and on demand, idempotent.</li>
 *  <li>Deposits: Dr tender account, Cr PATIENT_DEPOSITS; cash goes into the cashier's own open drawer.</li>
 *  <li>Interim bill: the folio's calculated charges are posted and drafted on one invoice; issuing it stays with a second person (m19:issue).</li>
 * </ul>
 */
@Service
public class FolioService {
 /** Days of released stays the census still looks at (a release recorded late is still charged); older days were accrued before. */
 static final Duration RELEASED_LOOKBACK=Duration.ofDays(7);
 private final BillingCore core;
 private final BillingService billing;
 private final ChargeCaptureService capture;
 private final DischargeClearance discharges;
 private final CancelledServices cancelled;
 private static final org.slf4j.Logger LOG=org.slf4j.LoggerFactory.getLogger(FolioService.class);
 private final BiFunction<UUID,UUID,Optional<ZoneId>> zones;
 private final Supplier<Instant> floor;
 private final Clock clock;

 @Autowired
 public FolioService(BillingCore core,BillingService billing,ChargeCaptureService capture,@org.springframework.beans.factory.annotation.Value("${medicuria.ops.facility-zone:}") String facilityZone){
  // The same zone as the scheduled census (FolioCaptureWorker): the hospital's own, else the one chosen at installation.
  this(core,billing,capture,FacilityZones.operations(facilityZone)::read,FolioService::captureFloor,Clock.systemUTC());
 }
 /** Test seam: facility zone, start of automatic capture and clock. */
 FolioService(BillingCore core,BillingService billing,ChargeCaptureService capture,BiFunction<UUID,UUID,Optional<ZoneId>> zones,Supplier<Instant> floor,Clock clock){
  this.discharges=new DischargeClearance(core,billing.clearance);
  this.cancelled=new CancelledServices(core,billing);
  this.core=core;this.billing=billing;this.capture=capture;this.zones=zones;this.floor=floor;this.clock=clock;
 }
 /** Nothing before the start of automatic charge capture is billed; without capture there is no ward feed and no census. */
 private static Instant captureFloor(){
  ChargeCaptureWorker.Settings s=ChargeCaptureWorker.Settings.of(System.getenv());
  if(s==null)throw BillingException.notConfigured("inpatient_feed_not_configured");
  return s.from();
 }
 /** An M19 setting of the inpatient folio, read inside the scoped transaction. */
 static long numberSetting(BillingCore core,OperationWorkflow.Actor a,String key){return FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19",key);}
 static Set<String> codesSetting(BillingCore core,OperationWorkflow.Actor a,String key){return FacilitySettings.codes(core.jdbc,a.cell(),a.facility(),"M19",key);}
 private ZoneId zone(OperationWorkflow.Actor a){
  return zones.apply(a.cell(),a.facility()).orElseThrow(()->BillingException.notConfigured("facility_time_zone_not_configured"));
 }
 private static UUID derived(UUID key,String part){return UUID.nameUUIDFromBytes(("m19-folio|"+key+"|"+part).getBytes(StandardCharsets.UTF_8));}

 // ------------------------------------------------------------------ stays copied from the ward record (capture worker only)
 public record StayCopy(UUID stayRef,UUID patient,UUID encounter,String wardCode,String wardName,String bedCode,String acuity,LocalDate expectedDischarge,
   Instant admittedAt,Instant releasedAt,String releaseReason){}
 /** Copies one bed stay; the latest copy of the ward record wins. */
 public void copyStay(UUID cell,UUID facility,StayCopy s){
  OperationWorkflow.Actor a=ChargeCaptureService.principal(cell,facility);
  core.scoped(a,()->core.jdbc.update("INSERT INTO medicuria_operations.m19_inpatient_stays AS k(cell_id,facility_id,stay_ref,patient_ref,encounter_ref,ward_code,ward_name,bed_code,acuity,expected_discharge,admitted_at,released_at,release_reason) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(cell_id,facility_id,stay_ref) DO UPDATE SET ward_code=EXCLUDED.ward_code,ward_name=EXCLUDED.ward_name,bed_code=EXCLUDED.bed_code,"+
   "acuity=EXCLUDED.acuity,expected_discharge=EXCLUDED.expected_discharge,released_at=EXCLUDED.released_at,release_reason=EXCLUDED.release_reason,refreshed_at=clock_timestamp()",
   cell,facility,s.stayRef(),s.patient(),s.encounter(),cut(s.wardCode(),32),cut(s.wardName(),120),cut(s.bedCode(),32),s.acuity()==null?null:cut(s.acuity(),16),
   s.expectedDischarge()==null?null:java.sql.Date.valueOf(s.expectedDischarge()),Timestamp.from(s.admittedAt()),s.releasedAt()==null?null:Timestamp.from(s.releasedAt()),
   s.releasedAt()==null?null:(s.releaseReason()==null?"UNSPECIFIED":cut(s.releaseReason(),32))));
 }
 private static String cut(String s,int max){return s==null?"":s.length()>max?s.substring(0,max):s;}
 /** The admission (encounter) the patient was in a bed for at that moment, or null: a service given during a stay belongs to that stay's folio. */
 public UUID encounterAt(UUID cell,UUID facility,UUID patient,Instant at){
  OperationWorkflow.Actor a=ChargeCaptureService.principal(cell,facility);
  List<UUID> r=core.scoped(a,()->core.jdbc.queryForList("SELECT encounter_ref FROM medicuria_operations.m19_inpatient_stays WHERE cell_id=? AND facility_id=? AND patient_ref=? "+
   "AND admitted_at<=? AND (released_at IS NULL OR released_at>?) AND release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR' ORDER BY admitted_at DESC LIMIT 1",UUID.class,cell,facility,patient,Timestamp.from(at),Timestamp.from(at)));
  return r.isEmpty()?null:r.getFirst();
 }

 // ------------------------------------------------------------------ bed days
 /** Scheduled census of every admitted patient of a facility. Returns how many new bed days were stored. */
 public int censusScheduled(UUID cell,UUID facility,ZoneId zone,Instant from){
  return accrue(ChargeCaptureService.principal(cell,facility),null,null,zone,from);
 }
 /** leaving: the admission the ward asks about at the last step of its discharge; it counts as signed although the capture worker has not copied the signature yet. */
 private int accrue(OperationWorkflow.Actor a,UUID patient,UUID leaving,ZoneId zone,Instant from){
  Instant now=clock.instant();
  int added=takeBackErrors(a,patient,zone,now);
  record Rules(int hour,boolean minimumOne,List<BedDays.Stay> stays,Set<UUID> signed){}
  Rules rules=core.scoped(a,()->{
   int hour=(int)FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19","bed_day_census_hour");
   boolean min=FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19","bed_day_minimum_one")==1;
   // Every stay of each admission that has a bed now or left one recently, so the minimum day is decided on the whole admission.
   List<BedDays.Stay> stays=core.jdbc.query("SELECT stay_ref,patient_ref,encounter_ref,ward_code,ward_name,admitted_at,released_at,release_reason FROM medicuria_operations.m19_inpatient_stays s "+
    "WHERE s.cell_id=? AND s.facility_id=? AND (?::uuid IS NULL OR s.patient_ref=?::uuid) AND (s.patient_ref,s.encounter_ref) IN (SELECT patient_ref,encounter_ref FROM medicuria_operations.m19_inpatient_stays r "+
    "WHERE r.cell_id=s.cell_id AND r.facility_id=s.facility_id AND (r.released_at IS NULL OR r.released_at>?)) ORDER BY s.admitted_at,s.stay_ref",
    (rs,i)->new BedDays.Stay(rs.getObject(1,UUID.class),rs.getObject(2,UUID.class),rs.getObject(3,UUID.class),rs.getString(4),rs.getString(5),rs.getTimestamp(6).toInstant(),
     rs.getTimestamp(7)==null?null:rs.getTimestamp(7).toInstant(),rs.getString(8)),
    a.cell(),a.facility(),patient,patient,Timestamp.from(now.minus(RELEASED_LOOKBACK)));
   Set<UUID> signed=new HashSet<>(core.jdbc.queryForList("SELECT encounter_ref FROM medicuria_operations.m19_inpatient_stays WHERE cell_id=? AND facility_id=? AND (?::uuid IS NULL OR patient_ref=?::uuid) AND released_at IS NULL AND discharge_signed_at IS NOT NULL",
    UUID.class,a.cell(),a.facility(),patient,patient));
   if(leaving!=null)signed.add(leaving);
   return new Rules(hour,min,stays,signed);
  });
  List<BedDays.Day> due=new ArrayList<>(BedDays.plan(rules.stays(),zone,rules.hour(),false,from,now));
  if(rules.minimumOne()){
   // The minimum day is due when the discharge is signed, while the patient is still here to pay it, not only once the bed is free.
   List<BedDays.Stay> ending=rules.stays().stream().map(s->s.releasedAt()==null&&rules.signed().contains(s.encounter())
    ?new BedDays.Stay(s.stayRef(),s.patient(),s.encounter(),s.wardCode(),s.wardName(),s.admittedAt(),now,s.releaseReason()):s).toList();
   for(BedDays.Day d:BedDays.plan(ending,zone,rules.hour(),true,from,now)){
    if(d.at().equals(BedDays.census(d.date(),zone,rules.hour())))continue;   // an ordinary bed day, already listed
    if(hasBedDay(a,d.encounter()))continue;
    if(!rules.signed().contains(d.encounter())){due.add(d);continue;}
    // It takes the place of the next census, so a patient who stays past it after all is not charged that day twice.
    LocalDate next=BedDays.census(d.date(),zone,rules.hour()).isBefore(d.at())?d.date().plusDays(1):d.date();
    due.add(new BedDays.Day(BedDays.ref(d.patient(),next),d.patient(),d.encounter(),d.wardCode(),d.wardName(),d.date(),d.at()));
   }
  }
  for(BedDays.Day d:due)
   if(capture.record(a.cell(),a.facility(),new ChargeCaptureService.Item("BED_DAY",free(a,d.ref()),d.wardCode(),"Bed day "+d.wardName()+" "+d.date(),d.patient(),d.encounter(),java.math.BigDecimal.ONE,d.at())))added++;
  return added;
 }
 private record InError(String kind,UUID ref,UUID encounter,Instant at,Instant ended,boolean covered,String wardCode,String wardName,Instant from,UUID patient){}
 /**
  * A bed given in error, or an admission cancelled as one, costs the patient nothing: its bed fee and the bed days counted in it are taken back through
  * {@link CancelledServices}, except a day that another stay in the same ward covers. When the right bed was recorded later on the same day, that day is
  * charged once at the right ward's price. Returns how many days were charged again. Repeating it changes nothing.
  */
 private int takeBackErrors(OperationWorkflow.Actor a,UUID patient,ZoneId zone,Instant now){
  String covers="FROM medicuria_operations.m19_inpatient_stays k WHERE k.cell_id=b.cell_id AND k.facility_id=b.facility_id AND k.patient_ref=b.patient_ref AND k.release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR' "+
   "AND k.admitted_at<=b.occurred_at AND (k.released_at IS NULL OR k.released_at>b.occurred_at)";
  List<InError> found=core.scoped(a,()->core.jdbc.query("SELECT DISTINCT ON(b.source_kind,b.source_ref) b.source_kind,b.source_ref,e.encounter_ref,b.occurred_at,e.released_at,EXISTS(SELECT 1 "+covers+") AS covered,r.ward_code,r.ward_name,r.admitted_at,b.patient_ref "+
   "FROM medicuria_operations.m19_inpatient_stays e JOIN medicuria_operations.m19_billable_items b ON b.cell_id=e.cell_id AND b.facility_id=e.facility_id AND b.patient_ref=e.patient_ref AND b.service_cancelled_at IS NULL "+
   "AND (b.source_kind='BED' AND b.source_ref=e.stay_ref OR b.source_kind='BED_DAY' AND b.encounter_ref=e.encounter_ref AND b.source_code=e.ward_code AND b.occurred_at>=e.admitted_at AND b.occurred_at<=e.released_at "+
    "AND NOT EXISTS(SELECT 1 "+covers+" AND k.ward_code=b.source_code)) "+
   // The right bed of the same admission, recorded after the count but on the same hospital day.
   "LEFT JOIN medicuria_operations.m19_inpatient_stays r ON b.source_kind='BED_DAY' AND r.cell_id=e.cell_id AND r.facility_id=e.facility_id AND r.patient_ref=e.patient_ref AND r.encounter_ref=e.encounter_ref "+
    "AND r.release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR' AND r.admitted_at>b.occurred_at AND (r.admitted_at AT TIME ZONE ?::text)::date=(b.occurred_at AT TIME ZONE ?::text)::date "+
   "WHERE e.cell_id=? AND e.facility_id=? AND (?::uuid IS NULL OR e.patient_ref=?::uuid) AND e.release_reason='ASSIGNED_IN_ERROR' AND e.released_at>? ORDER BY b.source_kind,b.source_ref,r.admitted_at",
   (rs,i)->new InError(rs.getString(1),rs.getObject(2,UUID.class),rs.getObject(3,UUID.class),rs.getTimestamp(4).toInstant(),rs.getTimestamp(5).toInstant(),rs.getBoolean(6),rs.getString(7),rs.getString(8),
    rs.getTimestamp(9)==null?null:rs.getTimestamp(9).toInstant(),rs.getObject(10,UUID.class)),
   zone.getId(),zone.getId(),a.cell(),a.facility(),patient,patient,Timestamp.from(now.minus(RELEASED_LOOKBACK))));
  int added=0;
  for(InError x:found)if(core.scoped(a,()->{
   boolean[] again={false};
   // Taken back and charged again together, or neither; one that fails is tried again by the next run and holds nobody else back.
   try{core.nested(()->again[0]=takeBackError(a,x,zone));}
   catch(RuntimeException e){LOG.error("m19 bed given in error not taken back: {}",e.getClass().getSimpleName());return false;}
   return again[0];
  }))added++;
  return added;
 }
 /** True when the day was charged again, on the stay in the right ward. */
 private boolean takeBackError(OperationWorkflow.Actor a,InError x,ZoneId zone){
  if(!cancelled.apply(a.cell(),a.facility(),x.kind(),new CancelledServices.Cancelled(x.ref(),x.ended()))||x.covered()||x.from()==null)return false;
  return capture.record(a.cell(),a.facility(),new ChargeCaptureService.Item("BED_DAY",free(a,x.ref()),x.wardCode(),"Bed day "+x.wardName()+" "+LocalDate.ofInstant(x.at(),zone),x.patient(),x.encounter(),java.math.BigDecimal.ONE,x.from()));
 }
 /** The reference a bed day is stored under: its own, or the next one after each charge of that day that was taken back. */
 private UUID free(OperationWorkflow.Actor a,UUID ref){
  return core.scoped(a,()->{
   UUID r=ref;
   while(Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_billable_items WHERE cell_id=? AND facility_id=? AND source_kind='BED_DAY' AND source_ref=? AND service_cancelled_at IS NOT NULL)",Boolean.class,a.cell(),a.facility(),r)))r=BedDays.again(r);
   return r;
  });
 }
 /** A bed day is already recorded for this admission, so its minimum day is not due again. */
 private boolean hasBedDay(OperationWorkflow.Actor a,UUID encounter){
  return core.scoped(a,()->Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_billable_items WHERE cell_id=? AND facility_id=? AND source_kind='BED_DAY' AND encounter_ref=? AND service_cancelled_at IS NULL)",Boolean.class,a.cell(),a.facility(),encounter)));
 }
 /** POST folios/census-accrue: the census of every admitted patient now. The new bed days are priced at once where the tariff covers them. */
 public Map<String,Object> censusAccrue(Cmd c){
  OperationWorkflow.Actor a=c.actor();a.require("m19:capture");
  ZoneId zone=zone(a);Instant from=floor.get();
  Map<String,Object> r=core.command(c,BillingCore.fingerprint("folio.census"),()->{
   int n=accrue(a,null,null,zone,from);
   core.event(c,"FOLIO_CENSUS",c.id(),"ACCRUED",null,null,"m19.folio.census_accrued",Map.of("accruedCount",n));
   LocalDate today=LocalDate.ofInstant(clock.instant(),zone);
   return Map.of("batch",today.getYear()*10000L+today.getMonthValue()*100L+today.getDayOfMonth(),"accruedCount",n);
  });
  priceNow(a);
  return r;
 }
 /** POST folios/{id}/bed-accrual: the bed days due for this folio's patient now (never more than one per day). */
 public Map<String,Object> bedAccrual(Cmd c,UUID accountId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:capture");
  raw=raw==null?Map.of():raw;
  // The screen sends one day; a bed day is never accrued by a typed count, only by the census rule.
  Body b=Body.of(raw,"quantity");
  if(raw.get("quantity")!=null)b.integer("quantity",1,1);
  ZoneId zone=zone(a);Instant from=floor.get();
  Map<String,Object> r=core.command(c,BillingCore.fingerprint("folio.bed_accrual","id",accountId),()->{
   Map<String,Object> acc=openAccount(a,accountId);
   UUID patient=(UUID)acc.get("patient_ref");
   if(!Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_inpatient_stays WHERE cell_id=? AND facility_id=? AND patient_ref=? AND release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR')",
     Boolean.class,a.cell(),a.facility(),patient)))throw BillingException.conflict("patient_not_admitted");
   int n=accrue(a,patient,null,zone,from);
   core.event(c,"ACCOUNT",accountId,"BED_DAYS_ACCRUED",null,null,null,Map.of("accruedCount",n));
   return Map.of("accountId",accountId.toString(),"accruedCount",n);
  });
  priceNow(a);
  return r;
 }
 /** For the ward service (GET clearance/encounters): the bed days due until now are counted and priced first, so the last day is never forgotten,
  *  nor the minimum day of a stay shorter than one census. An unpaid patient at night: {@code wardMayRelease} says that the ward may let them leave with a reason. */
 public Map<String,Object> dischargeAnswer(OperationWorkflow.Actor a,UUID encounter,UUID patient){
  a.require("m19:clearance_read");
  OperationWorkflow.Actor census=ChargeCaptureService.principal(a.cell(),a.facility());
  // Without a time zone the hospital's days are not known: the worker says so in its log, and the bill as it stands is answered.
  Optional<ZoneId> zone=zones.apply(a.cell(),a.facility());
  zone.ifPresent(z->{if(accrue(census,patient,encounter,z,floor.get())>0)priceNow(census);});
  Map<String,Object> answer=new LinkedHashMap<>(discharges.encounter(a,encounter,patient));
  // Without a time zone nobody knows whether it is night: the bed waits as by day.
  if(Boolean.FALSE.equals(answer.get("cleared"))&&zone.isPresent()){
   int hour=clock.instant().atZone(zone.get()).getHour();
   answer.putAll(core.scoped(a,()->{
    int from=(int)numberSetting(core,a,"discharge_night_release_from_hour"),until=(int)numberSetting(core,a,"discharge_night_release_until_hour");
    // Switched off: nothing is sent, and without the hours the ward's database refuses a night release (clinical V1397).
    if(numberSetting(core,a,"discharge_night_release")!=1||!night(hour,from,until))return Map.<String,Object>of();
    return discharges.nightAnswer(a,encounter,patient,Map.of("hour",hour,"fromHour",from,"untilHour",until));
   }));
  }
  return answer;
 }
 /** The days a list is asked for (first and last, or one alone), as moments of the hospital's clock; null when no day is given. At most a year at once. */
 DischargeClearance.Period hospitalDays(OperationWorkflow.Actor a,String from,String to){
  if(from==null&&to==null)return null;
  LocalDate first,last;
  try{first=LocalDate.parse(from==null?to:from);last=LocalDate.parse(to==null?from:to);}catch(java.time.format.DateTimeParseException e){throw BillingException.bad("invalid_date");}
  if(last.isBefore(first)||first.plusYears(1).isBefore(last))throw BillingException.bad("invalid_date");
  ZoneId z=zone(a);
  return new DischargeClearance.Period(first.atStartOfDay(z).toInstant(),last.plusDays(1).atStartOfDay(z).toInstant());
 }
 /** from until until, over midnight when from is the later hour; the same hour twice means never. */
 static boolean night(int hour,int from,int until){return from<until?hour>=from&&hour<until:from>until&&(hour>=from||hour<until);}
 /** Prices the waiting services now (the same pass the capture worker runs); a service that cannot be priced stays on the unpriced list. */
 private void priceNow(OperationWorkflow.Actor a){
  try{capture.price(a.cell(),a.facility(),200);}catch(RuntimeException ignored){/* the capture worker retries; nothing is lost */}
 }
 /** The account row, refused when it does not exist or is closed. Read without a lock. */
 private Map<String,Object> openAccount(OperationWorkflow.Actor a,UUID accountId){
  List<Map<String,Object>> r=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND account_id=?",a.cell(),a.facility(),accountId);
  if(r.isEmpty())throw BillingException.notFound("not_found");
  if(!"OPEN".equals(r.getFirst().get("status")))throw BillingException.conflict("account_closed");
  return r.getFirst();
 }

 // ------------------------------------------------------------------ the folio
 private static final String METRICS="SELECT "+
  "(SELECT COALESCE(sum(net_minor+tax_minor),0) FROM medicuria_operations.m19_charges WHERE cell_id=? AND facility_id=? AND account_id=? AND status IN('CALCULATED','POSTED')) AS wip,"+
  "(SELECT count(*) FROM medicuria_operations.m19_charges WHERE cell_id=? AND facility_id=? AND account_id=? AND status IN('CALCULATED','POSTED')) AS wip_count,"+
  "(SELECT COALESCE(sum(total_minor-paid_minor-payer_allocated_minor-credited_minor),0) FROM medicuria_operations.m19_invoices WHERE cell_id=? AND facility_id=? AND account_id=? AND status='ISSUED') AS due,"+
  "(SELECT COALESCE(sum(payer_allocated_minor),0) FROM medicuria_operations.m19_invoices WHERE cell_id=? AND facility_id=? AND account_id=? AND status IN('ISSUED','SETTLED')) AS insured,"+
  "(SELECT COALESCE(sum(total_minor),0) FROM medicuria_operations.m19_invoices WHERE cell_id=? AND facility_id=? AND account_id=? AND status<>'CANCELLED') AS invoiced,"+
  "(SELECT COALESCE(sum(amount_minor-applied_minor-refunded_minor),0) FROM medicuria_operations.m19_folio_deposits WHERE cell_id=? AND facility_id=? AND account_id=?) AS held,"+
  // the patient's draft invoice: no longer unbilled, not issued yet, still owed
  "(SELECT COALESCE(sum(total_minor),0) FROM medicuria_operations.m19_invoices WHERE cell_id=? AND facility_id=? AND account_id=? AND status='DRAFT' AND bill_to_payer_ref IS NULL) AS drafted";
 /** GET folios/{id}, with the line that says who opened the account (V1392). */
 public Map<String,Object> openedFolio(OperationWorkflow.Actor a,UUID accountId){
  return core.scoped(a,()->{var f=folio(a,accountId);core.opened(a,"ACCOUNT",accountId,f.get("patientRef"));return f;});
 }
 /** The account, its charges and invoices, with the running debt, deposits and the patient's bed. */
 public Map<String,Object> folio(OperationWorkflow.Actor a,UUID accountId){
  a.require("m19:read");
  Map<String,Object> out=new LinkedHashMap<>(billing.accountDetail(a,accountId));
  return core.scoped(a,()->{
   Object[] args=new Object[21];
   for(int i=0;i<7;i++){args[i*3]=a.cell();args[i*3+1]=a.facility();args[i*3+2]=accountId;}
   Map<String,Object> x=core.jdbc.queryForMap(METRICS,args);
   long wip=n(x.get("wip")),due=n(x.get("due")),held=n(x.get("held")),drafted=n(x.get("drafted"));
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("unbilledWipMinor",wip);m.put("unbilledCount",n(x.get("wip_count")));m.put("billedDueMinor",due);m.put("draftedMinor",drafted);m.put("outstandingDebtMinor",wip+due+drafted);
   m.put("insuredMinor",n(x.get("insured")));m.put("grossCareMinor",wip+n(x.get("invoiced")));m.put("depositsHeldMinor",held);
   m.put("netPayableMinor",Math.max(0,wip+due+drafted-held));m.put("cleared",wip+due+drafted==0);
   out.put("metrics",m);
   UUID patient=(UUID)out.get("patient_ref");Object enc=out.get("encounter_ref");
   List<Map<String,Object>> bed=core.jdbc.queryForList("SELECT ward_code AS \"wardCode\",ward_name AS \"wardName\",bed_code AS bed,COALESCE(acuity,'') AS acuity,admitted_at AS \"admittedAt\","+
    "expected_discharge AS \"expectedDischarge\",encounter_ref AS \"encounterRef\" FROM medicuria_operations.m19_inpatient_stays WHERE cell_id=? AND facility_id=? AND patient_ref=? AND released_at IS NULL "+
    "AND (?::uuid IS NULL OR encounter_ref=?::uuid) ORDER BY admitted_at DESC LIMIT 1",a.cell(),a.facility(),patient,enc,enc);
   out.put("bedInfo",bed.isEmpty()?null:bed.getFirst());
   out.put("deposits",core.jdbc.queryForList(DEPOSIT_SQL+"WHERE d.cell_id=? AND d.facility_id=? AND d.account_id=? ORDER BY d.issued_at DESC",a.actor(),a.cell(),a.facility(),accountId));
   List<String> name=core.jdbc.queryForList("SELECT display_name FROM medicuria_operations.m19_patient_labels WHERE cell_id=? AND facility_id=? AND patient_ref=?",String.class,a.cell(),a.facility(),patient);
   if(!name.isEmpty()){
    out.put("patientName",name.getFirst());
    core.event(new Cmd(a,UUID.randomUUID()),"PATIENT_LABELS",a.facility(),"DISCLOSED",null,null,null,Map.of("list","FOLIO","patients",List.of(patient.toString())));
   }
   return out;
  });
 }
 private static long n(Object o){return o==null?0:((Number)o).longValue();}

 // ------------------------------------------------------------------ patient debt, with admission state (worklists/patient-debt)
 /**
  * Every account of the list, worked out once. The sums are taken over the open charges, invoices and deposits of the hospital in one pass each, never
  * account by account. {@code keep}: the accounts of the kind asked for. Parameters: cell and facility, four times.
  */
 private static String debts(String keep){
  return "WITH w AS (SELECT x.account_id,sum(x.net_minor+x.tax_minor) AS wip FROM medicuria_operations.m19_charges x WHERE x.cell_id=? AND x.facility_id=? AND x.status IN('CALCULATED','POSTED') GROUP BY x.account_id),"+
  "i AS (SELECT x.account_id,sum(x.total_minor-x.paid_minor-x.payer_allocated_minor-x.credited_minor) FILTER(WHERE x.status='ISSUED') AS due,sum(x.total_minor) FILTER(WHERE x.status='DRAFT') AS drafted "+
  "FROM medicuria_operations.m19_invoices x WHERE x.cell_id=? AND x.facility_id=? AND (x.status='ISSUED' OR (x.status='DRAFT' AND x.bill_to_payer_ref IS NULL)) GROUP BY x.account_id),"+
  "h AS (SELECT x.account_id,sum(x.amount_minor-x.applied_minor-x.refunded_minor) AS held FROM medicuria_operations.m19_folio_deposits x WHERE x.cell_id=? AND x.facility_id=? GROUP BY x.account_id),"+
  "d AS (SELECT a.cell_id,a.facility_id,a.account_id,a.patient_ref,a.encounter_ref,a.currency,a.created_at,COALESCE(w.wip,0) AS wip,COALESCE(i.due,0) AS due,COALESCE(i.drafted,0) AS drafted,COALESCE(h.held,0) AS held "+
  "FROM medicuria_operations.m19_accounts a LEFT JOIN w ON w.account_id=a.account_id LEFT JOIN i ON i.account_id=a.account_id LEFT JOIN h ON h.account_id=a.account_id "+
  "WHERE a.cell_id=? AND a.facility_id=? AND a.account_kind='PATIENT' AND a.status='OPEN'),"+
  "found AS MATERIALIZED (SELECT d.*,d.wip+d.due+d.drafted AS debt,GREATEST(d.wip+d.due+d.drafted-d.held,0) AS net,st.* FROM d "+
  "LEFT JOIN LATERAL (SELECT s.encounter_ref AS stay_encounter,s.discharge_signed_at,s.ward_code,s.ward_name,s.bed_code,s.expected_discharge,s.admitted_at FROM medicuria_operations.m19_inpatient_stays s WHERE s.cell_id=d.cell_id AND s.facility_id=d.facility_id "+
  "AND s.patient_ref=d.patient_ref AND s.released_at IS NULL AND (d.encounter_ref IS NULL OR s.encounter_ref=d.encounter_ref) ORDER BY s.admitted_at DESC LIMIT 1) st ON true"+keep+") ";
 }
 /**
  * What each OPEN account of a patient owes (a counter sale is no patient's debt, V1900): charges not yet invoiced ("unbilled"), the patient share still due on ISSUED invoices ("billed due"), a draft not issued yet ("drafted"), deposits held
  * and the net payable, with the bed of an admitted patient. {@code kind}: ALL, UNCLEARED (something owed) or INPATIENTS (in a bed now). The summary
  * covers the whole list; money totals are given only when every account is in one currency (no conversion).
  */
 public Map<String,Object> patientDebt(OperationWorkflow.Actor a,String kind,int offset,int limit){
  a.require("m19:read");
  if(!Set.of("ALL","UNCLEARED","INPATIENTS").contains(kind))throw BillingException.bad("invalid_kind");
  if(offset<0||limit<1||limit>200)throw BillingException.bad("invalid_limit");
  LocalDate today=zones.apply(a.cell(),a.facility()).map(z->LocalDate.ofInstant(clock.instant(),z)).orElse(LocalDate.ofInstant(clock.instant(),ZoneOffset.UTC));
  String found=debts(switch(kind){case "UNCLEARED"->" WHERE d.wip+d.due+d.drafted>0";case "INPATIENTS"->" WHERE st.ward_code IS NOT NULL";default->"";});
  return core.scoped(a,()->{
   // One pass: the summary of the whole list comes on every row of the page; an empty page is one row without an account.
   List<Map<String,Object>> items=new ArrayList<>(core.jdbc.queryForList(found+",n AS (SELECT count(*) AS n_total,count(*) FILTER(WHERE ward_code IS NOT NULL) AS n_admitted,"+
    "count(*) FILTER(WHERE ward_code IS NOT NULL AND debt>0) AS n_unclear,count(DISTINCT currency) AS n_currencies,min(currency) AS n_currency,"+
    "COALESCE(sum(wip),0) AS n_wip,COALESCE(sum(due),0) AS n_due,COALESCE(sum(held),0) AS n_held,COALESCE(sum(drafted),0) AS n_drafted,count(*) FILTER(WHERE debt>0) AS n_owing,COALESCE(sum(net),0) AS n_net FROM found),"+
    "page AS (SELECT * FROM found ORDER BY (ward_code IS NULL),debt DESC,created_at,account_id LIMIT ? OFFSET ?) "+
    "SELECT n.*,p.account_id AS \"accountId\",p.patient_ref AS \"patientRef\",l.display_name AS \"patientName\",p.encounter_ref AS \"encounterRef\",p.currency,"+
    "p.created_at AS \"openedAt\",p.wip AS \"unbilledWipMinor\",p.due AS \"billedDueMinor\",p.drafted AS \"draftedMinor\",p.debt AS \"outstandingDebtMinor\",p.held AS \"depositsHeldMinor\","+
    "p.net AS \"netPayableMinor\",(p.debt=0) AS cleared,(p.ward_code IS NOT NULL) AS \"isAdmitted\",p.ward_code AS \"wardCode\",p.ward_name AS \"wardName\","+
    "p.bed_code AS \"bedCode\",p.admitted_at AS \"admittedAt\",(p.expected_discharge IS NOT NULL AND p.expected_discharge<=?) AS \"dischargeProposed\",p.stay_encounter AS \"stayEncounterRef\",p.discharge_signed_at AS \"dischargeSignedAt\","+
    "lc.description AS \"latestCareLabel\",lc.created_at AS \"latestCareAt\" FROM n LEFT JOIN page p ON true "+
    "LEFT JOIN LATERAL (SELECT c.description,c.created_at FROM medicuria_operations.m19_charges c WHERE c.cell_id=p.cell_id AND c.facility_id=p.facility_id AND c.account_id=p.account_id ORDER BY c.created_at DESC LIMIT 1) lc ON true "+
    "LEFT JOIN medicuria_operations.m19_patient_labels l ON l.cell_id=p.cell_id AND l.facility_id=p.facility_id AND l.patient_ref=p.patient_ref "+
    "ORDER BY (p.ward_code IS NULL),p.debt DESC,p.created_at,p.account_id",
    a.cell(),a.facility(),a.cell(),a.facility(),a.cell(),a.facility(),a.cell(),a.facility(),limit,offset,java.sql.Date.valueOf(today)));
   Map<String,Object> s=new HashMap<>();
   for(String k:List.of("total","admitted","unclear","currencies","currency","wip","due","held","drafted","owing","net")){s.put(k,items.getFirst().get("n_"+k));for(var x:items)x.remove("n_"+k);}
   items.removeIf(x->x.get("accountId")==null);
   boolean one=n(s.get("currencies"))<=1;
   Map<String,Object> summary=new LinkedHashMap<>();
   summary.put("admittedCount",n(s.get("admitted")));summary.put("unclearInpatientCount",n(s.get("unclear")));summary.put("singleCurrency",one);
   summary.put("totalWipMinor",one?n(s.get("wip")):null);summary.put("totalBilledDueMinor",one?n(s.get("due")):null);
   summary.put("totalDepositsHeldMinor",one?n(s.get("held")):null);summary.put("totalNetOutstandingMinor",one?n(s.get("net")):null);
   // Before deposits: the sum of outstandingDebtMinor over the whole list, the figure of the reports and of both finance homes.
   summary.put("totalDraftedMinor",one?n(s.get("drafted")):null);summary.put("totalOutstandingMinor",one?n(s.get("wip"))+n(s.get("due"))+n(s.get("drafted")):null);
   summary.put("owingCount",n(s.get("owing")));
   // An admitted patient's row says whether the bed may be freed, with the very answer the ward service gets (V1325).
   Map<String,DischargeClearance.Answer> asked=new HashMap<>();
   for(Map<String,Object> row:items)if(row.get("stayEncounterRef") instanceof UUID stay){
    UUID patient=(UUID)row.get("patientRef");
    DischargeClearance.Answer x=asked.computeIfAbsent(stay+"|"+patient,k->discharges.answer(a,stay,patient));
    row.put("dischargeState",x.state());row.put("dischargeCleared",x.cleared());
   }
   // Reading patient names is a disclosure: recorded with who read the list and the patients shown (same rule as the other cashier lists).
   List<String> named=items.stream().filter(x->x.get("patientName")!=null).map(x->x.get("patientRef").toString()).distinct().sorted().toList();
   if(!named.isEmpty())core.event(new Cmd(a,UUID.randomUUID()),"PATIENT_LABELS",a.facility(),"DISCLOSED",null,null,null,Map.of("list","PATIENT_DEBT","patients",named));
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("total",n(s.get("total")));out.put("offset",offset);out.put("currency",one&&s.get("currency")!=null?s.get("currency").toString().trim():"");
   out.put("summary",summary);out.put("items",items);
   return out;
  });
 }

 // ------------------------------------------------------------------ deposits
 private static final String DEPOSIT_SQL="SELECT d.deposit_id AS \"depositId\",d.account_id AS \"accountId\",d.receipt_number AS \"receiptNumber\",d.tender_code AS \"tenderCode\","+
  "d.amount_minor AS \"amountMinor\",d.applied_minor AS \"appliedMinor\",d.refunded_minor AS \"refundedMinor\","+
  // what can still be applied or refunded: an open refund request already promises its amount (V511)
  "d.amount_minor-d.applied_minor-d.refunded_minor-COALESCE((SELECT sum(r.amount_minor) FROM medicuria_operations.m19_deposit_refunds r WHERE r.cell_id=d.cell_id AND r.facility_id=d.facility_id "+
  "AND r.deposit_id=d.deposit_id AND r.status IN('REQUESTED','APPROVED')),0) AS \"availableMinor\",d.currency,d.external_ref AS \"externalRef\",d.note,d.issued_at AS \"issuedAt\",(d.received_by=?) AS \"receivedByMe\","+
  // the same meaning as on a payment: false = a transfer a second person has not checked yet (V1320)
  DepositService.VERIFIED+" AS \"verified\" "+
  "FROM medicuria_operations.m19_folio_deposits d ";
 /** POST folios/{id}/deposits: an advance deposit on an open folio. */
 public Map<String,Object> collectDeposit(Cmd c,UUID accountId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cashier");
  Body b=Body.of(raw,"amountMinor","tenderCode","externalRef","note","businessKey");
  long amount=b.minor("amountMinor");String tender=b.code("tenderCode");String ext=b.optText("externalRef",120);String note=b.optText("note",240);String key=b.optText("businessKey",120);
  if(amount<=0)throw BillingException.bad("invalid_amountMinor");
  return core.command(c,BillingCore.fingerprint("folio.deposit","id",accountId,"body",new TreeMap<>(raw)),()->{
   // V1324: the same intention sent again (a lost answer, a page loaded again) gets the deposit already recorded, never a second one.
   if(key!=null){
    List<Map<String,Object>> had=core.jdbc.queryForList("SELECT deposit_id,account_id,tender_code,amount_minor,received_by FROM medicuria_operations.m19_folio_deposits WHERE cell_id=? AND facility_id=? AND business_key=?",a.cell(),a.facility(),key);
    if(!had.isEmpty()){
     Map<String,Object> h=had.getFirst();
     if(!accountId.equals(h.get("account_id"))||!tender.equals(h.get("tender_code"))||((Number)h.get("amount_minor")).longValue()!=amount||!a.actor().equals(h.get("received_by")))
      throw BillingException.conflict("idempotency_collision");
     return Map.of("deposit",core.jdbc.queryForMap(DEPOSIT_SQL+"WHERE d.cell_id=? AND d.facility_id=? AND d.deposit_id=?",a.actor(),a.cell(),a.facility(),h.get("deposit_id")));
    }
   }
   Map<String,Object> acc=openAccount(a,accountId);
   String currency=acc.get("currency").toString().trim();
   List<Map<String,Object>> tt=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_tender_types WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE'",a.cell(),a.facility(),tender);
   if(tt.isEmpty())throw BillingException.notConfigured("tender_not_configured");
   Map<String,Object> t=tt.getFirst();
   // A provider-confirmed tender needs the payment flow with its provider check; a deposit does not call a provider.
   if(Boolean.TRUE.equals(t.get("requires_gateway")))throw BillingException.conflict("deposit_tender_needs_gateway");
   boolean cash="CASH".equals(t.get("kind"));
   if(!cash&&ext==null)throw BillingException.bad("invalid_externalRef");
   if(cash&&ext!=null)throw BillingException.bad("invalid_externalRef");
   core.transactionNumberFree(a,tender,ext);
   String tenderAccount=(String)t.get("ledger_account_code");
   if(!Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_ledger_accounts WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE')",Boolean.class,a.cell(),a.facility(),tenderAccount)))
    throw BillingException.notConfigured("ledger_account_not_active");
   String depositsAccount=core.systemAccount(a,"PATIENT_DEPOSITS");
   UUID shift=null;
   if(cash){
    List<Map<String,Object>> s=core.jdbc.queryForList("SELECT shift_id,currency FROM medicuria_operations.m19_shifts WHERE cell_id=? AND facility_id=? AND cashier_id=? AND status='OPEN' FOR SHARE",a.cell(),a.facility(),a.actor());
    if(s.isEmpty())throw BillingException.conflict("open_shift_required");
    if(!currency.equals(s.getFirst().get("currency").toString().trim()))throw BillingException.conflict("shift_currency_mismatch");
    shift=(UUID)s.getFirst().get("shift_id");
   }
   UUID id=UUID.randomUUID();
   UUID journal=core.post(a,"DEPOSIT","DEPOSIT",id,currency,null,List.of(new Line(tenderAccount,amount,0),new Line(depositsAccount,0,amount)));
   long receipt=core.nextNumber(a,"DEPOSIT");
   try{
    core.jdbc.update("INSERT INTO medicuria_operations.m19_folio_deposits(cell_id,facility_id,deposit_id,account_id,receipt_number,tender_code,amount_minor,currency,shift_id,external_ref,note,journal_id,received_by,business_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
     a.cell(),a.facility(),id,accountId,receipt,tender,amount,currency,shift,ext,note,journal,a.actor(),key);
   }catch(org.springframework.dao.DuplicateKeyException e){throw BillingException.conflict("idempotency_collision");}   // both sent at once: the first one is kept
   core.event(c,"DEPOSIT",id,"RECORDED",null,"HELD","m19.deposit.recorded",Map.of("accountId",accountId.toString(),"amountMinor",amount,"currency",currency,"tender",tender));
   Map<String,Object> dep=core.jdbc.queryForMap(DEPOSIT_SQL+"WHERE d.cell_id=? AND d.facility_id=? AND d.deposit_id=?",a.actor(),a.cell(),a.facility(),id);
   return Map.of("deposit",dep);
  });
 }
 /** GET deposits: recorded deposits, newest first, with the patient's name. */
 public Map<String,Object> deposits(OperationWorkflow.Actor a,int offset,int limit){return deposits(a,null,offset,limit);}
 /** The same list; {@code q} finds a receipt number, an outside reference or the patient's name, and total then counts what was found. */
 public Map<String,Object> deposits(OperationWorkflow.Actor a,String q,int offset,int limit){
  a.require("m19:read");BillingService.page(offset,limit);String find=BillingService.search(q);
  String found="AND (?::text IS NULL OR strpos(lower(concat_ws(' ',d.receipt_number,d.external_ref)),?)>0 OR EXISTS(SELECT 1 FROM medicuria_operations.m19_accounts a WHERE a.cell_id=d.cell_id AND a.facility_id=d.facility_id AND a.account_id=d.account_id AND "+BillingService.PATIENT_NAMED+")) ";
  return core.scoped(a,()->{
   long total=core.jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m19_folio_deposits d WHERE d.cell_id=? AND d.facility_id=? "+found,Long.class,a.cell(),a.facility(),find,find,find);
   List<Map<String,Object>> items=core.jdbc.queryForList(DEPOSIT_SQL.replace("FROM medicuria_operations.m19_folio_deposits d ",",ac.patient_ref AS \"patientRef\",l.display_name AS \"patientName\" FROM medicuria_operations.m19_folio_deposits d "+
    "JOIN medicuria_operations.m19_accounts ac ON ac.cell_id=d.cell_id AND ac.facility_id=d.facility_id AND ac.account_id=d.account_id "+
    "LEFT JOIN medicuria_operations.m19_patient_labels l ON l.cell_id=ac.cell_id AND l.facility_id=ac.facility_id AND l.patient_ref=ac.patient_ref ")+
    "WHERE d.cell_id=? AND d.facility_id=? "+found+"ORDER BY d.issued_at DESC,d.deposit_id LIMIT ? OFFSET ?",a.actor(),a.cell(),a.facility(),find,find,find,limit,offset);
   List<String> named=items.stream().filter(x->x.get("patientName")!=null).map(x->x.get("patientRef").toString()).distinct().sorted().toList();
   if(!named.isEmpty())core.event(new Cmd(a,UUID.randomUUID()),"PATIENT_LABELS",a.facility(),"DISCLOSED",null,null,null,Map.of("list","DEPOSITS","patients",named));
   return Map.of("total",total,"offset",offset,"items",items);
  });
 }

 // ------------------------------------------------------------------ interim bill
 /**
  * POST folios/{id}/interim-bill: the folio's calculated charges are posted and put on one DRAFT invoice, in one transaction. A charge waiting for a
  * discount decision stays on the folio. Issuing the invoice is still a second person's step (m19:issue); this never issues it.
  */
 public Map<String,Object> interimBill(Cmd c,UUID accountId){return interimBill(c,accountId,Map.of());}
 /**
  * The same bill, with an optional payer and due date. Refused while the account already has a draft. The person also needs the right to post
  * charges, because each charge is posted by the ordinary command.
  */
 public Map<String,Object> interimBill(Cmd c,UUID accountId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:invoice");
  Body b=Body.of(raw,"billToPayerRef","dueDate");
  UUID billTo=b.optUuid("billToPayerRef");
  java.sql.Date due=null;
  String dueText=b.optText("dueDate",10);
  if(dueText!=null){try{due=java.sql.Date.valueOf(dueText);}catch(RuntimeException e){throw BillingException.bad("invalid_interim_bill");}}
  final UUID billToF=billTo;final java.sql.Date dueF=due;
  Map<String,Object> r=core.command(c,BillingCore.fingerprint("folio.interim","id",accountId,"billTo",billToF,"due",dueF),()->{
   openAccount(a,accountId);
   if(Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_invoices WHERE cell_id=? AND facility_id=? AND account_id=? AND status='DRAFT')",Boolean.class,a.cell(),a.facility(),accountId)))
    throw BillingException.conflict("draft_invoice_exists");
   List<UUID> calculated=core.jdbc.queryForList("SELECT charge_id FROM medicuria_operations.m19_charges WHERE cell_id=? AND facility_id=? AND account_id=? AND status='CALCULATED' "+
    "AND discount_request_status IS DISTINCT FROM 'PENDING' ORDER BY created_at,charge_id",UUID.class,a.cell(),a.facility(),accountId);
   for(UUID ch:calculated)billing.post(new Cmd(a,derived(c.id(),"post|"+ch)),ch,Map.of());
   Map<String,Object> draft=billing.draftInvoice(new Cmd(a,derived(c.id(),"draft|"+accountId)),accountId,billToF,dueF);
   core.event(c,"ACCOUNT",accountId,"INTERIM_BILL_DRAFTED",null,null,null,Map.of("invoiceId",draft.get("invoiceId"),"postedCharges",calculated.size()));
   return Map.of("invoiceId",draft.get("invoiceId"),"postedCount",calculated.size());
  });
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("invoice",billing.invoiceDetail(a,UUID.fromString(r.get("invoiceId").toString())));
  out.put("postedCount",r.get("postedCount"));
  return out;
 }

 // ------------------------------------------------------------------ direct payment (no invoice yet)
 /**
  * Direct payment, as drawn on the Cashier desk ("Other payment") and in the undrawn manual-payment form: money received
  * from a patient before any invoice exists for it. There is no invoice to settle, so the money is an advance deposit
  * (Dr tender account / Cr PATIENT_DEPOSITS 4191, the V500 deposit path with its own gap-free receipt) on the patient's
  * open account in that currency (opened here when the patient has none). It is applied to a bill later by the ordinary
  * deposit application, never by editing this record. The charge code and category of the form describe what the money is
  * for; they create no charge, because a price is only ever the governed tariff's, never a typed amount.
  */
 public Map<String,Object> directPayment(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:cashier");
  Body b=Body.of(raw,"patientRef","currency","amountMinor","tenderCode","chargeCode","sourceKind","description","receivedMinor","externalRef","businessKey");
  UUID patient=b.uuid("patientRef");String cur=b.currency("currency");long amount=b.minor("amountMinor");
  String tender=b.code("tenderCode");String ext=b.optText("externalRef",120);String desc=b.text("description",240);
  b.optCode("chargeCode");b.optCode("sourceKind");b.optMinor("receivedMinor");String key=b.optText("businessKey",120);
  if(amount<=0)throw BillingException.bad("invalid_amountMinor");
  return core.command(c,BillingCore.fingerprint("payment.direct","body",new TreeMap<>(raw)),()->{
   if(!Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_currencies WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE')",Boolean.class,a.cell(),a.facility(),cur)))
    throw BillingException.notConfigured("currency_not_configured");
   UUID accountId;
   List<UUID> open=core.jdbc.queryForList("SELECT account_id FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND patient_ref=? AND currency=? AND status='OPEN' "+
     // The money goes where it is owed: the account with something to pay, then the admission the patient is in, then the newest.
     "ORDER BY (EXISTS(SELECT 1 FROM medicuria_operations.m19_invoices i WHERE i.cell_id=m19_accounts.cell_id AND i.facility_id=m19_accounts.facility_id AND i.account_id=m19_accounts.account_id AND i.status IN('DRAFT','ISSUED') AND i.total_minor-i.paid_minor-i.payer_allocated_minor-i.credited_minor>0) "+
     "OR EXISTS(SELECT 1 FROM medicuria_operations.m19_charges c WHERE c.cell_id=m19_accounts.cell_id AND c.facility_id=m19_accounts.facility_id AND c.account_id=m19_accounts.account_id AND c.status IN('CALCULATED','POSTED'))) DESC,"+
     "EXISTS(SELECT 1 FROM medicuria_operations.m19_inpatient_stays s WHERE s.cell_id=m19_accounts.cell_id AND s.facility_id=m19_accounts.facility_id AND s.encounter_ref=m19_accounts.encounter_ref AND s.released_at IS NULL) DESC,created_at DESC,account_id",
    UUID.class,a.cell(),a.facility(),patient,cur);
   if(!open.isEmpty())accountId=open.getFirst();
   else{
    accountId=UUID.randomUUID();
    try{
     core.jdbc.update("INSERT INTO medicuria_operations.m19_accounts(cell_id,facility_id,account_id,patient_ref,currency,created_by) VALUES(?,?,?,?,?,?)",
      a.cell(),a.facility(),accountId,patient,cur,a.actor());
     core.event(c,"ACCOUNT",accountId,"OPENED",null,"OPEN",null,Map.of("currency",cur,"source","direct_payment"));
     billing.clearance.recalculate(c,accountId);
    }catch(org.springframework.dao.DuplicateKeyException e){
     List<UUID> again=core.jdbc.queryForList("SELECT account_id FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND patient_ref=? AND currency=? AND status='OPEN'",
      UUID.class,a.cell(),a.facility(),patient,cur);
     if(again.isEmpty())throw BillingException.conflict("account_already_open");
     accountId=again.getFirst();
    }
   }
   Map<String,Object> depBody=new LinkedHashMap<>(Map.of("amountMinor",amount,"tenderCode",tender,"note",desc));
   if(ext!=null)depBody.put("externalRef",ext);
   if(key!=null)depBody.put("businessKey",key);   // recorded once per intention (V1324)
   Map<String,Object> dep=collectDeposit(new Cmd(a,derived(c.id(),"direct-deposit")),accountId,depBody);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("accountId",accountId.toString());out.put("patientRef",patient.toString());
   out.put("deposit",dep.get("deposit"));
   return out;
  });
 }

}
