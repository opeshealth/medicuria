package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/** "Cancel order" on Medication Review against PostgreSQL as the restricted runtime role: nothing is given afterwards and the doctor is told. SYNTHETIC data only. */
@SpringBootTest(classes={Db.class,SecondPersonService.class,ConfigService.class,StockService.class,DispenseService.class,ExceptionService.class,SupplyService.class,PharmacyPgIntegrationTest.Cfg.class},
 webEnvironment=SpringBootTest.WebEnvironment.NONE,properties={"medicuria.pharmacy.db-runtime-role=medicuria_pharmacy_runtime","medicuria.pharmacy.facility-zone=UTC"})
class ReviewCancelPgIntegrationTest {
 static final String UNIT="SYN-UNIT",LOC="SYN-LOC",PROD="SYN-PROD-C",WHY="Synthetic: the dose is not safe";
 @Autowired ConfigService config;@Autowired StockService stock;@Autowired DispenseService dispense;@Autowired PharmacyPgIntegrationTest.FakeM08 m08;@Autowired Db db;
 UUID cell,fac,patient,batch;Actor maker,pharm,second,feed;

 @BeforeAll static void schema()throws Exception{assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));PgFixture.applySchema();}
 @BeforeEach void ready(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));
  PharmacyPgIntegrationTest.ENV.values.clear();PharmacyPgIntegrationTest.ENV.enable();PharmacyPgIntegrationTest.NOW.set(null);
  m08.away=false;m08.outcome=ReleaseAuthority.Outcome.AUTHORIZED;m08.allergy="NO_KNOWN_ALLERGIES";m08.told.clear();
  cell=UUID.randomUUID();fac=UUID.randomUUID();patient=UUID.randomUUID();
  maker=person(Perm.ALL);pharm=person(Perm.ALL);second=person(Perm.ALL);feed=person(Set.of(Perm.FEED));
  active("PRODUCT_CONTROL",PROD,Map.of("controlled",false,"witnessRequired",false,"maxDispenseQuantity","100","unit",UNIT));
  active("PREPARATION_CHECKS","DEFAULT",Map.of("codes",List.of("SYN_CHECK")));
  active("RECIPIENT_CHECKS","DEFAULT",Map.of("codes",List.of("SYN_ID_CHECK")));
  active("MOVEMENT_REASONS","RECEIPT",Map.of("codes",List.of("SYN_RECEIPT")));
  batch=id(stock.createBatch(pharm,k(),new StockService.NewBatch(PROD,"CANCEL-1",LocalDate.now(ZoneOffset.UTC).plusDays(90).toString(),UNIT)),"batchId");
  UUID in=id(stock.proposeMovement(pharm,k(),new StockService.NewMovement("RECEIPT",batch,LOC,"10","SYN-SOURCE","SYN_RECEIPT")),"movementId");
  stock.decideMovement(second,k(),in,new StockService.Decide(true,null));
 }
 Actor person(Set<String> grants){return new Actor(UUID.randomUUID(),cell,fac,grants);}
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 static UUID id(Reply r,String key){return UUID.fromString(body(r).get(key).toString());}
 static String refused(Runnable r){return assertThrows(Violation.class,r::run).code();}
 void active(String kind,String key,Map<String,Object> b){config.review(second,k(),id(config.propose(maker,k(),kind,new ConfigService.Propose(key,b,"synthetic test citation")),"configId"),new ConfigService.Review(true,null));}
 void feed(UUID order,long version,String qty){
  dispense.feedOrder(feed,k(),order,new DispenseService.OrderFeed(patient,"Synthetic Patient",version,PROD,qty,UNIT,"urn:synthetic:units",UNIT,"SYN_ROUTINE","ACTIVE",UUID.randomUUID()));
 }
 UUID order(String qty){UUID o=UUID.randomUUID();feed(o,1,qty);return o;}
 UUID reserve(UUID o,String q){return id(dispense.reserve(pharm,k(),new DispenseService.Reserve(o,PROD,q,UNIT,LOC,null,"LOW_STOCK")),"dispenseId");}
 UUID released(UUID o,String q){
  UUID d=reserve(o,q);dispense.requestRelease(pharm,k(),d);dispense.prepare(pharm,k(),d,new DispenseService.Prepare(List.of("SYN_CHECK")));
  dispense.consume(second,k(),d);return d;
 }
 void give(UUID d,String q){dispense.handover(second,k(),d,new DispenseService.Handover("SYN-RECIPIENT","SYN_ID_CHECK",q,true,null,Instant.now().toString()));}
 Reply cancel(UUID key,UUID order,UUID dispenseId){return dispense.reviewDecision(pharm,key,order,new DispenseService.ReviewDecision("CANCEL",WHY,dispenseId));}
 String one(String sql,Object...args){return new JdbcTemplate(PgFixture.admin()).queryForObject(sql,String.class,args);}
 String statusOf(UUID d){return one("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d);}
 String balance(String column){return one("SELECT trim_scale("+column+")::text FROM medicuria_pharmacy.stock_balances WHERE batch_id=?",batch);}
 Map<String,Object> row(UUID order){return dispense.queue(pharm).stream().filter(r->order.equals(r.get("orderRef"))).findFirst().orElseThrow();}

 @Test void aCancelledPrescriptionLeavesTheQueueAndCannotBeGiven(){
  UUID o=order("4");
  Map<String,Object> said=body(cancel(k(),o,null));
  assertEquals(Boolean.FALSE,row(o).get("waiting"));
  assertEquals("PHARMACY_CANCELLED",row(o).get("notSuppliedReason"));
  assertEquals("order_cancelled_by_pharmacy",refused(()->reserve(o,"4")));
  assertEquals("order_cancelled_by_pharmacy",refused(()->cancel(k(),o,null)));
  assertEquals(true,said.get("doctorTold"));
  assertTrue(m08.told.contains(UUID.fromString(said.get("questionId").toString())));
  assertEquals("PHARMACY_CANCELLED|"+WHY,one("SELECT reason_code||'|'||message FROM medicuria_pharmacy.order_questions WHERE order_ref=?",o));
  assertEquals("1",one("SELECT count(*)::text FROM medicuria_pharmacy.audit_events WHERE aggregate_id=? AND action='NOT_SUPPLIED' AND actor_id=?",o,pharm.id()));
 }
 @Test void aNewVersionFromTheDoctorCanBeGiven(){
  UUID o=order("4");cancel(k(),o,null);
  feed(o,2,"2");
  assertEquals(Boolean.TRUE,row(o).get("waiting"));
  assertEquals("RESERVED",statusOf(reserve(o,"2")));
 }
 @Test void everyReservationGoesBackToTheShelf(){
  UUID o=order("5"),first=reserve(o,"2"),other=reserve(o,"3");
  cancel(k(),o,other);
  assertEquals("RESERVATION_RELEASED",statusOf(first));assertEquals("RESERVATION_RELEASED",statusOf(other));
  assertEquals("0",balance("reserved"));assertEquals("10",balance("on_hand"));
 }
 @Test void aReleasedSupplyIsWithdrawnAndThePrescribingServiceHears(){
  UUID o=order("3"),d=released(o,"3");int before=m08.stops.get();
  cancel(k(),o,d);
  assertEquals("RESERVATION_RELEASED",statusOf(d));
  assertEquals(before+1,m08.stops.get());assertEquals(false,m08.lastOccurred);
  assertThrows(Violation.class,()->give(d,"3"));
 }
 @Test void whatWasGivenStaysOnRecordAndOnlyTheRestIsCancelled(){
  UUID o=order("5"),given=released(o,"2");give(given,"2");
  cancel(k(),o,given);
  assertEquals("HANDED_OVER",statusOf(given));
  assertEquals("3",one("SELECT trim_scale(quantity)::text FROM medicuria_pharmacy.not_supplied_records WHERE order_ref=?",o));
  assertEquals("8",balance("on_hand"));
 }
 @Test void aPrescriptionGivenWholeIsNotCancelled(){
  UUID o=order("2"),given=released(o,"2");give(given,"2");
  assertEquals("already_supplied",refused(()->cancel(k(),o,given)));
  assertEquals("0",one("SELECT count(*)::text FROM medicuria_pharmacy.medication_review_decisions WHERE order_ref=?",o));
 }
 @Test void aRetryAfterALostReplyCancelsOnceAndTellsTheDoctorOnceReachable(){
  UUID o=order("4"),key=k();m08.away=true;
  assertEquals(false,body(cancel(key,o,null)).get("doctorTold"));
  m08.away=false;
  assertEquals(true,body(cancel(key,o,null)).get("doctorTold"));
  assertEquals("1|1",one("SELECT (SELECT count(*) FROM medicuria_pharmacy.not_supplied_records WHERE order_ref=?)||'|'||(SELECT count(*) FROM medicuria_pharmacy.order_questions WHERE order_ref=?)",o,o));
 }
 @Test void thePatientsSuppliesAreReadForThatPatientInThisFacilityOnly(){
  UUID mine=released(order("2"),"2");give(mine,"2");
  UUID me=patient;patient=UUID.randomUUID();reserve(order("1"),"1");
  assertEquals(List.of(mine),dispense.patientDispenses(pharm,me).stream().map(d->d.get("dispenseId")).toList());
  assertEquals(List.of(),dispense.patientDispenses(new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Perm.ALL),me));
  assertThrows(Violation.class,()->dispense.patientDispenses(person(Set.of()),me));
 }
 @Test void aReasonIsNeededAndAnotherFacilityIsRefused(){
  UUID o=order("4");
  assertThrows(Violation.class,()->dispense.reviewDecision(pharm,k(),o,new DispenseService.ReviewDecision("CANCEL"," ",null)));
  Actor away=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Perm.ALL);
  assertEquals("not_found",refused(()->dispense.reviewDecision(away,k(),o,new DispenseService.ReviewDecision("CANCEL",WHY,null))));
  assertEquals(Boolean.TRUE,row(o).get("waiting"));
 }
}
