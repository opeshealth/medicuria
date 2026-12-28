package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.PlatformTransactionManager;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;
import org.medicuria.pharmacy.MedicineCodes.Entry;

/**
 * A batch registered by hand is found for the prescription of the same medicine, also one saved long ago with its product code; a code of two medicines is
 * refused. PostgreSQL as the restricted runtime role. SYNTHETIC data only; the medicines list and the M08 release authority are TEST DOUBLES.
 */
@SpringBootTest(classes={Db.class,SecondPersonService.class,ConfigService.class,StockService.class,DispenseService.class,MedicineReferenceService.class,ReportsService.class,CountsCounsellingService.class,MedicineCodesPgIntegrationTest.Cfg.class},
 webEnvironment=SpringBootTest.WebEnvironment.NONE,properties={"medicuria.pharmacy.db-runtime-role=medicuria_pharmacy_runtime","medicuria.pharmacy.facility-zone=UTC"})
class MedicineCodesPgIntegrationTest {
 static final class FakeList implements MedicineList {
  volatile List<Entry> list=List.of();
  @Override public boolean connected(){return true;}
  @Override public List<Entry> entries(Actor a){return list;}
 }
 static final PgFixture.GateEnv ENV=new PgFixture.GateEnv();
 @Configuration(proxyBeanMethods=false)
 static class Cfg {
  @Bean Clock clock(){return Clock.systemUTC();}
  @Bean javax.sql.DataSource dataSource(){return PgFixture.runtime();}
  @Bean JdbcTemplate jdbc(javax.sql.DataSource d){return new JdbcTemplate(d);}
  @Bean PlatformTransactionManager tx(javax.sql.DataSource d){return new DataSourceTransactionManager(d);}
  @Bean tools.jackson.databind.json.JsonMapper mapper(){return tools.jackson.databind.json.JsonMapper.builder().build();}
  @Bean PharmacyModuleGate gate(){return new PharmacyModuleGate(ENV);}
  @Bean PharmacyPgIntegrationTest.FakeM08 fakeM08(){return new PharmacyPgIntegrationTest.FakeM08();}
  @Bean FakeList medicineList(){return new FakeList();}
 }
 @Autowired ConfigService config;@Autowired StockService stock;@Autowired DispenseService dispense;@Autowired FakeList medicines;
 @Autowired MedicineReferenceService reference;@Autowired ReportsService reports;

 static final String UNIT="SYN-UNIT",LOC="SYN-LOC",PRODUCT="SYN_MED_A";
 UUID cell,fac;Actor maker,checker,pharm,second,feed;String entry,other;

 @BeforeAll static void schema()throws Exception{assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));PgFixture.applySchema();}
 @BeforeEach void scope(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));
  ENV.values.clear();ENV.enable();
  cell=UUID.randomUUID();fac=UUID.randomUUID();
  maker=actor(Perm.ALL);checker=actor(Perm.ALL);pharm=actor(Perm.ALL);second=actor(Perm.ALL);feed=actor(Set.of(Perm.FEED));
  entry=k().toString().toUpperCase(Locale.ROOT);other=k().toString().toUpperCase(Locale.ROOT);
  medicines.list=List.of(new Entry(entry,"SYN-A",PRODUCT,"Tablet","ORAL",true,true));
 }
 Actor actor(Set<String> grants){return new Actor(UUID.randomUUID(),cell,fac,grants);}
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 static UUID id(Reply r,String key){return UUID.fromString(body(r).get(key).toString());}
 static String refused(Runnable r){return assertThrows(Violation.class,r::run).code();}
 static JdbcTemplate admin(){return new JdbcTemplate(PgFixture.admin());}
 static String savedCode(UUID batch){return admin().queryForObject("SELECT product_code FROM medicuria_pharmacy.batches WHERE batch_id=?",String.class,batch);}
 static void onHand(String expected,UUID batch){assertEquals(0,new java.math.BigDecimal(expected).compareTo(admin().queryForObject("SELECT on_hand FROM medicuria_pharmacy.stock_balances WHERE batch_id=?",java.math.BigDecimal.class,batch)));}

 void active(String kind,String key,Map<String,Object> b){
  UUID c=id(config.propose(maker,k(),kind,new ConfigService.Propose(key,b,"synthetic test citation")),"configId");
  config.review(checker,k(),c,new ConfigService.Review(true,null));
 }
 /** The list says whether the reader proposed a version, so the page offers the decision only to another person. */
 @Test void aProposalIsMarkedAsTheReadersOwn(){
  UUID c=id(config.propose(maker,k(),"DISPENSING",new ConfigService.Propose("PARTIAL_REASON_REQUIRED",Map.of("required",false),"synthetic test citation")),"configId");
  for(Actor reader:List.of(maker,checker))assertEquals(reader==maker,config.list(reader,"DISPENSING").stream().filter(r->c.toString().equals(String.valueOf(r.get("configId")))).findFirst().orElseThrow().get("proposedByMe"));
  for(String right:List.of(Perm.CONFIG_PROPOSE,Perm.CONFIG_REVIEW))assertFalse(config.list(actor(Set.of(right)),"DISPENSING").isEmpty(),right);
  assertEquals("permission_denied",refused(()->config.list(actor(Set.of(Perm.FEED)),"DISPENSING")));
 }
 void configure(String ruleKey){
  active("PRODUCT_CONTROL",ruleKey,Map.of("controlled",false,"witnessRequired",false,"maxDispenseQuantity","100","unit",UNIT));
  active("PREPARATION_CHECKS","DEFAULT",Map.of("codes",List.of("SYN_CHECK")));
  active("RECIPIENT_CHECKS","DEFAULT",Map.of("codes",List.of("SYN_ID_CHECK")));
  active("MOVEMENT_REASONS","RECEIPT",Map.of("codes",List.of("SYN_RECEIPT")));
 }
 StockService.NewBatch lot(String code,String no){return new StockService.NewBatch(code,no,LocalDate.now(ZoneOffset.UTC).plusDays(90).toString(),UNIT);}
 void receive(UUID batch,String qty,String source){
  UUID mv=id(stock.proposeMovement(pharm,k(),new StockService.NewMovement("RECEIPT",batch,LOC,qty,source,"SYN_RECEIPT")),"movementId");
  stock.decideMovement(second,k(),mv,new StockService.Decide(true,null));
 }
 /** A batch as it was saved before this repair: the product code, written by the runtime role under its own scope. */
 UUID oldBatch(String code,String no,String qty){
  List<Entry> now=medicines.list;medicines.list=null;
  try{UUID b=id(stock.createBatch(pharm,k(),lot(code,no)),"batchId");receive(b,qty,"SYN-SOURCE");assertEquals(code,savedCode(b));return b;}
  finally{medicines.list=now;}
 }
 /** The prescription as the feed delivers it: the medicines-list entry id in capitals. */
 UUID prescribe(String code,String qty){
  UUID o=UUID.randomUUID();
  dispense.feedOrder(feed,k(),o,new DispenseService.OrderFeed(UUID.randomUUID(),"Synthetic Patient",1,code,qty,UNIT,"urn:synthetic:units",UNIT,"SYN_ROUTINE","ACTIVE",UUID.randomUUID()));
  return o;
 }
 DispenseService.Reserve ask(UUID order,String code,String qty){return new DispenseService.Reserve(order,code,qty,UNIT,LOC,null);}
 UUID give(UUID order,String code,String qty){
  Reply r=dispense.reserve(pharm,k(),ask(order,code,qty));
  UUID d=id(r,"dispenseId");
  dispense.requestRelease(pharm,k(),d);
  dispense.prepare(pharm,k(),d,new DispenseService.Prepare(List.of("SYN_CHECK")));
  dispense.consume(second,k(),d);
  dispense.handover(second,k(),d,new DispenseService.Handover("SYN-RECIPIENT","SYN_ID_CHECK",qty,true,null,Instant.now().toString()));
  return id(r,"batchId");
 }

 @Test void registeredByHandPrescribedAndDispensed(){
  configure(PRODUCT); // the rule was typed by hand with the product code too
  UUID key=k();
  Reply first=stock.createBatch(pharm,key,lot(PRODUCT,"HAND-1"));
  UUID batch=id(first,"batchId");
  assertEquals(batch,id(stock.createBatch(pharm,key,lot(PRODUCT,"HAND-1")),"batchId"),"a retry makes no second batch");
  assertEquals(entry,savedCode(batch),"saved under the code prescriptions carry");
  assertEquals("duplicate_record",refused(()->stock.createBatch(pharm,k(),lot(entry,"HAND-1"))));
  receive(batch,"10","SYN-STORES-REQUEST-1"); // what the stores delivered is booked on the same batch
  UUID order=prescribe(entry,"3");
  assertEquals(batch,give(order,entry,"3"));
  onHand("7",batch);
  assertEquals(entry,admin().queryForObject("SELECT product_code FROM medicuria_pharmacy.dispenses WHERE order_ref=?",String.class,order),"billing reads the prescribed code");
 }

 @Test void anOldBatchSavedWithTheProductCodeIsFoundAndNotRewritten(){
  configure(entry);
  UUID old=oldBatch(PRODUCT,"OLD-1","5");
  var row=stock.stock(pharm).stream().filter(r->old.equals(r.get("batchId"))).findFirst().orElseThrow();
  assertEquals(PRODUCT,row.get("productCode"));
  assertTrue(((List<?>)row.get("medicineCodes")).contains(entry),"the screen finds it for the prescription");
  assertEquals("duplicate_record",refused(()->stock.createBatch(pharm,k(),lot(entry,"OLD-1"))),"the same lot is not saved twice");
  assertEquals(old,give(prescribe(entry,"2"),entry,"2"));
  assertEquals(PRODUCT,savedCode(old));
  onHand("3",old);
 }

 @Test void aCodeOfTwoMedicinesIsRefusedEverywhereAndTheExactMedicineStillWorks(){
  configure(entry);
  UUID old=oldBatch(PRODUCT,"OLD-2","5");
  medicines.list=List.of(new Entry(entry,"SYN-A",PRODUCT,"Tablet","ORAL",true,true),new Entry(other,"SYN-B",PRODUCT,"Syrup","ORAL",true,true));
  UUID order=prescribe(entry,"2");
  assertEquals("medicine_code_ambiguous",refused(()->dispense.reserve(pharm,k(),ask(order,entry,"2"))));
  assertEquals("medicine_code_ambiguous",refused(()->stock.createBatch(pharm,k(),lot(PRODUCT,"NEW-2"))));
  assertEquals("medicine_code_ambiguous",refused(()->dispense.proposeSubstitution(pharm,k(),order,new DispenseService.NewSubstitution(PRODUCT,"synthetic reason","1","TABLET","2"))));
  onHand("5",old);
  UUID exact=id(stock.createBatch(pharm,k(),lot(entry,"OLD-2")),"batchId");receive(exact,"4","SYN-SOURCE");
  assertEquals(exact,give(order,entry,"2"));
  onHand("5",old);
 }

 @Test void anUnreadListIsSaidAndNothingIsGivenOnAGuess(){
  configure(entry);
  oldBatch(PRODUCT,"OLD-3","5");
  UUID order=prescribe(entry,"2");
  medicines.list=null;
  assertEquals("medicines_list_unavailable",refused(()->dispense.reserve(pharm,k(),ask(order,entry,"2"))));
  assertEquals("substitution_same_product",refusedWithList(()->dispense.proposeSubstitution(pharm,k(),order,new DispenseService.NewSubstitution(PRODUCT,"synthetic reason","1","TABLET","2"))));
 }
 /** An approved level and group belong to the medicine: they count its batches under each of its codes. */
 @Test void theApprovedLevelAndGroupApplyToEveryCodeOfTheMedicine(){
  configure(entry);
  UUID ref=id(reference.proposeReference(maker,k(),PRODUCT,new MedicineReferenceService.ProposeReference(List.of(),null,null,null,"10","synthetic test citation","SYN_GROUP")),"referenceId");
  reference.decideReference(checker,k(),ref,new MedicineReferenceService.Decide(true,null));
  UUID batch=id(stock.createBatch(pharm,k(),lot(PRODUCT,"L1")),"batchId");receive(batch,"5","SYN-SOURCE");
  assertEquals(entry,savedCode(batch));
  var row=stock.stock(pharm).stream().filter(r->batch.equals(r.get("batchId"))).findFirst().orElseThrow();
  assertEquals(0,new java.math.BigDecimal("10").compareTo(new java.math.BigDecimal(row.get("reorderLevel").toString())));
  var low=stock.lowStock(pharm);
  assertEquals(1,low.size());assertEquals(PRODUCT,low.getFirst().get("productCode"));
  assertEquals(0,new java.math.BigDecimal("5").compareTo(new java.math.BigDecimal(low.getFirst().get("available").toString())));
  oldBatch(PRODUCT,"L-OLD","20");
  assertTrue(stock.lowStock(pharm).isEmpty(),"25 can be used: the two codes are one medicine");
  give(prescribe(entry,"1"),entry,"1");
  assertTrue(String.valueOf(reports.summary(pharm,1).get("byClass")).contains("SYN_GROUP"),"the group of the medicine is found from the prescribed code");
  // Two medicines with this code: the level is not guessed for the other one.
  medicines.list=List.of(new Entry(entry,"SYN-A",PRODUCT,"Tablet","ORAL",true,true),new Entry(other,"SYN-B",PRODUCT,"Syrup","ORAL",true,true));
  assertNull(stock.stock(pharm).stream().filter(r->batch.equals(r.get("batchId"))).findFirst().orElseThrow().get("reorderLevel"));
  // The list cannot be read: only the exact code is joined, and nothing fails.
  medicines.list=null;
  assertFalse(stock.stock(pharm).isEmpty());
 }
 /** The hospital's days before a batch is called expiring: 90 as shipped, one whole number of days from 1 to 730, counted by the report. */
 @Test void theExpiryWarningFollowsTheHospitalSetting(){
  configure(entry);
  for(var bad:List.of(Map.<String,Object>of("days",0),Map.<String,Object>of("days",731)))
   assertEquals("invalid_configuration",refused(()->config.propose(maker,k(),"DISPENSING",new ConfigService.Propose("MEDICINE_EXPIRY_WARNING_DAYS",bad,"synthetic test citation"))));
  // The shape of another setting is refused as the wrong code, as for every dispensing setting.
  assertEquals("invalid_code",refused(()->config.propose(maker,k(),"DISPENSING",new ConfigService.Propose("MEDICINE_EXPIRY_WARNING_DAYS",Map.of("minutes",30),"synthetic test citation"))));
  int[] lasts={20,40};
  for(int days:lasts){
   UUID b=id(stock.createBatch(pharm,k(),new StockService.NewBatch(PRODUCT,"EXP-"+days,LocalDate.now(ZoneOffset.UTC).plusDays(days).toString(),UNIT)),"batchId");
   receive(b,"5","SYN-SOURCE");
  }
  var shipped=reports.summary(pharm,1);
  assertEquals(90,((Number)shipped.get("expiryWarningDays")).intValue());assertEquals(2,((Number)shipped.get("batchesExpiringSoon")).intValue());
  active("DISPENSING","MEDICINE_EXPIRY_WARNING_DAYS",Map.of("days",30));
  var set=reports.summary(pharm,1);
  assertEquals(30,((Number)set.get("expiryWarningDays")).intValue());assertEquals(1,((Number)set.get("batchesExpiringSoon")).intValue());
 }
 String refusedWithList(Runnable r){medicines.list=List.of(new Entry(entry,"SYN-A",PRODUCT,"Tablet","ORAL",true,true));return refused(r);}
}
