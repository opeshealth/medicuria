package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;
import org.medicuria.pharmacy.StatisticsReport.Refusal;

/**
 * Hospital statistician figures against PostgreSQL as the restricted runtime role with FORCE RLS. SYNTHETIC data only; the M08 authority is the labelled TEST DOUBLE of
 * PharmacyPgIntegrationTest. The ledger is append-only and stamped by the database clock, so the periods here are "today onwards" and the cutoff is moved forward instead.
 */
@SpringBootTest(classes={Db.class,SecondPersonService.class,ConfigService.class,StockService.class,DispenseService.class,ExceptionService.class,StatisticsService.class,PharmacyPgIntegrationTest.Cfg.class},
 webEnvironment=SpringBootTest.WebEnvironment.NONE,properties={"medicuria.pharmacy.db-runtime-role=medicuria_pharmacy_runtime","medicuria.pharmacy.facility-zone=UTC"})
class StatisticsPgIntegrationTest {
 static final PgFixture.GateEnv ENV=PharmacyPgIntegrationTest.ENV;
 static final String UNIT="SYN-UNIT",LOC="SYN-LOC",A="SYN-PROD-A",B="SYN-PROD-B",P="pharmacy.";

 @Autowired ConfigService config;@Autowired StockService stock;@Autowired DispenseService dispense;@Autowired StatisticsService statistics;

 UUID cell,fac;Actor maker,checker,pharm,second,feed,statistician;
 LocalDate today;

 Actor actor(Set<String> grants){return new Actor(UUID.randomUUID(),cell,fac,grants);}
 @BeforeAll static void schema()throws Exception{assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));PgFixture.applySchema();}
 @BeforeEach void scope(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));
  ENV.values.clear();ENV.enable();PharmacyPgIntegrationTest.NOW.set(null);
  cell=UUID.randomUUID();fac=UUID.randomUUID();today=LocalDate.now(ZoneOffset.UTC);
  maker=actor(Perm.ALL);checker=actor(Perm.ALL);pharm=actor(Perm.ALL);second=actor(Perm.ALL);feed=actor(Set.of(Perm.FEED));
  statistician=actor(Set.of(Perm.STATISTICS_READ));
 }
 @AfterEach void clock(){PharmacyPgIntegrationTest.NOW.set(null);}

 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static UUID id(Reply r,String key){return UUID.fromString(((Map<String,Object>)r.body()).get(key).toString());}
 void active(String kind,String key,Map<String,Object> b){
  UUID c=id(config.propose(maker,k(),kind,new ConfigService.Propose(key,b,"synthetic test citation")),"configId");
  config.review(checker,k(),c,new ConfigService.Review(true,null));
 }
 void configure(){
  for(String product:List.of(A,B))active("PRODUCT_CONTROL",product,Map.of("controlled",false,"witnessRequired",false,"maxDispenseQuantity","100","unit",UNIT));
  active("PREPARATION_CHECKS","DEFAULT",Map.of("codes",List.of("SYN_CHECK_A","SYN_CHECK_B")));
  active("RECIPIENT_CHECKS","DEFAULT",Map.of("codes",List.of("SYN_ID_CHECK")));
  active("MOVEMENT_REASONS","RECEIPT",Map.of("codes",List.of("SYN_RECEIPT")));
  active("MOVEMENT_REASONS","ADJUST_OUT",Map.of("codes",List.of("SYN_ADJ")));
  active("MOVEMENT_REASONS","RETURN",Map.of("codes",List.of("SYN_RETURN")));
 }
 UUID proposed(String type,UUID batch,String qty,String reason){return id(stock.proposeMovement(pharm,k(),new StockService.NewMovement(type,batch,LOC,qty,"SYN-SOURCE",reason)),"movementId");}
 void movement(String type,UUID batch,String qty,String reason){stock.decideMovement(second,k(),proposed(type,batch,qty,reason),new StockService.Decide(true,null));}
 UUID batch(String product,String no,int expiryDays,String qty){
  UUID b=id(stock.createBatch(pharm,k(),new StockService.NewBatch(product,no,today.plusDays(expiryDays).toString(),UNIT)),"batchId");
  movement("RECEIPT",b,qty,"SYN_RECEIPT");
  return b;
 }
 UUID patient;
 UUID order(String qty,String status){
  UUID o=UUID.randomUUID();patient=UUID.randomUUID();
  dispense.feedOrder(feed,k(),o,new DispenseService.OrderFeed(patient,"Synthetic Patient",1,A,qty,UNIT,"urn:synthetic:units",UNIT,"SYN_ROUTINE",status,UUID.randomUUID()));
  return o;
 }
 UUID releaseRequested(UUID o,String q){
  UUID d=id(dispense.reserve(pharm,k(),new DispenseService.Reserve(o,A,q,UNIT,LOC,null,"LOW_STOCK")),"dispenseId");
  dispense.requestRelease(pharm,k(),d);
  return d;
 }
 void handedOver(UUID o,String q){
  UUID d=releaseRequested(o,q);
  dispense.prepare(pharm,k(),d,new DispenseService.Prepare(List.of("SYN_CHECK_A","SYN_CHECK_B")));
  dispense.consume(pharm,k(),d);
  dispense.handover(pharm,k(),d,new DispenseService.Handover("SYN-RECIPIENT","SYN_ID_CHECK",q,true,null,Instant.now().toString()));
 }

 Map<String,Object> report(Actor a,LocalDate from,LocalDate to,Duration ahead){
  PharmacyPgIntegrationTest.NOW.set(Instant.now().plus(ahead));
  try{return statistics.report(a,"pharmacy",from.toString(),to.toString(),"UTC");}
  finally{PharmacyPgIntegrationTest.NOW.set(null);}
 }
 @SuppressWarnings("unchecked") static List<Map<String,Object>> rows(Map<String,Object> doc){return (List<Map<String,Object>>)doc.get("rows");}
 static String value(Map<String,Object> doc,String indicator,String...breakdown){
  Map<String,String> by=StatisticsReport.by(breakdown);
  var found=rows(doc).stream().filter(r->(P+indicator).equals(r.get("indicator"))&&by.equals(r.get("breakdown"))).toList();
  assertEquals(1,found.size(),indicator+" "+by);
  assertEquals("OBSERVED",found.getFirst().get("status"));
  return (String)found.getFirst().get("value");
 }
 @SuppressWarnings("unchecked") static long quality(Map<String,Object> doc,String key){
  return ((List<Map<String,Object>>)doc.get("quality")).stream().filter(q->(P+key).equals(q.get("key"))).mapToLong(q->(Long)q.get("count")).findFirst().orElseThrow();
 }
 static BigDecimal d(String v){return new BigDecimal(v);}
 String ledgerTotal(String product,Instant before){
  return StatisticsReport.decimal(new JdbcTemplate(PgFixture.admin()).queryForObject("SELECT COALESCE(sum(l.on_hand_delta),0) FROM medicuria_pharmacy.stock_ledger l "+
   "JOIN medicuria_pharmacy.batches b ON b.cell_id=l.cell_id AND b.facility_id=l.facility_id AND b.batch_id=l.batch_id WHERE l.facility_id=? AND b.product_code=? AND l.created_at<?",
   BigDecimal.class,fac,product,OffsetDateTime.ofInstant(before,ZoneOffset.UTC)));
 }

 /** Product A: receipts 10 + 5 + 1, handed over 3 + 2, adjusted out 1, returned 2. Product B: received 7 and adjusted out 7 the same day. */
 void scenario(){
  configure();
  batch(A,"A1",30,"10");
  UUID a2=batch(A,"A2",400,"5");
  UUID a3=batch(A,"A3",500,"1");
  stock.quarantine(pharm,k(),a3,new StockService.Hold("synthetic hold"));
  handedOver(order("3","ACTIVE"),"3");           // fully dispensed
  handedOver(order("4","ACTIVE"),"2");           // partly dispensed
  releaseRequested(order("1","ACTIVE"),"1");     // nothing handed over; left waiting for release
  order("6","CANCELLED");                        // cancelled, nothing handed over
  movement("ADJUST_OUT",a2,"1","SYN_ADJ");
  UUID back=id(stock.proposeMovement(pharm,k(),new StockService.NewMovement("RETURN",a2,LOC,"2","SYN-SOURCE","SYN_RETURN",null,"BACK_TO_STOCK","SEALED_GOOD",UUID.randomUUID(),null)),"movementId");
  stock.decideMovement(second,k(),back,new StockService.Decide(true,null));
  UUID b1=batch(B,"B1",200,"7");
  movement("ADJUST_OUT",b1,"7","SYN_ADJ");
 }

 @Test void figuresComeFromTheLedgerAndTheClosingStockIdentityHolds(){
  scenario();
  Map<String,Object> doc=report(statistician,today,today.plusDays(2),Duration.ofDays(3));
  assertEquals("pharmacy",doc.get("area"));assertEquals(today.toString(),doc.get("from"));assertEquals("UTC",doc.get("zone"));

  assertEquals("4",value(doc,"prescriptions_received"));assertEquals("4",value(doc,"prescriptions_received","product",A,"unit",UNIT));
  assertEquals("1",value(doc,"prescriptions_cancelled"));assertEquals("1",value(doc,"prescriptions_fully_dispensed"));
  assertEquals("1",value(doc,"prescriptions_partially_dispensed"));assertEquals("2",value(doc,"prescriptions_not_dispensed"));
  assertEquals("2",value(doc,"dispensing_events"));assertEquals("2",value(doc,"dispensing_events","product",A,"unit",UNIT));
  assertEquals("5",value(doc,"quantity_dispensed","product",A,"unit",UNIT));assertEquals("5",value(doc,"quantity_dispensed","unit",UNIT));
  assertEquals("1",value(doc,"returns_approved"));

  assertEquals("0",value(doc,"stock_opening","product",A,"unit",UNIT));
  assertEquals("16",value(doc,"stock_receipts","product",A,"unit",UNIT));
  assertEquals("5",value(doc,"stock_consumption","product",A,"unit",UNIT));
  assertEquals("0",value(doc,"stock_adjustments_in","product",A,"unit",UNIT));
  assertEquals("1",value(doc,"stock_adjustments_out","product",A,"unit",UNIT));
  assertEquals("1",value(doc,"stock_adjustments_out","product",A,"unit",UNIT,"category","SYN_ADJ"));
  assertEquals("7",value(doc,"stock_adjustments_out","product",B,"unit",UNIT,"category","SYN_ADJ"));
  assertEquals("2",value(doc,"stock_returns","product",A,"unit",UNIT));
  assertEquals("12",value(doc,"stock_closing","product",A,"unit",UNIT));
  assertEquals("0",value(doc,"stock_closing","product",B,"unit",UNIT));
  assertEquals("12",value(doc,"stock_closing","unit",UNIT),"one facility row per unit");
  assertTrue(rows(doc).stream().noneMatch(r->(P+"stock_closing").equals(r.get("indicator"))&&((Map<?,?>)r.get("breakdown")).isEmpty()),"quantities of different units are never added into one total");

  // the identity: closing = opening + movements, and it equals the ledger total up to the period end, read independently
  Instant end=today.plusDays(3).atStartOfDay(ZoneOffset.UTC).toInstant();
  for(String product:List.of(A,B)){
   BigDecimal rebuilt=d(value(doc,"stock_opening","product",product,"unit",UNIT)).add(d(value(doc,"stock_receipts","product",product,"unit",UNIT)))
    .add(d(value(doc,"stock_returns","product",product,"unit",UNIT))).add(d(value(doc,"stock_adjustments_in","product",product,"unit",UNIT)))
    .subtract(d(value(doc,"stock_adjustments_out","product",product,"unit",UNIT))).subtract(d(value(doc,"stock_consumption","product",product,"unit",UNIT)));
   assertEquals(0,rebuilt.compareTo(d(value(doc,"stock_closing","product",product,"unit",UNIT))),product);
   assertEquals(ledgerTotal(product,end),value(doc,"stock_closing","product",product,"unit",UNIT),product);
  }

  // B ended every one of the three days at zero; A never did
  assertEquals("3",value(doc,"stock_days_out","product",B,"unit",UNIT));assertEquals("0",value(doc,"stock_days_out","product",A,"unit",UNIT));
  assertEquals("3",value(doc,"stock_days_out"));
  assertEquals("5",value(doc,"stock_expiring_90_days","product",A,"unit",UNIT),"what is left of the batch that expires in 30 days");
  assertEquals("1",value(doc,"batches_quarantined"));assertEquals("0",value(doc,"batches_recalled"));

  assertEquals(1,quality(doc,"dispenses_stuck_in_release"),"RELEASE_REQUESTED for three days");
  assertEquals(0,quality(doc,"open_dispense_exceptions"));assertEquals(0,quality(doc,"expired_batches_with_stock"));
  assertEquals(0,quality(doc,"movements_awaiting_decision"));assertEquals(0,quality(doc,"negative_balances"));
  @SuppressWarnings("unchecked") var notCaptured=(List<Map<String,Object>>)doc.get("notCaptured");
  assertEquals(List.of("pharmacy.tracer_medicines","pharmacy.reversal_after_handover","pharmacy.stock_losses","pharmacy.strength_and_form"),
   notCaptured.stream().map(n->n.get("key")).toList());
  assertEquals("NEEDS_HOSPITAL_DEFINITION",notCaptured.getFirst().get("reason"));
 }

 @Test void aLaterPeriodOpensWithTheEarlierClosingStockAndCountsOnlyItsOwnEndedDays(){
  scenario();
  Map<String,Object> next=report(statistician,today.plusDays(1),today.plusDays(2),Duration.ofDays(2)); // cutoff: day +2 has not ended
  assertEquals("12",value(next,"stock_opening","product",A,"unit",UNIT));assertEquals("0",value(next,"stock_receipts","product",A,"unit",UNIT));
  assertEquals("12",value(next,"stock_closing","product",A,"unit",UNIT));
  assertEquals("0",value(next,"prescriptions_received"));assertEquals("0",value(next,"dispensing_events"));
  assertEquals("1",value(next,"stock_days_out","product",B,"unit",UNIT),"only day +1 had ended at the cutoff");
  assertEquals(1,quality(report(statistician,today,today,Duration.ofDays(91)),"expired_batches_with_stock"),"batch A1 expired with 5 on hand");
  UUID b=batch(A,"A4",600,"1");proposed("ADJUST_OUT",b,"1","SYN_ADJ");
  assertEquals(0,quality(report(statistician,today,today,Duration.ofDays(6)),"movements_awaiting_decision"));
  assertEquals(1,quality(report(statistician,today,today,Duration.ofDays(8)),"movements_awaiting_decision"));
 }

 @SuppressWarnings("unchecked") static List<Object> notCaptured(Map<String,Object> doc){
  return ((List<Map<String,Object>>)doc.get("notCaptured")).stream().map(n->n.get("key")).toList();
 }
 @SuppressWarnings("unchecked") static boolean declared(Map<String,Object> doc,String indicator){
  return ((List<Map<String,Object>>)doc.get("indicators")).stream().anyMatch(i->(P+indicator).equals(i.get("key")));
 }
 static Map<String,Object> rate(Map<String,Object> doc,String indicator){
  var found=rows(doc).stream().filter(r->(P+indicator).equals(r.get("indicator"))&&((Map<?,?>)r.get("breakdown")).isEmpty()).toList();
  assertEquals(1,found.size(),indicator);
  return found.getFirst();
 }
 /**
  * The hospital's own list: governed configuration of kind STATISTICS, written ACTIVE as an independent review leaves it. The configuration table accepts that kind only
  * once the coordinator's migration has widened its kind list; until then the test is skipped and says so.
  */
 void hospitalList(String key,String...codes){
  JdbcTemplate ad=new JdbcTemplate(PgFixture.admin());
  String checks=ad.queryForObject("SELECT string_agg(pg_get_constraintdef(oid),' ') FROM pg_constraint WHERE conrelid='medicuria_pharmacy.governed_config_versions'::regclass AND contype='c'",String.class);
  assumeTrue(checks!=null&&checks.contains("'STATISTICS'"),"governed_config_versions does not accept kind STATISTICS yet");
  StringJoiner list=new StringJoiner(",","{\"codes\":[","]}");
  for(String c:codes)list.add("\""+c+"\"");
  String body=list.toString();
  ad.update("INSERT INTO medicuria_pharmacy.governed_config_versions(config_id,cell_id,facility_id,kind,config_key,version,body,body_sha,source_citation,status,proposed_by,reviewed_by,reviewed_at) "+
   "VALUES (?,?,?,?,?,1,?::jsonb,?,'synthetic test citation','ACTIVE',?,?,clock_timestamp())",
   UUID.randomUUID(),cell,fac,StatisticsService.LISTS_KIND,key,body,Db.sha(body),UUID.randomUUID(),UUID.randomUUID());
 }

 @Test void expiredStockStillOnHandIsGivenPerProductAndUnitAndNoHospitalListMeansNotCaptured(){
  scenario();
  Map<String,Object> now=report(statistician,today,today,Duration.ofDays(3));
  assertTrue(rows(now).stream().noneMatch(r->(P+"stock_expired_on_hand").equals(r.get("indicator"))),"nothing has expired yet");
  for(String tracer:List.of("tracer_available_at_cutoff","tracer_stock_days_out","tracer_availability_days","stock_losses"))
   assertFalse(declared(now,tracer),"without the hospital's list the figure is not declared: "+tracer);
  assertTrue(notCaptured(now).containsAll(List.of(P+"tracer_medicines",P+"stock_losses")));

  Map<String,Object> later=report(statistician,today,today,Duration.ofDays(31));   // batch A1 expired on day +30 with 5 on hand
  assertEquals("5",value(later,"stock_expired_on_hand","product",A,"unit",UNIT));
  assertEquals("5",value(later,"stock_expired_on_hand","unit",UNIT));
  assertTrue(rows(later).stream().noneMatch(r->(P+"stock_expired_on_hand").equals(r.get("indicator"))&&B.equals(((Map<?,?>)r.get("breakdown")).get("product"))),"B has nothing on hand");
  assertEquals(1,quality(later,"expired_batches_with_stock"),"the quality count names the same batch");
 }

 /** A and B as in the scenario, plus SYN-PROD-C listed but never received. Over three ended days: A always in stock, B ended every day at zero, C never held. */
 @Test void tracerMedicineAvailabilityAndStockOutDaysFollowTheHospitalsList(){
  scenario();
  hospitalList(StatisticsService.TRACER_MEDICINES,A,B,"SYN-PROD-C","not a code");
  Map<String,Object> doc=report(statistician,today,today.plusDays(2),Duration.ofDays(3));
  Map<String,Object> atCutoff=rate(doc,"tracer_available_at_cutoff");
  assertEquals("33.33",atCutoff.get("value"));assertEquals("1",atCutoff.get("numerator"));assertEquals("3",atCutoff.get("denominator"),"a malformed code is not a tracer medicine");
  assertEquals("6",value(doc,"tracer_stock_days_out"),"product-days");
  assertEquals("0",value(doc,"tracer_stock_days_out","product",A));
  assertEquals("3",value(doc,"tracer_stock_days_out","product",B));
  assertEquals("3",value(doc,"tracer_stock_days_out","product","SYN-PROD-C"),"a listed medicine never received is out of stock every day");
  Map<String,Object> days=rate(doc,"tracer_availability_days");
  assertEquals("33.33",days.get("value"));assertEquals("3",days.get("numerator"));assertEquals("9",days.get("denominator"));
  assertFalse(notCaptured(doc).contains(P+"tracer_medicines"));

  // no day of the period has ended at the cutoff: no stock-out day, and the availability over the period is undefined
  Map<String,Object> open=report(statistician,today,today,Duration.ZERO);
  assertEquals("0",value(open,"tracer_stock_days_out"));
  assertEquals("UNDEFINED",rate(open,"tracer_availability_days").get("status"));
  // another facility has no list of its own
  Map<String,Object> elsewhere=report(new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Set.of(Perm.STATISTICS_READ)),today,today,Duration.ZERO);
  assertTrue(notCaptured(elsewhere).contains(P+"tracer_medicines"));
 }

 @Test void stockLossesAreTheDownwardAdjustmentsWhoseReasonTheHospitalListsAsALoss(){
  scenario();
  active("MOVEMENT_REASONS","ADJUST_OUT",Map.of("codes",List.of("SYN_ADJ","SYN_LOST")));
  movement("ADJUST_OUT",batch(A,"A5",300,"4"),"2","SYN_LOST");
  hospitalList(StatisticsService.LOSS_REASONS,"SYN_LOST");
  Map<String,Object> doc=report(statistician,today,today.plusDays(2),Duration.ofDays(3));
  assertEquals("2",value(doc,"stock_losses","product",A,"unit",UNIT));
  assertEquals("2",value(doc,"stock_losses","product",A,"unit",UNIT,"category","SYN_LOST"));
  assertEquals("0",value(doc,"stock_losses","product",B,"unit",UNIT),"B was adjusted out for a reason that is not a loss");
  assertEquals("2",value(doc,"stock_losses","unit",UNIT));
  assertTrue(rows(doc).stream().noneMatch(r->(P+"stock_losses").equals(r.get("indicator"))&&"SYN_ADJ".equals(((Map<?,?>)r.get("breakdown")).get("category"))));
  assertEquals("3",value(doc,"stock_adjustments_out","product",A,"unit",UNIT),"every downward adjustment is still given");
  assertFalse(notCaptured(doc).contains(P+"stock_losses"));
 }

 @Test void onlyTheStatisticsGrantOfTheSameFacilityBehindTheGateSeesAggregatesAndNothingElse(){
  scenario();
  assertEquals("permission_denied",assertThrows(Violation.class,()->report(actor(Set.of(Perm.READ)),today,today,Duration.ZERO)).code(),"pharmacy.read is not the statistics grant");
  assertEquals("permission_denied",assertThrows(Violation.class,()->statistics.areas(actor(Set.of(Perm.READ)))).code());
  assertEquals(List.of("pharmacy"),statistics.areas(statistician));
  Refusal unknown=assertThrows(Refusal.class,()->statistics.report(statistician,"inpatient",today.toString(),today.toString(),"UTC"));
  assertEquals("unknown_area",unknown.code());assertEquals(404,unknown.status());
  Refusal period=assertThrows(Refusal.class,()->statistics.report(statistician,"pharmacy",today.toString(),null,"UTC"));
  assertEquals("invalid_period",period.code());assertEquals(400,period.status());
  assertEquals("invalid_zone",assertThrows(Refusal.class,()->statistics.report(statistician,"pharmacy",today.toString(),today.toString(),"Mars/Olympus")).code());

  Actor elsewhere=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Set.of(Perm.STATISTICS_READ));
  Map<String,Object> empty=report(elsewhere,today,today.plusDays(2),Duration.ofDays(3));
  assertEquals("0",value(empty,"prescriptions_received"));assertEquals("0",value(empty,"dispensing_events"));assertEquals("0",value(empty,"stock_days_out"));
  assertTrue(rows(empty).stream().allMatch(r->((Map<?,?>)r.get("breakdown")).isEmpty()),"another facility sees none of this facility's products");

  String text=tools.jackson.databind.json.JsonMapper.builder().build().writeValueAsString(report(statistician,today,today.plusDays(2),Duration.ofDays(3)));
  for(String leak:new String[]{"Synthetic Patient",patient.toString(),pharm.id().toString(),"SYN-RECIPIENT","synthetic hold","patient","recipient","actor"})
   assertFalse(text.contains(leak),"aggregates only: "+leak);

  ENV.values.clear();
  assertEquals("module_not_authorized",assertThrows(Violation.class,()->statistics.report(statistician,"pharmacy",today.toString(),today.toString(),"UTC")).code());
  assertEquals("module_not_authorized",assertThrows(Violation.class,()->statistics.areas(statistician)).code());
 }
 /** The hospital sets its lists through the governed configuration route itself: one person proposes, a different person approves (V008, kind STATISTICS). */
 @Test void theHospitalsListsAreProposedAndApprovedByTwoPeopleThroughGovernedConfiguration(){
  scenario();
  String bad=assertThrows(Violation.class,()->config.propose(maker,k(),StatisticsService.LISTS_KIND,new ConfigService.Propose("OTHER_LIST",Map.of("codes",List.of(A)),"synthetic test citation"))).code();
  assertEquals("invalid_code",bad,"only the two lists the statistics read");
  assertEquals("invalid_configuration",assertThrows(Violation.class,()->config.propose(maker,k(),StatisticsService.LISTS_KIND,
   new ConfigService.Propose(StatisticsService.TRACER_MEDICINES,Map.of("codes",List.of(A,A)),"synthetic test citation"))).code(),"no repeated code");
  UUID c=id(config.propose(maker,k(),StatisticsService.LISTS_KIND,new ConfigService.Propose(StatisticsService.TRACER_MEDICINES,Map.of("codes",List.of(A,B)),"synthetic test citation")),"configId");
  assertTrue(notCaptured(report(statistician,today,today,Duration.ZERO)).contains(P+"tracer_medicines"),"a proposal alone is not the hospital's list");
  assertEquals("reviewer_must_be_independent",assertThrows(Violation.class,()->config.review(maker,k(),c,new ConfigService.Review(true,null))).code());
  config.review(checker,k(),c,new ConfigService.Review(true,null));
  Map<String,Object> doc=report(statistician,today,today,Duration.ZERO);
  assertFalse(notCaptured(doc).contains(P+"tracer_medicines"));
  assertEquals("2",rate(doc,"tracer_available_at_cutoff").get("denominator"));
 }
}
