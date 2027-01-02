package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.PlatformTransactionManager;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;
import org.medicuria.pharmacy.ReleaseAuthority.*;

/**
 * M13 services against PostgreSQL as the restricted runtime role with FORCE RLS. SYNTHETIC data only. The M08 release authority here is a clearly labelled TEST DOUBLE:
 * it proves the M13 side of the protocol and is never production or clinical evidence.
 */
@SpringBootTest(classes={Db.class,SecondPersonService.class,ConfigService.class,StockService.class,DispenseService.class,ExceptionService.class,SupplyService.class,CountsCounsellingService.class,PharmacyPgIntegrationTest.NoNames.class,PharmacyPgIntegrationTest.Cfg.class},
 webEnvironment=SpringBootTest.WebEnvironment.NONE,properties={"medicuria.pharmacy.db-runtime-role=medicuria_pharmacy_runtime","medicuria.pharmacy.facility-zone=UTC"})
class PharmacyPgIntegrationTest {
 /** TEST DOUBLE of the medicines list: not connected, as before, until a test puts a list there. */
 static final class NoNames implements MedicineList {
  static volatile List<MedicineCodes.Entry> list;
  @Override public boolean connected(){return false;}
  @Override public List<MedicineCodes.Entry> entries(Actor a){return list;}
 }
 /** TEST DOUBLE of the M08 authority for M13-side protocol tests. ReleaseAuthorityRealM08PgIntegrationTest exercises the real one. */
 static final class FakeM08 implements ReleaseAuthority {
  final AtomicLong2 issued=new AtomicLong2();
  volatile long safetyRevision=7;volatile Duration ttl=Duration.ofMinutes(5);volatile boolean loseConsume=false;volatile Outcome outcome=Outcome.AUTHORIZED;volatile long decisionRevision=-1;
  final Map<UUID,Decision> decided=new ConcurrentHashMap<>();
  @Override public Ticket requestTicket(Actor a,TicketRequest r){issued.incrementAndGet();return new Ticket(UUID.randomUUID(),r.dispenseId(),safetyRevision,r.orderVersion(),r.reservationDigest(),Instant.now().plus(ttl));}
  volatile boolean visible=true;volatile String allergy="NO_KNOWN_ALLERGIES";
  @Override public String allergyState(Actor a,UUID patient){return allergy;}
  /** null: the approved list could not be read. */
  volatile InteractionList interactions=NO_LIST;static final InteractionList NO_LIST=new InteractionList(false,null,List.of(),List.of());
  @Override public InteractionList interactionList(Actor a){InteractionList l=interactions;if(l==null)throw new Violation("substitute_check_unavailable");return l;}
  @Override public boolean prescriptionVisible(Actor a,UUID order){return visible;}
  /** The questions whose notice M08 took; away: it does not answer. */
  final Set<UUID> told=ConcurrentHashMap.newKeySet();volatile boolean away=false;
  @Override public void questionAsked(Actor a,UUID question,UUID order){if(away)throw new OutcomeUnknown();told.add(question);}
  @Override public Decision consume(Actor a,ConsumeRequest r){
   Decision d=new Decision(UUID.randomUUID(),r.ticketId(),r.dispenseId(),outcome,decisionRevision>0?decisionRevision:r.safetyRevision(),outcome==Outcome.DENIED?"SYN_DENIED":null);
   decided.put(r.dispenseId(),d);
   if(loseConsume)throw new OutcomeUnknown();
   return d;
  }
  /** What M08 says right before a hand-over; null: nothing against it. */
  volatile String handoverRefusal=null;
  @Override public String handoverRefusal(Actor a,UUID id){return handoverRefusal;}
  @Override public Lookup lookup(Actor a,UUID id){Decision d=decided.get(id);return d==null?new Lookup(LookupState.ABSENT,null):new Lookup(LookupState.valueOf(d.outcome().name()),d);}
  final AtomicInteger confirmed=new AtomicInteger(),stops=new AtomicInteger();volatile boolean failConfirm=false;volatile Boolean lastOccurred=null;
  ProductGiven given; // the changed medicine the ward is told of
  @Override public void confirmHandover(Actor a,UUID c,UUID t,UUID d,UUID by,Instant at,Quantity q){if(failConfirm)throw new OutcomeUnknown();confirmed.incrementAndGet();}
  @Override public void confirmHandover(Actor a,UUID c,UUID t,UUID d,UUID by,Instant at,Quantity q,ProductGiven p){given=p;confirmHandover(a,c,t,d,by,at,q);}
  @Override public void resolveStop(Actor a,UUID c,UUID t,UUID d,boolean occurred,UUID resolvedBy){stops.incrementAndGet();lastOccurred=occurred;}
  /** The dispenses whose undecided ticket the pharmacy ended after it put the stock back. */
  final List<UUID> ended=new java.util.concurrent.CopyOnWriteArrayList<>();
  @Override public void reservationReleased(Actor a,UUID c,UUID t,UUID d){if(away)throw new OutcomeUnknown();ended.add(d);}
  final AtomicInteger errors=new AtomicInteger();
  @Override public void givenInError(Actor a,UUID c,UUID t,UUID d,UUID recordedBy){errors.incrementAndGet();}
 }
 static final class AtomicLong2 extends java.util.concurrent.atomic.AtomicLong {}

 static final PgFixture.GateEnv ENV=new PgFixture.GateEnv();
 static final AtomicReference<Instant> NOW=new AtomicReference<>();

 @Configuration(proxyBeanMethods=false)
 static class Cfg {
  @Bean Clock clock(){return new Clock(){
   @Override public ZoneId getZone(){return ZoneOffset.UTC;}
   @Override public Clock withZone(ZoneId z){return this;}
   @Override public Instant instant(){Instant t=NOW.get();return t==null?Instant.now():t;}
  };}
  @Bean javax.sql.DataSource dataSource(){return PgFixture.runtime();}
  @Bean JdbcTemplate jdbc(javax.sql.DataSource d){return new JdbcTemplate(d);}
  @Bean PlatformTransactionManager tx(javax.sql.DataSource d){return new DataSourceTransactionManager(d);}
  @Bean tools.jackson.databind.json.JsonMapper mapper(){return tools.jackson.databind.json.JsonMapper.builder().build();}
  @Bean PharmacyModuleGate gate(){return new PharmacyModuleGate(ENV);}
  @Bean FakeM08 fakeM08(){return new FakeM08();}
  @Bean WitnessPin witnessPin(){return WitnessPin.withKey(WITNESS_KEY);}
  /** Billing as the test decides; {@code null}: it does not answer, as in every other test here. */
  static volatile String paid=null;
  @Bean MedicinePayments medicinePayments(){return (actor,refs,patients)->{
   String state=paid;if(state==null)return null;
   java.util.Map<UUID,String> said=new java.util.HashMap<>();refs.forEach(r->said.put(r,state));return new MedicinePayments.Answer(said,Set.of());};}
 }

 @Autowired ConfigService config;@Autowired SecondPersonService people;@Autowired StockService stock;@Autowired DispenseService dispense;@Autowired ExceptionService exceptions;@Autowired SupplyService supply;@Autowired CountsCounsellingService counts;@Autowired FakeM08 m08;@Autowired Db db;

 static final String UNIT="SYN-UNIT",LOC="SYN-LOC",PROD="SYN-PROD-A";
 UUID cell,fac;Actor maker,checker,pharm,second,feed;

 static final Set<String> ALL=Perm.ALL;
 Actor actor(UUID id,Set<String> grants){return new Actor(id,cell,fac,grants);}
 @BeforeAll static void schema()throws Exception{assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));PgFixture.applySchema();}
 @BeforeEach void scope(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));
  ENV.values.clear();ENV.enable();NOW.set(null);NoNames.list=null;
  m08.safetyRevision=7;m08.ttl=Duration.ofMinutes(5);m08.loseConsume=false;m08.outcome=Outcome.AUTHORIZED;m08.decisionRevision=-1;m08.failConfirm=false;m08.allergy="NO_KNOWN_ALLERGIES";m08.interactions=FakeM08.NO_LIST;
  cell=UUID.randomUUID();fac=UUID.randomUUID();
  maker=actor(UUID.randomUUID(),ALL);checker=actor(UUID.randomUUID(),ALL);pharm=actor(UUID.randomUUID(),ALL);second=actor(UUID.randomUUID(),ALL);feed=actor(UUID.randomUUID(),Set.of(Perm.FEED));
 }
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 static UUID id(Reply r,String key){return UUID.fromString(body(r).get(key).toString());}
 static String refused(Runnable r){return assertThrows(Violation.class,r::run).code();}

 /** Runs SQL as the restricted runtime role with the actor's scope and commits; returns OK or the SQLSTATE. */
 String attempt(Actor a,String sql,Object...args){
  try(Connection c=PgFixture.runtime().getConnection()){
   c.setAutoCommit(false);
   try(PreparedStatement s=c.prepareStatement("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)")){s.setString(1,a.cell().toString());s.setString(2,a.facility().toString());s.execute();}
   try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<args.length;i++)s.setObject(i+1,args[i]);s.execute();}
   c.commit();return "OK";
  }catch(SQLException e){return e.getSQLState();}
 }
 long count(String sql,Object...args){return new JdbcTemplate(PgFixture.admin()).queryForObject(sql,Long.class,args);}
 String scalar(String sql,Object...args){return new JdbcTemplate(PgFixture.admin()).queryForObject(sql,String.class,args);}

 void active(String kind,String key,Map<String,Object> b){
  UUID c=id(config.propose(maker,k(),kind,new ConfigService.Propose(key,b,"synthetic test citation")),"configId");
  config.review(checker,k(),c,new ConfigService.Review(true,null));
 }
 void configure(){configure(PROD,false,"100");}
 void configure(String product,boolean witness,String limit){
  active("PRODUCT_CONTROL",product,Map.of("controlled",witness,"witnessRequired",witness,"maxDispenseQuantity",limit,"unit",UNIT));
  if(db.scoped(pharm,()->db.rows("SELECT 1 FROM "+Db.S+"governed_config_versions WHERE kind='PREPARATION_CHECKS' AND status='ACTIVE'")).isEmpty()){
   active("PREPARATION_CHECKS","DEFAULT",Map.of("codes",List.of("SYN_CHECK_A","SYN_CHECK_B")));
   active("RECIPIENT_CHECKS","DEFAULT",Map.of("codes",List.of("SYN_ID_CHECK")));
   active("MOVEMENT_REASONS","RECEIPT",Map.of("codes",List.of("SYN_RECEIPT")));
   active("MOVEMENT_REASONS","ADJUST_OUT",Map.of("codes",List.of("SYN_ADJ")));
  }
 }
 UUID batch(String product,String no,LocalDate expiry,String qty){
  UUID b=id(stock.createBatch(pharm,k(),new StockService.NewBatch(product,no,expiry.toString(),UNIT)),"batchId");
  UUID mv=id(stock.proposeMovement(pharm,k(),new StockService.NewMovement("RECEIPT",b,LOC,qty,"SYN-SOURCE","SYN_RECEIPT")),"movementId");
  stock.decideMovement(second,k(),mv,new StockService.Decide(true,null));
  return b;
 }
 LocalDate days(int n){return LocalDate.now(ZoneOffset.UTC).plusDays(n);}
 UUID order(String qty){
  UUID o=UUID.randomUUID();
  dispense.feedOrder(feed,k(),o,new DispenseService.OrderFeed(UUID.randomUUID(),"Synthetic Patient",1,PROD,qty,UNIT,"urn:synthetic:units",UNIT,"SYN_ROUTINE","ACTIVE",UUID.randomUUID()));
  return o;
 }
 DispenseService.Reserve res(UUID o,String q){return new DispenseService.Reserve(o,PROD,q,UNIT,LOC,null,"LOW_STOCK");}
 UUID reserved(UUID o,String q){return id(dispense.reserve(pharm,k(),res(o,q)),"dispenseId");}
 UUID prepared(UUID o,String q){
  UUID d=reserved(o,q);
  dispense.requestRelease(pharm,k(),d);
  dispense.prepare(pharm,k(),d,new DispenseService.Prepare(List.of("SYN_CHECK_A","SYN_CHECK_B")));
  return d;
 }
 DispenseService.Handover hand(String q,UUID witness){return new DispenseService.Handover("SYN-RECIPIENT","SYN_ID_CHECK",q,true,witness,Instant.now().toString());}
 DispenseService.Handover witnessed(String q,UUID witness,String proof){return new DispenseService.Handover("SYN-RECIPIENT","SYN_ID_CHECK",q,true,witness,null,proof);}
 static final byte[] WITNESS_KEY="synthetic-pharmacy-witness-key-1".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
 /** What the sign-in service answers when the witness typed their own staff ID and PIN. */
 static String proof(byte[] key,UUID witness,String purpose,UUID dispense,UUID actor,Instant until){
  byte[] p=("v1|"+witness+"|"+purpose+"|"+WitnessPin.requestHash(dispense,actor)+"|"+until.getEpochSecond()+"|"+UUID.randomUUID()).getBytes(java.nio.charset.StandardCharsets.UTF_8);
  var b=java.util.Base64.getUrlEncoder().withoutPadding();
  return b.encodeToString(p)+"."+b.encodeToString(WitnessPin.hmac(key,p));
 }
 static String proof(UUID witness,UUID dispense,UUID actor){return proof(WITNESS_KEY,witness,WitnessPin.PURPOSE,dispense,actor,Instant.now().plusSeconds(120));}
 String bal(UUID batch,String col){return scalar("SELECT "+col+"::text FROM medicuria_pharmacy.stock_balances WHERE batch_id=?",batch);}
 static void same(String expected,String actual){assertEquals(0,new java.math.BigDecimal(expected).compareTo(new java.math.BigDecimal(actual)),expected+" vs "+actual);}

 @Test void queueReturnsTheMatchingDispenseIdentifierAndStatus(){
  configure();
  batch(PROD,"QUEUE-BATCH",days(90),"10");
  UUID older=order("2"),newer=order("2"),unfilled=order("1");
  UUID prepared=prepared(older,"1"),reserved=reserved(newer,"1");
  var rows=dispense.queue(pharm);
  var first=rows.stream().filter(row->older.equals(row.get("orderRef"))).findFirst().orElseThrow();
  var second=rows.stream().filter(row->newer.equals(row.get("orderRef"))).findFirst().orElseThrow();
  var empty=rows.stream().filter(row->unfilled.equals(row.get("orderRef"))).findFirst().orElseThrow();
  assertEquals(prepared,first.get("latestDispenseId"));
  assertEquals("PREPARED",first.get("latestDispenseStatus"));
  assertEquals(reserved,second.get("latestDispenseId"));
  assertEquals("RESERVED",second.get("latestDispenseStatus"));
  assertNull(empty.get("latestDispenseId"));
  assertNull(empty.get("latestDispenseStatus"));
  String audit=" FROM medicuria_pharmacy.audit_events WHERE cell_id=? AND facility_id=? AND actor_id=? AND aggregate_type='PATIENT_LABELS' AND action='DISCLOSED' AND details->>'list'='QUEUE'";
  assertEquals(1L,count("SELECT count(*)"+audit,cell,fac,pharm.id()));
  assertEquals("3",scalar("SELECT jsonb_array_length(details->'patients')::text"+audit,cell,fac,pharm.id()));
  assertFalse(scalar("SELECT details::text"+audit,cell,fac,pharm.id()).contains("Synthetic Patient"));
 }

 /** The rights the technician job holds in this service (deploy/synthetic/init). */
 Actor technician(){return actor(UUID.randomUUID(),Set.of(Perm.READ,Perm.RESERVE,Perm.DISPENSE,Perm.RELEASE_REQUEST,Perm.RELEASE_CONSUME,Perm.RELEASE_READ,Perm.RELEASE_CONFIRM,Perm.STOCK_PROPOSE,Perm.CONFIG_PROPOSE));}
 @Test void aTechnicianDispensesAnOrdinaryMedicineAlone(){
  configure();batch(PROD,"TECH-1",days(90),"10");Actor tech=technician();
  UUID d=id(dispense.reserve(tech,k(),res(order("1"),"1")),"dispenseId");
  dispense.requestRelease(tech,k(),d);
  dispense.prepare(tech,k(),d,new DispenseService.Prepare(List.of("SYN_CHECK_A","SYN_CHECK_B")));
  assertEquals("AUTHORIZED",body(dispense.consume(tech,k(),d)).get("outcome"));
  dispense.handover(tech,k(),d,hand("1",null));
  assertEquals("HANDED_OVER",scalar("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d));
 }
 @Test void aTechnicianStopsWhereAPharmacistDecides(){
  configure();batch(PROD,"TECH-2",days(90),"10");Actor tech=technician();
  UUID o=order("1"),d=id(dispense.reserve(tech,k(),res(o,"1")),"dispenseId");
  m08.allergy="HAS_ALLERGIES";
  assertEquals("allergy_needs_pharmacist",refused(()->dispense.requestRelease(tech,k(),d)));
  m08.allergy="UNKNOWN";
  assertEquals("allergy_status_unread",refused(()->dispense.requestRelease(tech,k(),d)),"an unread allergy record is never taken as no allergy");
  m08.allergy="HAS_ALLERGIES";
  assertEquals("allergy_reason_required",refused(()->dispense.requestRelease(pharm,k(),d)),"the service asks, not only the screen");
  assertEquals("allergy_reason_required",refused(()->dispense.requestRelease(pharm,k(),d,new DispenseService.ReleaseRequest(null,null,null,"  a "))));
  dispense.requestRelease(pharm,k(),d,new DispenseService.ReleaseRequest(null,null,null,"synthetic reason")); // the pharmacist decides
  assertEquals("pharmacist_required",refused(()->dispense.reviewDecision(tech,k(),o,new DispenseService.ReviewDecision("AUTHORIZE",null,null))));
  UUID hold=id(dispense.putHold(pharm,k(),o,new DispenseService.HoldOrder("synthetic hold reason",null)),"holdId");
  assertEquals("pharmacist_required",refused(()->dispense.releaseHold(tech,k(),hold,null)));
  dispense.releaseHold(pharm,k(),hold,null);
  UUID own=id(dispense.putHold(tech,k(),o,new DispenseService.HoldOrder("synthetic hold reason",null)),"holdId");
  dispense.releaseHold(tech,k(),own,null);
  assertEquals("permission_denied",refused(()->exceptions.sweep(tech,k())));
 }
 @Test void anUnreadAllergyRecordIsAnsweredByTheSamePharmacist(){
  configure();batch(PROD,"UNREAD-1",days(90),"10");
  UUID d=reserved(order("1"),"1");
  m08.allergy="UNKNOWN";
  long issued=m08.issued.get();
  assertEquals("allergy_unread_not_acknowledged",refused(()->dispense.requestRelease(pharm,k(),d)),"an older screen sends no body");
  assertEquals("allergy_unread_not_acknowledged",refused(()->dispense.requestRelease(pharm,k(),d,new DispenseService.ReleaseRequest(false,null,null,null))));
  assertEquals(issued,m08.issued.get(),"no ticket was asked for");
  Actor tech=technician();
  assertEquals("allergy_status_unread",refused(()->dispense.requestRelease(tech,k(),d,new DispenseService.ReleaseRequest(true,null,null,null))),"a technician's tick does not replace the pharmacist");
  assertEquals("RELEASE_REQUESTED",body(dispense.requestRelease(pharm,k(),d,new DispenseService.ReleaseRequest(true,null,null,null))).get("status"),"the same person goes on");
  assertEquals("true",scalar("SELECT details->>'allergyUnreadAcknowledged' FROM medicuria_pharmacy.audit_events WHERE aggregate_id=? AND action='RELEASE_TICKET_ISSUED' AND actor_id=?",d,pharm.id()));
 }
 /** An order of this patient for a medicine of the medicines list. */
 UUID orderOf(UUID patient,String product,String status,String sourceStatus){
  UUID o=UUID.randomUUID();
  dispense.feedOrder(feed,k(),o,new DispenseService.OrderFeed(patient,"Synthetic Patient",1,product,"2",UNIT,"urn:synthetic:units",UNIT,"SYN_ROUTINE",status,UUID.randomUUID(),sourceStatus));
  return o;
 }
 @Test void aChangedMedicineIsCheckedBeforeItIsReleased(){
  String alt=UUID.randomUUID().toString().toUpperCase(Locale.ROOT),held=UUID.randomUUID().toString().toUpperCase(Locale.ROOT),stopped=UUID.randomUUID().toString().toUpperCase(Locale.ROOT);
  configure(alt,false,"100");batch(alt,"ALT-CHECK",days(90),"10");
  UUID patient=UUID.randomUUID(),o=orderOf(patient,PROD,"ACTIVE",null),other=orderOf(patient,held,"CANCELLED","HELD");
  orderOf(patient,stopped,"CANCELLED","DISCONTINUED");orderOf(UUID.randomUUID(),stopped,"ACTIVE",null);
  UUID s=id(dispense.proposeSubstitution(pharm,k(),o,new DispenseService.NewSubstitution(alt,"synthetic reason","1","TABLET","2")),"substitutionId");
  dispense.decideSubstitution(second,k(),s,new DispenseService.Decide(true));
  UUID d=id(dispense.reserve(pharm,k(),new DispenseService.Reserve(o,alt,"1",UNIT,LOC,s,"LOW_STOCK")),"dispenseId");
  m08.interactions=null;
  assertEquals("substitute_check_unavailable",refused(()->dispense.requestRelease(pharm,k(),d)),"an unread list is never a pass");
  // A stopped order and another patient's order are not compared; an order on hold is.
  var pairs=List.of(new ReleaseAuthority.InteractionPair(Set.of(alt),Set.of(held,stopped),"MAJOR","SYN_CODE","OVERRIDE_REQUIRED"));
  m08.interactions=new ReleaseAuthority.InteractionList(true,1L,pairs,List.of("SYN_REASON"));
  Map<String,Object> seen=dispense.substituteCheck(pharm,s);
  assertEquals("FINDINGS",seen.get("status"));
  assertTrue(seen.get("findings").toString().contains(other.toString()));
  assertFalse(seen.get("findings").toString().contains(stopped));
  String digest=(String)seen.get("digest");
  assertEquals("substitute_check_not_acknowledged",refused(()->dispense.requestRelease(pharm,k(),d)));
  assertEquals("substitute_override_required",refused(()->dispense.requestRelease(pharm,k(),d,new DispenseService.ReleaseRequest(null,digest,null,null))));
  m08.allergy="HAS_ALLERGIES";
  assertEquals("substitute_check_changed",refused(()->dispense.requestRelease(pharm,k(),d,new DispenseService.ReleaseRequest(null,digest,"SYN_REASON","synthetic reason"))),"an allergy recorded since is read first");
  String again=(String)dispense.substituteCheck(pharm,s).get("digest");
  dispense.requestRelease(pharm,k(),d,new DispenseService.ReleaseRequest(null,again,"SYN_REASON","synthetic reason"));
  assertEquals("SYN_REASON",scalar("SELECT details->>'substituteOverrideReasonCode' FROM medicuria_pharmacy.audit_events WHERE aggregate_id=? AND action='RELEASE_TICKET_ISSUED'",d));
 }
 @Test void aControlledMedicineIsReleasedByAPharmacistNeverByATechnician(){
  configure(PROD,true,"100");batch(PROD,"TECH-3",days(90),"10");Actor tech=technician(),other=technician();
  UUID d=prepared(order("1"),"1");
  assertEquals("pharmacist_required",refused(()->dispense.consume(tech,k(),d)));
  assertEquals("pharmacist_required",refused(()->dispense.consume(other,k(),d)));
  dispense.consume(second,k(),d);
  assertEquals("witness_required",refused(()->dispense.handover(tech,k(),d,hand("1",null))),"the witness stays");
 }
 @Test void theHospitalCanSwitchTechnicianDispensingOff(){
  configure();batch(PROD,"TECH-4",days(90),"10");Actor tech=technician();
  UUID d=id(dispense.reserve(tech,k(),res(order("1"),"1")),"dispenseId");
  assertEquals("invalid_code",refused(()->config.propose(maker,k(),"DISPENSING",new ConfigService.Propose("TECHNICIAN_MAY_DISPENSE",Map.of("codes",List.of("NO")),"synthetic test citation"))));
  active("DISPENSING","TECHNICIAN_MAY_DISPENSE",Map.of("required",false));
  assertEquals("technician_dispensing_off",refused(()->dispense.requestRelease(tech,k(),d)));
  dispense.requestRelease(pharm,k(),d); // a pharmacist is not touched by the setting
  assertEquals("technician_dispensing_off",refused(()->dispense.prepare(tech,k(),d,new DispenseService.Prepare(List.of("SYN_CHECK_A","SYN_CHECK_B")))));
 }

 @Test void withEmptyConfigurationTheModuleRefusesToAct(){
  UUID o=order("5");
  assertEquals("product_control_not_configured",refused(()->dispense.reserve(pharm,k(),res(o,"1"))),"no rule never means allow");
  UUID b=id(stock.createBatch(pharm,k(),new StockService.NewBatch(PROD,"B0",days(30).toString(),UNIT)),"batchId");
  assertEquals("movement_reasons_not_configured",refused(()->stock.proposeMovement(pharm,k(),new StockService.NewMovement("RECEIPT",b,LOC,"1","S","SYN_RECEIPT"))));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_pharmacy.governed_config_versions WHERE cell_id=?",cell),"nothing ships");
  assertEquals(false,body(exceptions.sweep(pharm,k())).get("configured"),"no timers: the clock does nothing");
 }

 @Test void fullLifecycleUsesFefoAndBindsTheTicketToTheSafetyRevision(){
  configure();
  UUID late=batch(PROD,"LATE",days(90),"10"),early=batch(PROD,"EARLY",days(10),"10");
  UUID o=order("3");
  Reply r=dispense.reserve(pharm,k(),res(o,"3"));
  assertEquals(early,id(r,"batchId"),"first expiring first out");
  UUID d=id(r,"dispenseId");
  same("3",bal(early,"reserved"));same("10",bal(early,"on_hand"));same("0",bal(late,"reserved"));
  m08.safetyRevision=11;
  dispense.requestRelease(pharm,k(),d);
  assertEquals("11",scalar("SELECT safety_revision::text FROM medicuria_pharmacy.release_tickets WHERE dispense_id=? AND status='ISSUED'",d));
  assertEquals("preparation_checks_incomplete",refused(()->dispense.prepare(pharm,k(),d,new DispenseService.Prepare(List.of("SYN_CHECK_A")))));
  dispense.prepare(pharm,k(),d,new DispenseService.Prepare(List.of("SYN_CHECK_A","SYN_CHECK_B")));
  assertEquals("release_authorization_required",refused(()->dispense.handover(pharm,k(),d,hand("3",null))),"a reservation is never permission");
  assertEquals("AUTHORIZED",body(dispense.consume(pharm,k(),d)).get("outcome"));
  assertEquals("AUTHORIZED",body(dispense.consume(pharm,k(),d)).get("outcome"),"repeat returns the durable decision and consumes nothing");
  assertEquals("CONSUMED",scalar("SELECT status FROM medicuria_pharmacy.release_tickets WHERE dispense_id=? AND status<>'EXPIRED'",d));
  assertEquals("handover_quantity_mismatch",refused(()->dispense.handover(pharm,k(),d,hand("2",null))));
  m08.handoverRefusal="patient_deceased";
  try{assertEquals("patient_deceased",refused(()->dispense.handover(pharm,k(),d,hand("3",null))),"a death of a moment ago, before its stop message arrived");}finally{m08.handoverRefusal=null;}
  int confirmedBefore=m08.confirmed.get();
  m08.failConfirm=true;
  assertEquals(false,body(dispense.handover(pharm,k(),d,hand("3",null))).get("m08Confirmed"),"the local handover is durable even when M08 cannot be told");
  m08.failConfirm=false;
  assertEquals(true,body(dispense.retryConfirmation(pharm,k(),d)).get("m08Confirmed"));
  assertEquals(true,body(dispense.retryConfirmation(pharm,k(),d)).get("m08Confirmed"));
  assertEquals(confirmedBefore+1,m08.confirmed.get(),"confirmed once");
  same("7",bal(early,"on_hand"));same("0",bal(early,"reserved"));
  assertEquals("already_handed_over",refused(()->dispense.handover(pharm,k(),d,hand("3",null))),"H03");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_pharmacy.stock_ledger WHERE dispense_id=? AND entry_type='DISPENSE'",d));
  assertEquals("reconciler_must_be_independent",refused(()->dispense.reconcile(pharm,k(),d)));
  assertEquals("RECONCILED",body(dispense.reconcile(second,k(),d)).get("status"));
  Map<String,Object> f=dispense.fhir(pharm,d);
  assertEquals("MedicationDispense",f.get("resourceType"));assertEquals("completed",f.get("status"));assertEquals("MedicationRequest/"+o,((Map<?,?>)((List<?>)f.get("authorizingPrescription")).getFirst()).get("reference"));
  assertEquals("EARLY",((Map<?,?>)((Map<?,?>)((List<?>)f.get("contained")).getFirst()).get("batch")).get("lotNumber"));
  verifyAuditChain();
 }
 void verifyAuditChain(){
  var rows=new JdbcTemplate(PgFixture.admin()).queryForList("SELECT seq,prev_hash,event_hash,authorization_ref FROM medicuria_pharmacy.audit_events WHERE cell_id=? AND facility_id=? ORDER BY seq",cell,fac);
  assertFalse(rows.isEmpty());
  String prev="0".repeat(64);long seq=0;
  for(var r:rows){
   assertEquals(++seq,((Number)r.get("seq")).longValue());
   assertEquals(prev,r.get("prev_hash").toString().trim());
   assertEquals("SYNTHETIC-TEST-AUTH-0001",r.get("authorization_ref"),"every command records the authorization reference");
   prev=r.get("event_hash").toString().trim();
  }
 }

 @Test void fefoSkipsExpiredQuarantinedAndRecalledAndNamesAShortFirstBatch(){
  configure();
  batch(PROD,"EXPIRED",days(-1),"5");
  batch(PROD,"TODAY",days(0),"5");
  UUID q=batch(PROD,"QUAR",days(3),"5"),rec=batch(PROD,"REC",days(4),"5");
  UUID shortB=batch(PROD,"SHORT",days(5),"2"),good=batch(PROD,"GOOD",days(6),"9");
  stock.quarantine(pharm,k(),q,new StockService.Hold("synthetic hold"));
  stock.recall(pharm,k(),rec,new StockService.Hold("synthetic recall"));
  UUID o=order("20");
  Violation v=assertThrows(Violation.class,()->dispense.reserve(pharm,k(),res(o,"3")));
  assertEquals("fefo_batch_insufficient",v.code());assertEquals(List.of(shortB.toString(),"2.0000"),v.details());
  assertEquals(shortB,id(dispense.reserve(pharm,k(),res(o,"2")),"batchId"),"partial dispensing under its own id");
  assertEquals(good,id(dispense.reserve(pharm,k(),res(o,"3")),"batchId"));
  assertEquals("approver_must_be_independent",refused(()->stock.releaseQuarantine(pharm,k(),q)));
  stock.releaseQuarantine(second,k(),q);
  UUID both=batch(PROD,"BOTH",days(7),"5");
  stock.quarantine(pharm,k(),both,new StockService.Hold("synthetic hold"));stock.recall(pharm,k(),both,new StockService.Hold("synthetic recall"));
  assertEquals("batch_recalled",refused(()->stock.releaseQuarantine(second,k(),both)),"a passed inspection does not free a recalled batch");
  assertEquals("23514",attempt(pharm,"UPDATE medicuria_pharmacy.batches SET status='ACTIVE' WHERE batch_id=?",rec),"RECALLED is terminal");
  assertEquals("42501",attempt(pharm,"UPDATE medicuria_pharmacy.batches SET expiry_date=expiry_date+365 WHERE batch_id=?",good),"expiry is set once");
 }

 @Test void aggregateQuantityDispenseLimitWitnessAndSubstitutionAreEnforced(){
  configure(PROD,true,"4");
  UUID b=batch(PROD,"B",days(30),"50");
  UUID o=order("6");
  assertEquals("dispense_limit_exceeded",refused(()->dispense.reserve(pharm,k(),res(o,"5"))));
  reserved(o,"4");
  assertEquals("order_quantity_exceeded",refused(()->dispense.reserve(pharm,k(),res(o,"3"))));
  UUID d2=prepared(o,"2");
  // A controlled medicine: the person who prepared it never takes its release decision, in the service and in the database.
  assertEquals("release_approver_must_be_independent",refused(()->dispense.consume(pharm,k(),d2)));
  assertEquals("23514",attempt(pharm,"UPDATE medicuria_pharmacy.dispenses SET status='CONSUME_PENDING' WHERE dispense_id=?",d2));
  assertEquals("23514",attempt(pharm,"UPDATE medicuria_pharmacy.dispenses SET status='CONSUME_PENDING',release_checked_by=prepared_by WHERE dispense_id=?",d2));
  dispense.consume(second,k(),d2);
  assertEquals("witness_required",refused(()->dispense.handover(pharm,k(),d2,hand("2",null))));
  assertEquals("witness_must_be_independent",refused(()->dispense.handover(pharm,k(),d2,hand("2",pharm.id()))));
  assertEquals("23514",attempt(pharm,"INSERT INTO medicuria_pharmacy.handovers(cell_id,facility_id,dispense_id,source,recipient_ref,recipient_check_code,quantity,instructions_acknowledged,actor_id,occurred_at) VALUES (?,?,?,'NORMAL','R','C',2,true,?,now())",cell,fac,d2,pharm.id()),"the database also requires the witness");
  assertEquals("witness_not_confirmed",refused(()->dispense.handover(pharm,k(),d2,hand("2",second.id()))),"a name alone is not a witness");
  for(String wrong:List.of("x.y",proof(new byte[32],second.id(),WitnessPin.PURPOSE,d2,pharm.id(),Instant.now().plusSeconds(120)),
    proof(WITNESS_KEY,second.id(),"MEDICATION_WITNESS",d2,pharm.id(),Instant.now().plusSeconds(120)),proof(WITNESS_KEY,second.id(),WitnessPin.PURPOSE,d2,pharm.id(),Instant.now().minusSeconds(5)),
    proof(maker.id(),d2,pharm.id()),proof(second.id(),UUID.randomUUID(),pharm.id()),proof(second.id(),d2,maker.id())))
   assertEquals("witness_pin_refused",refused(()->dispense.handover(pharm,k(),d2,witnessed("2",second.id(),wrong))));
  assertEquals("23514",attempt(pharm,"INSERT INTO medicuria_pharmacy.handovers(cell_id,facility_id,dispense_id,source,recipient_ref,recipient_check_code,quantity,instructions_acknowledged,witness_id,actor_id,occurred_at) VALUES (?,?,?,'NORMAL','R','C',2,true,?,?,now())",cell,fac,d2,second.id(),pharm.id()),"the database also asks for the witness's confirmation");
  UUID retry=k();
  dispense.handover(pharm,retry,d2,witnessed("2",second.id(),proof(second.id(),d2,pharm.id())));
  // The reply was lost: the witness types the PIN again and the same hand-over is answered, not repeated.
  dispense.handover(pharm,retry,d2,witnessed("2",second.id(),proof(second.id(),d2,pharm.id())));
  assertEquals("1",scalar("SELECT count(*)::text FROM medicuria_pharmacy.handovers WHERE dispense_id=? AND witness_proof_hash IS NOT NULL",d2));
  same("48",bal(b,"on_hand"));
  // substitution: maker-checker, bound to order version and product
  String alt="SYN-PROD-B";
  active("PRODUCT_CONTROL",alt,Map.of("controlled",false,"witnessRequired",false,"maxDispenseQuantity","4","unit",UNIT));
  batch(alt,"ALT",days(30),"5");
  UUID o2=order("2");
  assertEquals("substitution_required",refused(()->dispense.reserve(pharm,k(),new DispenseService.Reserve(o2,alt,"1",UNIT,LOC,null,"LOW_STOCK"))));
  UUID s=id(dispense.proposeSubstitution(pharm,k(),o2,new DispenseService.NewSubstitution(alt,"synthetic reason","1","TABLET","2")),"substitutionId");
  assertEquals("substitution_not_approved",refused(()->dispense.reserve(pharm,k(),new DispenseService.Reserve(o2,alt,"1",UNIT,LOC,s,"LOW_STOCK"))));
  assertEquals("approver_must_be_independent",refused(()->dispense.decideSubstitution(pharm,k(),s,new DispenseService.Decide(true))));
  assertEquals("23514",attempt(pharm,"UPDATE medicuria_pharmacy.substitution_approvals SET status='APPROVED',decided_by=requested_by,decided_at=now() WHERE substitution_id=?",s));
  dispense.decideSubstitution(second,k(),s,new DispenseService.Decide(true));
  assertNotNull(dispense.reserve(pharm,k(),new DispenseService.Reserve(o2,alt,"1",UNIT,LOC,s,"LOW_STOCK")));
 }

 Map<String,Object> queued(UUID o){return dispense.queue(pharm).stream().filter(r->o.equals(r.get("orderRef"))).findFirst().orElseThrow();}
 UUID given(UUID o,String q){
  UUID d=prepared(o,q);dispense.consume(second,k(),d);dispense.handover(pharm,k(),d,hand(q,null));
  return d;
 }
 @Test void aPartSupplyKeepsWaitingUntilTheWholeQuantityWasGiven(){
  configure();batch(PROD,"PART",days(90),"10");
  UUID o=order("3");
  given(o,"1");
  assertEquals(true,queued(o).get("waiting"));same("1",queued(o).get("suppliedQuantity").toString());
  given(o,"2");
  assertEquals(false,queued(o).get("waiting"));assertNotNull(queued(o).get("suppliedAt"));
  UUID next=order("1");
  assertEquals(next,dispense.queue(pharm).getFirst().get("orderRef"),"what is still to give comes first");
  assertEquals("1",queued(next).get("waitingTotal").toString());
 }
 @Test void aNewPrescriptionIsNeverHiddenBehindOldOnes(){
  configure();
  for(int i=0;i<DispenseService.QUEUE_LIMIT;i++)order("1");
  UUID newest=order("1");
  assertEquals(true,queued(newest).get("waiting"));
  assertEquals(DispenseService.QUEUE_LIMIT,dispense.queue(pharm).size());
  assertEquals(String.valueOf(DispenseService.QUEUE_LIMIT+1),queued(newest).get("waitingTotal").toString());
 }
 @Test void aReadyMedicineThatIsNeverCollectedIsReleasedAndThePrescriberIsTold(){
  configure();UUID b=batch(PROD,"NEVER",days(90),"10");
  UUID o=order("2"),d=prepared(o,"2");
  dispense.consume(second,k(),d);
  assertEquals("release_reason_required",refused(()->dispense.releaseReservation(pharm,k(),d)));
  int before=m08.stops.get();
  assertEquals(true,body(dispense.releaseReservation(pharm,k(),d,new DispenseService.ReleaseReservation("synthetic: no money"))).get("m08Told"));
  assertEquals(before+1,m08.stops.get());assertEquals(false,m08.lastOccurred);
  same("0",bal(b,"reserved"));same("10",bal(b,"on_hand"));
  assertEquals(true,queued(o).get("waiting"));
  assertNotNull(given(o,"2"),"it can be given later");
 }
 /** Stock put back before the second check: the prescribing service hears it at once, or before the next release when it did not answer. */
 @Test void stockPutBackBeforeTheSecondCheckEndsTheTicketAtThePrescribingService(){
  configure();batch(PROD,"FREED",days(90),"10");
  UUID o=order("2"),first=prepared(o,"2");
  m08.ended.clear();m08.away=true;
  try{assertEquals("RESERVATION_RELEASED",body(dispense.releaseReservation(pharm,k(),first)).get("status"),"the stock is free even when nobody answers");}finally{m08.away=false;}
  assertEquals(List.of(),m08.ended);
  UUID second=prepared(o,"2");
  assertEquals(List.of(first),m08.ended,"said before the new release is asked");
  m08.ended.clear();
  dispense.releaseReservation(pharm,k(),second);
  assertTrue(m08.ended.contains(second),"said at once");
  UUID never=reserved(o,"2");m08.ended.clear();
  dispense.releaseReservation(pharm,k(),never);
  assertFalse(m08.ended.contains(never),"without a ticket there is nothing to end");
 }
 @Test void notSuppliedTakesThePrescriptionOffTheListAndTheDoctorReadsWhy(){
  configure();batch(PROD,"NOSUP",days(90),"10");
  UUID o=order("2"),d=reserved(o,"1");
  var why=new SupplyService.NotSupplied("NO_MONEY",null);
  assertEquals("reservation_open",refused(()->supply.notSupplied(pharm,k(),o,why)));
  dispense.releaseReservation(pharm,k(),d);
  assertEquals("invalid_code",refused(()->supply.notSupplied(pharm,k(),o,new SupplyService.NotSupplied("SYN_UNKNOWN",null))));
  supply.notSupplied(pharm,k(),o,why);
  assertEquals(false,queued(o).get("waiting"));assertEquals("NO_MONEY",queued(o).get("notSuppliedReason"));
  assertEquals("NO_MONEY",((Map<?,?>)((List<?>)dispense.orderCare(pharm,o).get("notSupplied")).getFirst()).get("reasonCode"));
  reserved(o,"1");
  assertEquals(true,queued(o).get("waiting"),"a new reservation puts it back");
 }
 @Test void aMedicineGivenToTheWrongPersonCanBeGivenToTheRightOne(){
  configure();UUID b=batch(PROD,"WRONG",days(90),"10");
  UUID o=order("2"),d=given(o,"2");
  assertEquals("pharmacist_required",refused(()->supply.givenInError(technician(),k(),d,new SupplyService.GivenInError("synthetic mix-up","Synthetic Other"))));
  int before=m08.errors.get();
  assertEquals(true,body(supply.givenInError(pharm,k(),d,new SupplyService.GivenInError("synthetic mix-up","Synthetic Other"))).get("m08Told"));
  assertEquals(before+1,m08.errors.get());
  assertEquals("already_recorded",refused(()->supply.givenInError(pharm,k(),d,new SupplyService.GivenInError("synthetic again","Synthetic Other"))));
  assertEquals(true,queued(o).get("waiting"));same("8",bal(b,"on_hand"));
  given(o,"2");
  same("6",bal(b,"on_hand"));assertEquals(false,queued(o).get("waiting"));
  verifyAuditChain();
 }
 @Test void aReturnedMedicineIsDestroyedUnlessSomeonePutsItBack(){
  configure();active("MOVEMENT_REASONS","RETURN",Map.of("codes",List.of("SYN_RETURN")));
  UUID b=batch(PROD,"BACK",days(90),"10"),d=given(order("3"),"3");
  assertEquals("return_more_than_given",refused(()->stock.proposeMovement(pharm,k(),new StockService.NewMovement("RETURN",b,LOC,"4","SYN-SOURCE","SYN_RETURN",d,null))));
  Reply lost=stock.proposeMovement(pharm,k(),new StockService.NewMovement("RETURN",b,LOC,"1","SYN-SOURCE","SYN_RETURN",d,null));
  assertEquals("DESTROY",body(lost).get("returnOutcome"));
  stock.decideMovement(second,k(),id(lost,"movementId"),new StockService.Decide(true,null));
  same("7",bal(b,"on_hand"));
  Reply back=stock.proposeMovement(pharm,k(),new StockService.NewMovement("RETURN",b,LOC,"2","SYN-SOURCE","SYN_RETURN",d,"BACK_TO_STOCK"));
  stock.decideMovement(second,k(),id(back,"movementId"),new StockService.Decide(true,null));
  same("9",bal(b,"on_hand"));
 }
 @Test void aReturnWithoutItsSupplySaysWhoseItIsAndADoubtfulOneNeverGoesBackToStock(){
  configure();active("MOVEMENT_REASONS","RETURN",Map.of("codes",List.of("SYN_RETURN")));
  UUID b=batch(PROD,"LOOSE",days(90),"10"),patient=UUID.randomUUID();
  assertEquals("return_details_required",refused(()->stock.proposeMovement(pharm,k(),new StockService.NewMovement("RETURN",b,LOC,"1","SYN-SOURCE","SYN_RETURN"))));
  assertEquals("return_not_for_stock",refused(()->stock.proposeMovement(pharm,k(),new StockService.NewMovement("RETURN",b,LOC,"1","SYN-SOURCE","SYN_RETURN",null,"BACK_TO_STOCK","UNKNOWN",patient,null))));
  Reply apart=stock.proposeMovement(pharm,k(),new StockService.NewMovement("RETURN",b,LOC,"1","SYN-SOURCE","SYN_RETURN",null,null,"DAMAGED",patient,null));
  assertEquals("QUARANTINE",body(apart).get("returnOutcome"));
  stock.decideMovement(second,k(),id(apart,"movementId"),new StockService.Decide(true,null));
  assertEquals("1.0000",scalar("SELECT on_hand::text FROM medicuria_pharmacy.stock_balances WHERE batch_id=? AND location_code='QUARANTINE'",b));
  assertEquals("10.0000",scalar("SELECT on_hand::text FROM medicuria_pharmacy.stock_balances WHERE batch_id=? AND location_code='"+LOC+"'",b));
  // Only a quarantined return may enter another place than its request names: one for the shelf never does, whatever is written.
  Reply shelf=stock.proposeMovement(pharm,k(),new StockService.NewMovement("RETURN",b,LOC,"1","SYN-SOURCE","SYN_RETURN",null,"BACK_TO_STOCK","SEALED_GOOD",patient,null));
  stock.decideMovement(second,k(),id(shelf,"movementId"),new StockService.Decide(true,null));
  assertEquals("11.0000",scalar("SELECT on_hand::text FROM medicuria_pharmacy.stock_balances WHERE batch_id=? AND location_code='"+LOC+"'",b));
  assertEquals("23514",attempt(second,"INSERT INTO medicuria_pharmacy.stock_ledger(entry_id,cell_id,facility_id,batch_id,location_code,entry_type,on_hand_delta,reserved_delta,movement_id,actor_id) VALUES (?,?,?,?,'QUARANTINE','RETURN',1,0,?,?)",UUID.randomUUID(),cell,fac,b,id(shelf,"movementId"),second.id()),"the entry repeats the place of its request");
 }
 @Test void theDoctorIsToldOfAQuestionOnceAndALostMessageIsSentAgain(){
  UUID o=order("5");m08.away=true;
  Reply asked=dispense.askDoctor(pharm,k(),o,new DispenseService.AskDoctor("DOSE","synthetic question",null));UUID q=id(asked,"questionId");
  assertEquals(false,body(asked).get("doctorTold"));
  m08.away=false;
  assertEquals(true,dispense.tellAgain(pharm,k(),q).get("doctorTold"));assertTrue(m08.told.contains(q));
  assertNotNull(dispense.questionsOf(pharm,o).getFirst().get("doctorToldAt"));
  m08.away=true;assertEquals(true,dispense.tellAgain(pharm,k(),q).get("doctorTold"),"already told: M08 is not asked again");
  verifyAuditChain();
 }
 /** V1580: another strength has its own dose and quantity, and never more than the approved quantity of it is given. */
 @Test void aChangedMedicineNeedsItsOwnDoseAndQuantity(){
  String alt="SYN-PROD-B";configure(alt,false,"100");batch(alt,"ALT-DOSE",days(90),"20");
  UUID o=order("10");
  assertEquals("substitution_dose_required",refused(()->dispense.proposeSubstitution(pharm,k(),o,new DispenseService.NewSubstitution(alt,"synthetic reason"))));
  UUID s=id(dispense.proposeSubstitution(pharm,k(),o,new DispenseService.NewSubstitution(alt,"synthetic reason","1","TABLET","5")),"substitutionId");
  dispense.decideSubstitution(second,k(),s,new DispenseService.Decide(true));
  assertNotNull(refused(()->dispense.reserve(pharm,k(),new DispenseService.Reserve(o,alt,"6",UNIT,LOC,s,null))));
  UUID d=id(dispense.reserve(pharm,k(),new DispenseService.Reserve(o,alt,"5",UNIT,LOC,s,null)),"dispenseId");
  assertEquals("10.0000",scalar("SELECT covers_quantity::text FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d),"5 of the new one are the whole prescription");
 }
 @Test void anApprovedSubstituteNeedsNoSecondPersonWhenTheHospitalSaysSo(){
  configure();active("DISPENSING",DispenseService.SUBSTITUTION_SECOND_PERSON,Map.of("codes",List.of("NEVER")));
  UUID s=id(dispense.proposeSubstitution(pharm,k(),order("1"),new DispenseService.NewSubstitution("SYN-PROD-B","synthetic reason","1","TABLET","1")),"substitutionId");
  dispense.decideSubstitution(pharm,k(),s,new DispenseService.Decide(true));
  assertEquals("APPROVED",scalar("SELECT status FROM medicuria_pharmacy.substitution_approvals WHERE substitution_id=?",s));
 }
 @Test void wardStockGoesDownOnceForEachDose(){
  configure();UUID b=batch(PROD,"WARD",days(90),"10"),o=order("4"),dose=UUID.randomUUID();
  Actor nurse=actor(UUID.randomUUID(),Set.of(Perm.ORDER_CARE_READ));
  assertEquals(1,((List<?>)supply.wardStock(nurse,o).get("places")).size());
  supply.useWardStock(nurse,k(),new SupplyService.WardUse(dose,o,LOC,"1"));
  assertEquals("already_recorded",refused(()->supply.useWardStock(nurse,k(),new SupplyService.WardUse(dose,o,LOC,"1"))));
  same("9",bal(b,"on_hand"));
  assertEquals("WARD_USE",stock.dispensesOfBatch(pharm,b).getFirst().get("status"));
 }
 @Test void theControlledRegisterCarriesTheOpeningAndTheRunningBalance(){
  configure(PROD,true,"4");
  batch(PROD,"REG",days(90),"10");
  var today=java.time.LocalDate.now(ZoneOffset.UTC).toString();
  var page=(Map<?,?>)((List<?>)supply.register(pharm,today,today).get("medicines")).getFirst();
  same("0",page.get("opening").toString());same("10",page.get("closing").toString());
  assertEquals("invalid_period",refused(()->supply.register(pharm,today,"2020-01-01")));
 }

 @Test void theHandoverCarriesTheTimeOfTheServer(){
  configure();batch(PROD,"CLOCK-1",days(90),"10");
  UUID d=prepared(order("1"),"1");dispense.consume(second,k(),d);
  dispense.handover(pharm,k(),d,new DispenseService.Handover("SYN-RECIPIENT","SYN_ID_CHECK","1",true,null,"2020-01-01T00:00:00Z"));
  assertEquals("true",scalar("SELECT (abs(extract(epoch FROM occurred_at-now()))<120)::text FROM medicuria_pharmacy.handovers WHERE dispense_id=?",d));
  assertEquals("2020-01-01T00:00:00Z",scalar("SELECT details->>'workstationTime' FROM medicuria_pharmacy.audit_events WHERE aggregate_id=? AND action='HANDED_OVER'",d));
 }
 @Test void aControlledMedicineAlwaysHasAWitnessRule(){
  Map<String,Object> loose=Map.of("controlled",true,"witnessRequired",false,"maxDispenseQuantity","4","unit",UNIT);
  assertEquals("controlled_needs_witness",refused(()->config.propose(maker,k(),"PRODUCT_CONTROL",new ConfigService.Propose(PROD,loose,"synthetic citation"))));
  assertEquals("23514",attempt(maker,"INSERT INTO medicuria_pharmacy.governed_config_versions(config_id,cell_id,facility_id,kind,config_key,version,body,body_sha,source_citation,status,proposed_by) "+
   "VALUES (gen_random_uuid(),?,?,'PRODUCT_CONTROL','SYN-LOOSE',1,'{\"controlled\":true,\"witnessRequired\":false}'::jsonb,repeat('0',64),'synthetic citation','PROPOSED',?)",cell,fac,maker.id()));
 }

 @Test void stockMovesToAnotherStoreOnceASecondPersonAgrees(){
  configure();UUID b=batch(PROD,"SYN-T1",days(60),"10");
  UUID t=id(stock.proposeTransfer(pharm,k(),new StockService.NewTransfer(b,LOC,"SYN-LOC-B","4","Ward store is low")),"transferId");
  assertEquals("approver_must_be_independent",refused(()->stock.decideTransfer(pharm,k(),t,new StockService.Decide(true,null))));
  stock.decideTransfer(second,k(),t,new StockService.Decide(true,null));
  assertEquals("4",scalar("SELECT trim_scale(on_hand)::text FROM medicuria_pharmacy.stock_balances WHERE batch_id=? AND location_code='SYN-LOC-B'",b));
  assertEquals("6",scalar("SELECT trim_scale(on_hand)::text FROM medicuria_pharmacy.stock_balances WHERE batch_id=? AND location_code=?",b,LOC));
 }
 /** Starts, counts and explains one batch; returns the count waiting for the second person. */
 private UUID counted(UUID batch,String found){
  UUID c=id(counts.startCount(pharm,k(),new CountsCounsellingService.StartCount(PROD,LOC)),"countId");
  var line=List.of(new CountsCounsellingService.CountLineInput(batch,LOC,found,null,null));
  assertEquals("NEEDS_REASONS",body(counts.submitCount(pharm,k(),c,new CountsCounsellingService.SubmitCount(line))).get("status"));
  var why=List.of(new CountsCounsellingService.CountLineInput(batch,LOC,null,"MISCOUNT","Counted twice, same figure"));
  assertEquals("WAITING_APPROVAL",body(counts.countReasons(pharm,k(),c,new CountsCounsellingService.CountReasons(why))).get("status"));
  return c;
 }
 @Test void aCountChangesTheStockOnceAndOnlyWhenASecondPersonAgrees(){
  configure();
  active("MOVEMENT_REASONS","ADJUST_OUT",Map.of("codes",List.of("COUNT_LOSS")));active("MOVEMENT_REASONS","ADJUST_IN",Map.of("codes",List.of("COUNT_GAIN")));
  UUID b=batch(PROD,"SYN-C1",days(60),"10");
  UUID key=k();var start=new CountsCounsellingService.StartCount(PROD,LOC);
  UUID empty=id(counts.startCount(pharm,key,start),"countId");
  assertEquals(empty,id(counts.startCount(pharm,key,start),"countId"),"a repeated request starts no second count");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_pharmacy.stock_count_lines WHERE count_id=? AND expected_on_hand=10 AND expiry_date=?",empty,java.sql.Date.valueOf(days(60))));
  UUID less=counted(b,"8");
  same("10",bal(b,"on_hand"));
  assertEquals("approver_must_be_independent",refused(()->counts.decideCount(pharm,k(),less,new CountsCounsellingService.DecideCount(true,null))));
  UUID agree=k();
  counts.decideCount(second,agree,less,new CountsCounsellingService.DecideCount(true,null));counts.decideCount(second,agree,less,new CountsCounsellingService.DecideCount(true,null));
  same("8",bal(b,"on_hand"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_pharmacy.movement_requests WHERE batch_id=? AND movement_type='ADJUST_OUT' AND reason_code='COUNT_LOSS'",b));
  counts.decideCount(second,k(),counted(b,"9"),new CountsCounsellingService.DecideCount(true,null));
  same("9",bal(b,"on_hand"));
  counts.decideCount(second,k(),counted(b,"5"),new CountsCounsellingService.DecideCount(false,"count again"));
  same("9",bal(b,"on_hand"));
  same("9",scalar("SELECT sum(on_hand_delta)::text FROM medicuria_pharmacy.stock_ledger WHERE batch_id=?",b));
 }
 @Test void aCountDifferenceNeedsAReasonOfTheHospitalsOwnList(){
  configure();UUID b=batch(PROD,"SYN-C2",days(60),"10"),c=counted(b,"7"); // configure() lists only SYN_ADJ for stock taken out
  assertEquals("reason_not_configured",refused(()->counts.decideCount(second,k(),c,new CountsCounsellingService.DecideCount(true,null))));
  same("10",bal(b,"on_hand"));
 }
 /** Two people switch a rule off, with the medicines list there to read. */
 private void oneIsEnough(String rule,long version){
  NoNames.list=List.of();
  UUID asked=id(people.change(checker,k(),rule,new SecondPersonService.Change(false,version,"There is one pharmacist here")),"requestId");
  people.answer(second,k(),asked,new SecondPersonService.Answer(true));
 }
 private UUID out(UUID batch,String q){return id(stock.proposeMovement(pharm,k(),new StockService.NewMovement("ADJUST_OUT",batch,LOC,q,"SYN-SOURCE","SYN_ADJ")),"movementId");}
 @Test void aHospitalWithOnePharmacistFinishesItsStockWorkOnceItSaysOnePersonIsEnough(){
  configure();
  UUID b=batch(PROD,"SYN-ONE",days(60),"10"),mv=out(b,"1");
  assertEquals(true,((Map<?,?>)people.read(pharm).get("stock")).get("required"),"two people until the hospital says otherwise");
  assertEquals("approver_must_be_independent",refused(()->stock.decideMovement(pharm,k(),mv,new StockService.Decide(true,null))));
  assertEquals("permission_denied",refused(()->people.change(actor(UUID.randomUUID(),Set.of(Perm.READ,Perm.STOCK_APPROVE)),k(),"stock",new SecondPersonService.Change(false,0L,"There is one pharmacist here"))));
  assertEquals("not_found",refused(()->people.change(checker,k(),"allergy",new SecondPersonService.Change(false,0L,"There is one pharmacist here"))));
  UUID key=k();var change=new SecondPersonService.Change(false,0L,"There is one pharmacist here");
  UUID asked=id(people.change(checker,key,"stock",change),"requestId");
  assertEquals(asked,id(people.change(checker,key,"stock",change),"requestId"),"a repeated request asks once");
  assertEquals("second_person_request_waiting",refused(()->people.change(second,k(),"stock",change)));
  assertEquals("approver_must_be_independent",refused(()->people.answer(checker,k(),asked,new SecondPersonService.Answer(true))),"nobody switches the second person off alone");
  assertEquals("23514",attempt(checker,"UPDATE medicuria_pharmacy.second_person_requests SET approved=true,decided_by=requested_by,decided_at=now() WHERE request_id=?",asked));
  assertEquals("23514",attempt(checker,"INSERT INTO medicuria_pharmacy.second_person_rules(cell_id,facility_id,rule,version,required,reason,changed_by,command_id,request_id) VALUES (?,?,'STOCK',1,false,'There is one pharmacist here',?,?,?)",cell,fac,checker.id(),k(),asked));
  assertEquals("approver_must_be_independent",refused(()->stock.decideMovement(pharm,k(),mv,new StockService.Decide(true,null))),"a request changes nothing yet");
  NoNames.list=List.of();
  people.answer(second,k(),asked,new SecondPersonService.Answer(true));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_pharmacy.second_person_rules WHERE cell_id=?",cell),"one version");
  assertEquals("stale_version",refused(()->people.change(checker,k(),"stock",change)));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_pharmacy.audit_events WHERE cell_id=? AND aggregate_type='SECOND_PERSON_RULE' AND to_status='ONE_PERSON'",cell));
  stock.decideMovement(pharm,k(),mv,new StockService.Decide(true,null));
  same("9",bal(b,"on_hand"));
  assertEquals("true",scalar("SELECT single_person_allowed::text FROM medicuria_pharmacy.movement_requests WHERE movement_id=?",mv));
  assertEquals("true",scalar("SELECT details->>'singlePerson' FROM medicuria_pharmacy.audit_events WHERE aggregate_id=? AND action='APPROVED'",mv),"the activity log says that one person did both steps");
  UUID t=id(stock.proposeTransfer(pharm,k(),new StockService.NewTransfer(b,LOC,"SYN-LOC-2","2","nearer to the counter")),"transferId");
  stock.decideTransfer(pharm,k(),t,new StockService.Decide(true,null));
  same("9",scalar("SELECT sum(on_hand)::text FROM medicuria_pharmacy.stock_balances WHERE batch_id=?",b));
  stock.quarantine(pharm,k(),b,new StockService.Hold("synthetic check"));stock.releaseQuarantine(pharm,k(),b);
  assertEquals("ACTIVE",scalar("SELECT status FROM medicuria_pharmacy.batches WHERE batch_id=?",b));
  // each rule stands on its own, and nobody but the trigger writes the stamp
  UUID c=id(config.propose(pharm,k(),"MOVEMENT_REASONS",new ConfigService.Propose("RETURN",Map.of("codes",List.of("SYN_RET")),"synthetic citation")),"configId");
  assertEquals("reviewer_must_be_independent",refused(()->config.review(pharm,k(),c,new ConfigService.Review(true,null))));
  oneIsEnough("settings",0);
  assertEquals(true,config.list(pharm,"MOVEMENT_REASONS").stream().filter(r->c.equals(r.get("configId"))).findFirst().orElseThrow().get("ownProposalAllowed"));
  config.review(pharm,k(),c,new ConfigService.Review(true,null));
  people.change(checker,k(),"stock",new SecondPersonService.Change(true,1L,"A second pharmacist has come"));
  UUID later=out(b,"1");
  assertEquals("approver_must_be_independent",refused(()->stock.decideMovement(pharm,k(),later,new StockService.Decide(true,null))));
  assertEquals("23514",attempt(pharm,"UPDATE medicuria_pharmacy.movement_requests SET status='APPROVED',decided_by=proposed_by,decided_at=now(),single_person_allowed=true WHERE movement_id=?",later));
  assertEquals("42501",attempt(pharm,"UPDATE medicuria_pharmacy.second_person_rules SET required=false"));
 }
 @Test void aCountAProblemAndAClosedSupplyFollowTheirOwnRules(){
  configure();
  active("MOVEMENT_REASONS","ADJUST_OUT",Map.of("codes",List.of("COUNT_LOSS")));
  UUID b=batch(PROD,"SYN-ONE-C",days(60),"10"),c=counted(b,"8");
  oneIsEnough("stock",0);
  counts.decideCount(pharm,k(),c,new CountsCounsellingService.DecideCount(true,null));
  same("8",bal(b,"on_hand"));
  UUID d=prepared(order("2"),"2");
  dispense.consume(pharm,k(),d);dispense.handover(pharm,k(),d,hand("2",null));
  assertEquals("reconciler_must_be_independent",refused(()->dispense.reconcile(pharm,k(),d)));
  oneIsEnough("problems",0);
  dispense.reconcile(pharm,k(),d);
  assertEquals("RECONCILED",scalar("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d));
 }
 @Test void aControlledMedicineKeepsTwoPeopleWhateverTheSettingsSay(){
  configure("SYN-CTRL",true,"10");
  UUID b=batch("SYN-CTRL","SYN-CTRL-1",days(60),"10"),mv=out(b,"1");
  oneIsEnough("stock",0);oneIsEnough("settings",0);
  assertEquals("controlled_needs_two_people",refused(()->stock.decideMovement(pharm,k(),mv,new StockService.Decide(true,null))));
  assertEquals("23514",attempt(pharm,"UPDATE medicuria_pharmacy.movement_requests SET status='APPROVED',decided_by=proposed_by,decided_at=now() WHERE movement_id=?",mv));
  UUID ends=id(config.propose(pharm,k(),"PRODUCT_CONTROL",new ConfigService.Propose("SYN-CTRL",Map.of("controlled",false,"witnessRequired",false,"maxDispenseQuantity","10","unit",UNIT),"synthetic citation")),"configId");
  assertEquals("controlled_needs_two_people",refused(()->config.review(pharm,k(),ends,new ConfigService.Review(true,null))));
  assertEquals("witness_required",refused(()->stock.decideMovement(second,k(),mv,new StockService.Decide(true,null))),"two people, and the witness of the destruction");
  stock.decideMovement(second,k(),mv,destroyed(mv,second,UUID.randomUUID()));
  same("9",bal(b,"on_hand"));
 }
 /** A service of before V1589 knows neither the mark nor the witness: going back to it must not stop the destruction of an ordinary medicine. */
 @Test void anEarlierServiceStillDestroysAnOrdinaryMedicineButNoControlledOne(){
  configure("SYN-CTRL",true,"10");active("MOVEMENT_REASONS","ADJUST_OUT",Map.of("codes",List.of("EXPIRED_WRITE_OFF")));
  String before="UPDATE medicuria_pharmacy.movement_requests SET status='APPROVED',decided_by=?,decided_at=now() WHERE movement_id=?";
  UUID plain=id(stock.proposeMovement(pharm,k(),new StockService.NewMovement("ADJUST_OUT",batch("SYN-PLAIN","SYN-PLAIN-W",days(60),"10"),LOC,"2","SYN-SOURCE","EXPIRED_WRITE_OFF")),"movementId");
  UUID controlled=id(stock.proposeMovement(pharm,k(),new StockService.NewMovement("ADJUST_OUT",batch("SYN-CTRL","SYN-CTRL-W",days(60),"10"),LOC,"2","SYN-SOURCE","EXPIRED_WRITE_OFF")),"movementId");
  assertNotEquals("23514",attempt(second,before,second.id(),plain));
  assertEquals("23514",attempt(second,before,second.id(),controlled));
 }
 /** The approval of a destruction, with the PIN proof of its witness as the sign-in service signs it. */
 static StockService.DecideMovement destroyed(UUID movement,Actor approver,UUID witness){
  byte[] p=("v1|"+witness+"|"+WitnessPin.PURPOSE+"|"+WitnessPin.destructionHash(movement,approver.id())+"|"+Instant.now().plusSeconds(120).getEpochSecond()+"|"+UUID.randomUUID()).getBytes(java.nio.charset.StandardCharsets.UTF_8);
  var b=java.util.Base64.getUrlEncoder().withoutPadding();
  return new StockService.DecideMovement(true,null,witness,b.encodeToString(p)+"."+b.encodeToString(WitnessPin.hmac(WITNESS_KEY,p)));
 }
 Map<String,Object> moved(UUID movement){return stock.movements(pharm).stream().filter(r->movement.toString().equals(String.valueOf(r.get("movementId")))).findFirst().orElseThrow();}
 static final String APPROVE="UPDATE medicuria_pharmacy.movement_requests SET status='APPROVED',decided_by=?,decided_at=now(),controlled_medicine=false WHERE movement_id=?";
 /** Owner's safety rules, section 5: a controlled medicine is destroyed only in front of a third person. The register never calls the approver a witness. */
 @Test void aControlledMedicineIsDestroyedOnlyInFrontOfAWitness(){
  configure("SYN-CTRL",true,"10");active("MOVEMENT_REASONS","ADJUST_OUT",Map.of("codes",List.of("EXPIRED_WRITE_OFF","LOST")));
  active("MOVEMENT_REASONS","RETURN",Map.of("codes",List.of("SYN_RETURN")));
  UUID b=batch("SYN-CTRL","SYN-CTRL-W",days(60),"10"),witness=UUID.randomUUID();
  UUID mv=id(stock.proposeMovement(pharm,k(),new StockService.NewMovement("ADJUST_OUT",b,LOC,"2","SYN-SOURCE","EXPIRED_WRITE_OFF")),"movementId");
  assertEquals(true,moved(mv).get("witnessNeeded"));assertEquals(UNIT,moved(mv).get("unit"));assertEquals(days(60).toString(),moved(mv).get("expiryDate").toString());
  assertEquals("witness_required",refused(()->stock.decideMovement(second,k(),mv,new StockService.Decide(true,null))));
  for(Actor one:List.of(pharm,second))assertEquals("witness_must_be_independent",refused(()->stock.decideMovement(second,k(),mv,destroyed(mv,second,one.id()))));
  assertEquals("witness_not_confirmed",refused(()->stock.decideMovement(second,k(),mv,new StockService.DecideMovement(true,null,witness,null))));
  assertEquals("witness_pin_refused",refused(()->stock.decideMovement(second,k(),mv,destroyed(UUID.randomUUID(),second,witness))),"the proof belongs to one movement");
  assertEquals("witness_pin_refused",refused(()->stock.decideMovement(second,k(),mv,new StockService.DecideMovement(true,null,witness,proof(witness,mv,second.id())))),"a proof made for a hand-over is no proof here");
  // The database refuses the same, also when the service says that the medicine is not controlled.
  assertEquals("23514",attempt(second,APPROVE,second.id(),mv));
  assertEquals("23514",attempt(second,"UPDATE medicuria_pharmacy.movement_requests SET status='APPROVED',decided_by=?,decided_at=now() WHERE movement_id=?",second.id(),mv));
  for(UUID one:List.of(pharm.id(),second.id()))assertEquals("23514",attempt(second,"UPDATE medicuria_pharmacy.movement_requests SET status='APPROVED',decided_by=?,decided_at=now(),controlled_medicine=true,witness_id=?,witness_proof_hash=repeat('a',64),witnessed_at=now() WHERE movement_id=?",second.id(),one,mv));
  assertEquals("23514",attempt(second,"UPDATE medicuria_pharmacy.movement_requests SET status='APPROVED',decided_by=?,decided_at=now(),controlled_medicine=true,witness_id=? WHERE movement_id=?",second.id(),witness,mv),"a name without its proof");
  same("10",bal(b,"on_hand"));
  UUID key=k();
  stock.decideMovement(second,key,mv,destroyed(mv,second,witness));stock.decideMovement(second,key,mv,destroyed(mv,second,witness));
  same("8",bal(b,"on_hand"));
  assertEquals(witness.toString(),moved(mv).get("witnessId").toString());assertNotNull(moved(mv).get("witnessedAt"));assertEquals(false,moved(mv).get("witnessNeeded"));
  assertEquals(witness.toString(),scalar("SELECT details->>'witnessId' FROM medicuria_pharmacy.audit_events WHERE aggregate_id=? AND action='APPROVED'",mv));
  assertEquals("23514",attempt(second,"UPDATE medicuria_pharmacy.movement_requests SET witness_id=gen_random_uuid() WHERE movement_id=?",mv),"the witness is never changed afterwards");
  // A return that is not put back is a destruction too; it is rejected without a witness. A loss destroys nothing: it needs its two people only.
  UUID back=id(stock.proposeMovement(pharm,k(),new StockService.NewMovement("RETURN",b,LOC,"1","SYN-SOURCE","SYN_RETURN",null,"DESTROY","DAMAGED",UUID.randomUUID(),null)),"movementId");
  assertEquals("witness_required",refused(()->stock.decideMovement(second,k(),back,new StockService.Decide(true,null))));
  stock.decideMovement(second,k(),back,new StockService.Decide(false,"not this one"));
  UUID lost=id(stock.proposeMovement(pharm,k(),new StockService.NewMovement("ADJUST_OUT",b,LOC,"1","SYN-SOURCE","LOST")),"movementId");
  assertEquals(false,moved(lost).get("witnessNeeded"));
  stock.decideMovement(second,k(),lost,new StockService.Decide(true,null));
  // The register: who approved and who was the witness are two people, and where none was recorded none is named.
  String today=LocalDate.now(ZoneOffset.UTC).toString();
  var page=(Map<?,?>)((List<?>)supply.register(pharm,today,today).get("medicines")).getFirst();
  var gone=((List<?>)page.get("lines")).stream().map(l->(Map<?,?>)l).filter(l->"ADJUST_OUT".equals(l.get("entryType"))).toList();
  assertEquals(2,gone.size());
  for(var l:gone){
   assertEquals(second.id().toString(),l.get("decidedBy").toString());
   assertEquals("LOST".equals(l.get("reasonCode"))?null:witness.toString(),l.get("witnessId")==null?null:l.get("witnessId").toString());
  }
 }
 /** A count with the reason "damaged" would take the medicine out of the books without anybody beside it. */
 @Test void aCountNeverDestroysAControlledMedicine(){
  configure("SYN-CTRL",true,"10");
  UUID b=batch("SYN-CTRL","SYN-CTRL-C",days(60),"10"),c=id(counts.startCount(pharm,k(),new CountsCounsellingService.StartCount("SYN-CTRL",LOC)),"countId");
  counts.submitCount(pharm,k(),c,new CountsCounsellingService.SubmitCount(List.of(new CountsCounsellingService.CountLineInput(b,LOC,"8",null,null))));
  counts.countReasons(pharm,k(),c,new CountsCounsellingService.CountReasons(List.of(new CountsCounsellingService.CountLineInput(b,LOC,null,"DAMAGED","Two ampoules broken"))));
  assertEquals("count_destroys_controlled",refused(()->counts.decideCount(second,k(),c,new CountsCounsellingService.DecideCount(true,null))));
  assertEquals("23514",attempt(second,"UPDATE medicuria_pharmacy.stock_counts SET status='APPROVED',decided_by=?,decided_at=now() WHERE count_id=?",second.id(),c));
  counts.decideCount(second,k(),c,new CountsCounsellingService.DecideCount(false,"a stock movement with a witness"));
  same("10",bal(b,"on_hand"));
 }
 /** One person takes the control rule out of use and then moves the medicine alone: refused at each step, by the service and by the database. */
 @Test void retiringAControlRuleNeverOpensTheMedicineToOnePerson(){
  configure("SYN-CTRL",true,"10");
  UUID b=batch("SYN-CTRL","SYN-CTRL-2",days(60),"10"),mv=out(b,"1");
  oneIsEnough("stock",0);oneIsEnough("settings",0);
  UUID rule=UUID.fromString(scalar("SELECT config_id::text FROM medicuria_pharmacy.governed_config_versions WHERE cell_id=? AND config_key='SYN-CTRL' AND status='ACTIVE'",cell));
  assertEquals("RETIREMENT_WAITING",body(config.retire(pharm,k(),rule)).get("status"));
  assertEquals("controlled_needs_two_people",refused(()->config.retire(pharm,k(),rule)));
  assertEquals("23514",attempt(pharm,"UPDATE medicuria_pharmacy.governed_config_versions SET status='RETIRED',retired_by=?,retired_at=now() WHERE config_id=?",pharm.id(),rule),"the database asks for two people too");
  assertEquals("ACTIVE",scalar("SELECT status FROM medicuria_pharmacy.governed_config_versions WHERE config_id=?",rule));
  assertEquals("RETIRED",body(config.retire(second,k(),rule)).get("status"));
  // Out of use, by two people: the medicine still counts as controlled for every stock step.
  assertEquals("controlled_needs_two_people",refused(()->stock.decideMovement(pharm,k(),mv,new StockService.Decide(true,null))));
  assertEquals("23514",attempt(pharm,"UPDATE medicuria_pharmacy.movement_requests SET status='APPROVED',decided_by=proposed_by,decided_at=now() WHERE movement_id=?",mv));
  // A new rule for it, whatever it says, needs two people as well.
  UUID higher=id(config.propose(pharm,k(),"PRODUCT_CONTROL",new ConfigService.Propose("SYN-CTRL",Map.of("controlled",true,"witnessRequired",true,"maxDispenseQuantity","500","unit",UNIT),"synthetic citation")),"configId");
  assertEquals("controlled_needs_two_people",refused(()->config.review(pharm,k(),higher,new ConfigService.Review(true,null))));
  assertEquals("witness_required",refused(()->stock.decideMovement(second,k(),mv,new StockService.Decide(true,null))),"two people, and the witness of the destruction");
  stock.decideMovement(second,k(),mv,destroyed(mv,second,UUID.randomUUID()));
  same("9",bal(b,"on_hand"));
 }
 /** The batch carries the product code, the control rule the id of the list entry: one medicine. */
 @Test void aBatchSavedUnderAnotherCodeOfAControlledMedicineNeedsTwoPeople(){
  String entry=k().toString().toUpperCase(Locale.ROOT);
  configure(entry,true,"10");
  configure("SYN-OTHER-CODE",false,"10");
  UUID b=batch("SYN-OTHER-CODE","SYN-CODE-1",days(60),"10"),mv=out(b,"1");
  oneIsEnough("stock",0);
  NoNames.list=List.of(new MedicineCodes.Entry(entry,"SYN-KEY","SYN-OTHER-CODE","Tablet","ORAL",true,true));
  assertEquals("controlled_needs_two_people",refused(()->stock.decideMovement(pharm,k(),mv,new StockService.Decide(true,null))));
  String alone="UPDATE medicuria_pharmacy.movement_requests SET status='APPROVED',decided_by=proposed_by,decided_at=now() WHERE movement_id=?";
  assertEquals("23514",attempt(pharm,alone,mv),"without the checked codes of this transaction nobody acts alone");
  // The same codes in the database: the rule under the other code is seen.
  assertEquals("23514",attempt(pharm,"INSERT INTO medicuria_pharmacy.medicine_code_checks(check_id,cell_id,facility_id,product_code,codes,checked_by) VALUES (gen_random_uuid(),?,?,'SYN-OTHER-CODE',string_to_array(?,','),?); "+alone,cell,fac,"SYN-OTHER-CODE,"+entry,pharm.id(),mv));
  NoNames.list=null;
  assertEquals("medicines_list_unavailable",refused(()->stock.decideMovement(pharm,k(),mv,new StockService.Decide(true,null))),"a list that cannot be read lets nobody act alone");
  stock.decideMovement(second,k(),mv,new StockService.Decide(true,null));
 }
 @Test void makerCheckerAndImmutabilityHoldInTheDatabase(){
  UUID c=id(config.propose(maker,k(),"PRODUCT_CONTROL",new ConfigService.Propose(PROD,Map.of("controlled",false,"witnessRequired",false,"maxDispenseQuantity","4","unit",UNIT),"synthetic citation")),"configId");
  assertEquals("reviewer_must_be_independent",refused(()->config.review(maker,k(),c,new ConfigService.Review(true,null))));
  assertEquals("23514",attempt(maker,"UPDATE medicuria_pharmacy.governed_config_versions SET status='ACTIVE',reviewed_by=proposed_by,reviewed_at=now() WHERE config_id=?",c),"reviewed_by <> proposed_by in the database");
  assertEquals("42501",attempt(maker,"UPDATE medicuria_pharmacy.governed_config_versions SET body='{}' WHERE config_id=?",c));
  assertEquals("42501",attempt(maker,"DELETE FROM medicuria_pharmacy.governed_config_versions WHERE config_id=?",c));
  config.review(checker,k(),c,new ConfigService.Review(true,null));
  configure("SYN-OTHER",false,"1");
  UUID b=id(stock.createBatch(pharm,k(),new StockService.NewBatch(PROD,"B",days(10).toString(),UNIT)),"batchId");
  UUID mv=id(stock.proposeMovement(pharm,k(),new StockService.NewMovement("RECEIPT",b,LOC,"5","S","SYN_RECEIPT")),"movementId");
  assertEquals("approver_must_be_independent",refused(()->stock.decideMovement(pharm,k(),mv,new StockService.Decide(true,null))));
  assertEquals("23514",attempt(pharm,"UPDATE medicuria_pharmacy.movement_requests SET status='APPROVED',decided_by=proposed_by,decided_at=now() WHERE movement_id=?",mv));
  assertEquals("23514",attempt(pharm,"INSERT INTO medicuria_pharmacy.stock_ledger(entry_id,cell_id,facility_id,batch_id,location_code,entry_type,on_hand_delta,reserved_delta,movement_id,actor_id) VALUES (?,?,?,?,?,'RECEIPT',5,0,?,?)",UUID.randomUUID(),cell,fac,b,LOC,mv,pharm.id()),"a ledger entry needs the approved request");
  stock.decideMovement(second,k(),mv,new StockService.Decide(true,null));
  same("5",bal(b,"on_hand"));
  String entry=scalar("SELECT entry_id::text FROM medicuria_pharmacy.stock_ledger WHERE movement_id=?",mv);
  assertEquals("42501",attempt(pharm,"UPDATE medicuria_pharmacy.stock_ledger SET on_hand_delta=99 WHERE entry_id=?",UUID.fromString(entry)),"immutable ledger");
  assertEquals("42501",attempt(pharm,"DELETE FROM medicuria_pharmacy.stock_ledger WHERE entry_id=?",UUID.fromString(entry)));
  assertEquals("42501",attempt(pharm,"UPDATE medicuria_pharmacy.stock_balances SET on_hand=999 WHERE batch_id=?",b),"balances come from the ledger only");
  assertEquals("42501",attempt(pharm,"UPDATE medicuria_pharmacy.audit_events SET action='X' WHERE cell_id=?",cell),"audit is append-only");
 }

 @Test void ticketsAreOneUseBoundAndExpire(){
  configure();
  batch(PROD,"B",days(30),"50");
  UUID o=order("20");
  UUID d=prepared(o,"1");
  // the database refuses a decision without a consuming ticket, or with another safety revision
  String t=scalar("SELECT ticket_id::text FROM medicuria_pharmacy.release_tickets WHERE dispense_id=?",d);
  assertEquals("23514",attempt(pharm,"INSERT INTO medicuria_pharmacy.release_decisions(cell_id,facility_id,dispense_id,decision_id,ticket_id,outcome,safety_revision,recorded_by) VALUES (?,?,?,?,?,'AUTHORIZED',7,?)",cell,fac,d,UUID.randomUUID(),UUID.fromString(t),pharm.id()));
  assertEquals("42501",attempt(pharm,"UPDATE medicuria_pharmacy.release_tickets SET safety_revision=99 WHERE ticket_id=?",UUID.fromString(t)),"binding is immutable");
  assertEquals("23514",attempt(pharm,"INSERT INTO medicuria_pharmacy.handovers(cell_id,facility_id,dispense_id,source,recipient_ref,recipient_check_code,quantity,instructions_acknowledged,actor_id,occurred_at) VALUES (?,?,?,'NORMAL','R','C',1,true,?,now())",cell,fac,d,pharm.id()),"handover needs the durable decision");
  assertEquals("ticket_already_issued",refused(()->dispense.requestRelease(pharm,k(),d)));
  // expiry: refused, then a replacement ticket because nothing was consumed
  NOW.set(Instant.now().plus(Duration.ofHours(1)));
  assertEquals("release_ticket_expired",refused(()->dispense.consume(pharm,k(),d)));
  assertEquals("EXPIRED",scalar("SELECT status FROM medicuria_pharmacy.release_tickets WHERE ticket_id=?",UUID.fromString(t)));
  NOW.set(null);
  assertEquals("ticket_already_issued",refused(()->dispense.requestRelease(pharm,k(),d)),"one ticket per dispense id, for ever");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_pharmacy.release_tickets WHERE dispense_id=?",d));
  dispense.releaseReservation(pharm,k(),d);
  UUID d3=prepared(o,"1");
  dispense.consume(pharm,k(),d3);
  assertEquals("23514",attempt(pharm,"UPDATE medicuria_pharmacy.release_tickets SET status='ISSUED' WHERE dispense_id=? AND status='CONSUMED'",d3),"never reopened");
  // a decision for another safety revision is not recorded
  UUID x=prepared(o,"1");
  m08.decisionRevision=99;
  assertEquals("release_decision_mismatch",body(dispense.consume(pharm,k(),x)).get("error"));
  assertEquals("CONSUME_PENDING",scalar("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",x));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_pharmacy.release_decisions WHERE dispense_id=?",x));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_pharmacy.dispense_exceptions WHERE dispense_id=? AND kind='OUTCOME_UNKNOWN'",x));
  // denied: terminal for the ticket, reservation released separately and idempotently
  m08.decisionRevision=99;m08.outcome=Outcome.DENIED; // a denial may report the newer revision that caused it
  UUID y=prepared(o,"1");
  assertEquals("DENIED",body(dispense.consume(pharm,k(),y)).get("outcome"));
  assertEquals("release_authorization_required",refused(()->dispense.handover(pharm,k(),y,hand("1",null))));
  UUID key=k();
  dispense.releaseReservation(pharm,key,y);
  dispense.releaseReservation(pharm,key,y);
  assertEquals(1L,count("SELECT count(*) FROM medicuria_pharmacy.stock_ledger WHERE dispense_id=? AND entry_type='UNRESERVE'",y));
 }

 @Test void aLostResponseBlocksRepeatAndGoesToHumanReconciliation(){
  configure();
  UUID b=batch(PROD,"B",days(30),"10");
  UUID o=order("9");
  UUID d=prepared(o,"2");
  long issued=m08.issued.get();
  m08.loseConsume=true;
  assertEquals("outcome_unknown_use_status_lookup",refused(()->dispense.consume(pharm,k(),d)));
  assertEquals("CONSUME_PENDING",scalar("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d));
  assertEquals("outcome_unknown_use_status_lookup",refused(()->dispense.consume(pharm,k(),d)),"never consumed twice");
  assertEquals("invalid_transition",refused(()->dispense.requestRelease(pharm,k(),d)),"never a new ticket to bypass uncertainty");
  assertEquals(issued,m08.issued.get());
  assertEquals("release_authorization_required",refused(()->dispense.handover(pharm,k(),d,hand("2",null))));
  // lookup finds the durable decision
  m08.loseConsume=false;
  assertEquals("AUTHORIZED",body(dispense.statusLookup(pharm,k(),d)).get("outcome"));
  dispense.handover(pharm,k(),d,hand("2",null));
  same("8",bal(b,"on_hand"));
  // second case: decision absent upstream; a person reconciles what physically happened
  UUID d2=prepared(o,"2");
  m08.loseConsume=true;
  refused(()->dispense.consume(pharm,k(),d2));
  m08.decided.remove(d2);
  assertEquals("ABSENT",body(dispense.statusLookup(pharm,k(),d2)).get("releaseState"));
  UUID ex=UUID.fromString(scalar("SELECT exception_id::text FROM medicuria_pharmacy.dispense_exceptions WHERE dispense_id=? AND kind='OUTCOME_UNKNOWN'",d2));
  exceptions.propose(pharm,k(),ex,new ExceptionService.Propose("NOT_HANDED_OVER","synthetic evidence"));
  assertEquals("resolver_must_be_independent",refused(()->exceptions.resolve(pharm,k(),ex)));
  assertEquals("23514",attempt(pharm,"UPDATE medicuria_pharmacy.dispense_exceptions SET status='RESOLVED',resolved_by=proposed_by,resolved_at=now() WHERE exception_id=?",ex));
  exceptions.resolve(second,k(),ex);
  assertEquals("RESERVATION_RELEASED",scalar("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d2));
  same("8",bal(b,"on_hand"));same("0",bal(b,"reserved"));
 }

 @Test void aCrashAfterAuthorizationNeverRepeatsAndTimeOnlyOpensAndEscalates(){
  configure();
  UUID b=batch(PROD,"B",days(30),"10");
  UUID o=order("9");
  UUID d=prepared(o,"2");
  dispense.consume(pharm,k(),d); // crash position: authorized, physical handover happened, no confirmation
  assertEquals(false,body(exceptions.sweep(pharm,k())).get("configured"),"no timers configured yet");
  active("RELEASE_TIMING","DEFAULT",Map.of("unconfirmedExceptionSeconds",30,"escalationSeconds",120));
  assertEquals(0,body(exceptions.sweep(pharm,k())).get("opened"),"not yet due");
  NOW.set(Instant.now().plus(Duration.ofMinutes(1)));
  assertEquals(1,body(exceptions.sweep(pharm,k())).get("opened"));
  assertEquals(0,body(exceptions.sweep(pharm,k())).get("opened"),"one live exception per kind");
  NOW.set(Instant.now().plus(Duration.ofHours(10)));
  assertEquals(1,body(exceptions.sweep(pharm,k())).get("escalated"));
  NOW.set(Instant.now().plus(Duration.ofDays(30)));
  exceptions.sweep(pharm,k());
  NOW.set(null);
  UUID ex=UUID.fromString(scalar("SELECT exception_id::text FROM medicuria_pharmacy.dispense_exceptions WHERE dispense_id=?",d));
  assertEquals("OPEN",scalar("SELECT status FROM medicuria_pharmacy.dispense_exceptions WHERE exception_id=?",ex),"time never resolves an exception");
  assertEquals("AUTHORIZED",scalar("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_pharmacy.stock_ledger WHERE dispense_id=? AND entry_type='DISPENSE'",d),"never an automatic dispense");
  exceptions.propose(pharm,k(),ex,new ExceptionService.Propose("HANDED_OVER","synthetic evidence"));
  exceptions.resolve(second,k(),ex);
  same("8",bal(b,"on_hand"));same("0",bal(b,"reserved"));
  assertEquals("RECONCILED",scalar("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d));
  assertEquals("already_handed_over",refused(()->dispense.handover(pharm,k(),d,hand("2",null))),"the reconciled handover cannot be repeated");
 }

 @Test void aStopBeforeTheReleaseStaysOnTheQueueUntilThePharmacistWritesWhatWasDone(){
  configure();
  UUID b=batch(PROD,"STOP-EARLY",days(30),"10");
  UUID o=order("5");
  UUID d=prepared(o,"2");
  same("2",bal(b,"reserved"));
  dispense.feedOrder(feed,k(),o,new DispenseService.OrderFeed(UUID.randomUUID(),"Synthetic Patient",2,PROD,"5",UNIT,"urn:synthetic:units",UNIT,"SYN_ROUTINE","CANCELLED",UUID.randomUUID(),"HELD"));
  var row=dispense.queue(pharm).stream().filter(r->o.equals(r.get("orderRef"))).findFirst().orElseThrow();
  assertEquals(true,row.get("stopRequested"));assertEquals("HELD",row.get("sourceStatus"));
  assertEquals("stop_requested",refused(()->dispense.consume(pharm,k(),d)));
  UUID stop=UUID.fromString(row.get("orderStopId").toString());
  assertEquals("invalid_text",refused(()->dispense.confirmStop(pharm,k(),stop,new DispenseService.ConfirmStop("no"))));
  assertEquals(1,body(dispense.confirmStop(pharm,k(),stop,new DispenseService.ConfirmStop("synthetic: put back on the shelf"))).get("reservationsReleased"));
  same("0",bal(b,"reserved"));same("10",bal(b,"on_hand"));
  assertEquals("invalid_transition",refused(()->dispense.confirmStop(pharm,k(),stop,new DispenseService.ConfirmStop("synthetic again"))));
  assertTrue(dispense.queue(pharm).stream().noneMatch(r->o.equals(r.get("orderRef"))));
  assertEquals("synthetic: put back on the shelf",((Map<?,?>)((List<?>)dispense.orderCare(pharm,o).get("stops")).getFirst()).get("whatWasDone"));
  verifyAuditChain();
 }

 @Test void aPersonOutsideThePharmacyReadsAndAnswersOnlyWhatTheMedicationServiceLetsThemOpen(){
  UUID o=order("5");
  UUID q=id(dispense.askDoctor(pharm,k(),o,new DispenseService.AskDoctor("DOSE","synthetic question",null)),"questionId");
  Actor doctor=actor(UUID.randomUUID(),Set.of(Perm.QUESTION_REPLY)),ward=actor(UUID.randomUUID(),Set.of(Perm.ORDER_CARE_READ));
  m08.visible=false;
  assertEquals("not_found",refused(()->dispense.orderCare(doctor,o)));
  assertEquals("not_found",refused(()->dispense.replyQuestion(doctor,k(),q,new DispenseService.ReplyQuestion("synthetic answer"))));
  m08.visible=true;
  assertEquals("permission_denied",refused(()->dispense.queue(doctor)),"the answer right never opens the queue");
  assertEquals("permission_denied",refused(()->dispense.replyQuestion(ward,k(),q,new DispenseService.ReplyQuestion("synthetic answer"))));
  assertEquals("REPLIED",body(dispense.replyQuestion(doctor,k(),q,new DispenseService.ReplyQuestion("synthetic answer"))).get("status"));
  assertEquals("synthetic answer",dispense.questionsOf(pharm,o).getFirst().get("replyText"));
 }

 @Test void theHandoverReadsTheBatchAgain(){
  configure();
  String direct="INSERT INTO medicuria_pharmacy.handovers(cell_id,facility_id,dispense_id,source,recipient_ref,recipient_check_code,quantity,instructions_acknowledged,actor_id,occurred_at) VALUES (?,?,?,'NORMAL','R','C',2,true,?,now())";
  // on hold after the release: refused, then given once a second person lifts the hold
  UUID b=batch(PROD,"AGAIN",days(30),"10");
  UUID held=prepared(order("2"),"2");dispense.consume(pharm,k(),held);
  stock.quarantine(pharm,k(),b,new StockService.Hold("synthetic hold"));
  assertEquals("batch_quarantined",refused(()->dispense.handover(pharm,k(),held,hand("2",null))));
  assertEquals("23514",attempt(pharm,direct,cell,fac,held,pharm.id()),"the database refuses the same");
  stock.releaseQuarantine(second,k(),b);
  // expired since the reservation, on the hospital's calendar
  NOW.set(Instant.now().plus(Duration.ofDays(31)));
  assertEquals("batch_expired",refused(()->dispense.handover(pharm,k(),held,hand("2",null))));
  NOW.set(null);
  assertEquals("HANDED_OVER",body(dispense.handover(pharm,k(),held,hand("2",null))).get("status"));
  // recalled after the release
  UUID recalled=prepared(order("2"),"2");dispense.consume(pharm,k(),recalled);
  stock.recall(pharm,k(),b,new StockService.Hold("synthetic recall"));
  assertEquals("batch_recalled",refused(()->dispense.handover(pharm,k(),recalled,hand("2",null))));
  assertEquals("23514",attempt(pharm,direct,cell,fac,recalled,pharm.id()));
  same("8",bal(b,"on_hand"));same("2",bal(b,"reserved"));
 }

 @Test void aStopRequestBlocksHandoverAndIsDeduplicated(){
  configure();
  batch(PROD,"B",days(30),"10");
  UUID o=order("9");
  UUID d=prepared(o,"2");
  dispense.consume(pharm,k(),d);
  UUID event=UUID.randomUUID();
  assertEquals(true,body(dispense.stopRequested(feed,k(),new DispenseService.StopEvent(event,d))).get("stopRequested"));
  assertEquals(true,body(dispense.stopRequested(feed,k(),new DispenseService.StopEvent(event,d))).get("duplicate"));
  assertEquals("stop_requested",refused(()->dispense.handover(pharm,k(),d,hand("2",null))));
  assertEquals("23514",attempt(pharm,"INSERT INTO medicuria_pharmacy.handovers(cell_id,facility_id,dispense_id,source,recipient_ref,recipient_check_code,quantity,instructions_acknowledged,actor_id,occurred_at) VALUES (?,?,?,'NORMAL','R','C',2,true,?,now())",cell,fac,d,pharm.id()));
  assertEquals("23514",attempt(pharm,"UPDATE medicuria_pharmacy.dispenses SET stop_requested=false WHERE dispense_id=?",d));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_pharmacy.dispense_exceptions WHERE dispense_id=? AND kind='STOP_REQUESTED' AND status='OPEN'",d));
  UUID ex=UUID.fromString(scalar("SELECT exception_id::text FROM medicuria_pharmacy.dispense_exceptions WHERE dispense_id=?",d));
  exceptions.propose(pharm,k(),ex,new ExceptionService.Propose("NOT_HANDED_OVER","synthetic evidence"));
  int before=m08.stops.get();
  assertEquals(true,body(exceptions.resolve(second,k(),ex)).get("m08StopResolved"));
  assertEquals(before+1,m08.stops.get());
 }

 /** Stop and handover take the same row lock, so exactly one of two orderings happens, and each leaves a truthful record. */
 @Test void aStopRacingAHandoverIsAlwaysOrderedAndNeverLeavesAnUnsafeOrFalseRecord()throws Exception{
  configure();
  batch(PROD,"B",days(30),"200");
  UUID o=order("100");
  ExecutorService pool=Executors.newFixedThreadPool(2);
  int handedFirst=0,stoppedFirst=0;
  try{
   for(int round=0;round<30;round++){
    UUID d=prepared(o,"1");
    dispense.consume(pharm,k(),d);
    var go=new CountDownLatch(2);
    Future<String> hand=pool.submit(()->{go.countDown();go.await();
     try{dispense.handover(pharm,k(),d,hand("1",null));return "HANDED";}catch(Violation v){return v.code();}});
    Future<Map<String,Object>> stop=pool.submit(()->{go.countDown();go.await();
     return body(dispense.stopRequested(feed,k(),new DispenseService.StopEvent(UUID.randomUUID(),d)));});
    String handResult=hand.get(60,TimeUnit.SECONDS);
    Map<String,Object> stopResult=stop.get(60,TimeUnit.SECONDS);
    long handovers=count("SELECT count(*) FROM medicuria_pharmacy.handovers WHERE dispense_id=?",d);
    long dispensed=count("SELECT count(*) FROM medicuria_pharmacy.stock_ledger WHERE dispense_id=? AND entry_type='DISPENSE'",d);
    assertEquals("true",scalar("SELECT stop_requested::text FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d),"the stop is always recorded");
    assertEquals(1L,count("SELECT count(*) FROM medicuria_pharmacy.dispense_exceptions WHERE dispense_id=? AND kind='STOP_REQUESTED' AND status='OPEN'",d));
    if("HANDED".equals(handResult)){
     handedFirst++;
     assertEquals(1L,handovers);assertEquals(1L,dispensed);
     assertEquals("HANDED_OVER",stopResult.get("dispenseStatus"),"the stop that arrived second reports the truth");
     assertEquals(false,stopResult.get("handoverBlocked"));
     assertEquals("HANDED_OVER",scalar("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d));
    }else{
     stoppedFirst++;
     assertEquals("stop_requested",handResult);
     assertEquals(0L,handovers,"a stopped dispense has no handover row");assertEquals(0L,dispensed,"and no stock movement");
     assertEquals("AUTHORIZED",stopResult.get("dispenseStatus"));
     assertEquals(true,stopResult.get("handoverBlocked"));
     assertEquals("AUTHORIZED",scalar("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d));
    }
   }
  }finally{pool.shutdownNow();}
  assertEquals(30,handedFirst+stoppedFirst);
  verifyAuditChain();
 }

 @Test void theDatabaseItselfRefusesHandoverAfterAStop(){
  configure();
  batch(PROD,"B",days(30),"10");
  UUID o=order("9");
  UUID d=prepared(o,"2");
  dispense.consume(pharm,k(),d);
  dispense.stopRequested(feed,k(),new DispenseService.StopEvent(UUID.randomUUID(),d));
  assertEquals("23514",attempt(pharm,"UPDATE medicuria_pharmacy.dispenses SET status='HANDED_OVER' WHERE dispense_id=?",d),"AUTHORIZED to HANDED_OVER is refused once stopped");
  assertEquals("23514",attempt(pharm,"INSERT INTO medicuria_pharmacy.handovers(cell_id,facility_id,dispense_id,source,recipient_ref,recipient_check_code,quantity,instructions_acknowledged,actor_id,occurred_at) VALUES (?,?,?,'NORMAL','R','C',2,true,?,now())",cell,fac,d,pharm.id()));
  assertEquals("AUTHORIZED",scalar("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d));
 }

 @Test void aStopWithAReconciliationOfANeverHandedOverDispenseTellsM08ItDidNotOccur(){
  configure();
  batch(PROD,"B",days(30),"10");
  UUID o=order("9");
  UUID d=prepared(o,"2");
  dispense.consume(pharm,k(),d);
  // a person first closes the dispense as not handed over, then a later safety fact raises a stop for the same ticket
  m08.lastOccurred=null;
  dispense.stopRequested(feed,k(),new DispenseService.StopEvent(UUID.randomUUID(),d));
  UUID first=UUID.fromString(scalar("SELECT exception_id::text FROM medicuria_pharmacy.dispense_exceptions WHERE dispense_id=? AND kind='STOP_REQUESTED'",d));
  exceptions.propose(pharm,k(),first,new ExceptionService.Propose("NOT_HANDED_OVER","synthetic evidence"));
  exceptions.resolve(second,k(),first);
  assertEquals("RESERVATION_RELEASED",scalar("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d));
  dispense.stopRequested(feed,k(),new DispenseService.StopEvent(UUID.randomUUID(),d));
  UUID again=UUID.fromString(scalar("SELECT exception_id::text FROM medicuria_pharmacy.dispense_exceptions WHERE dispense_id=? AND status='OPEN'",d));
  exceptions.propose(pharm,k(),again,new ExceptionService.Propose("NO_STOCK_EFFECT","synthetic evidence"));
  exceptions.resolve(second,k(),again);
  assertEquals(false,m08.lastOccurred,"a released reservation was never handed over");
 }

 @Test void concurrentReservationsNeverOversellAndConcurrentHandoversDispenseOnce()throws Exception{
  configure();
  UUID b=batch(PROD,"B",days(30),"5");
  UUID o=order("50");
  ExecutorService pool=Executors.newFixedThreadPool(12);
  try{
   var go=new CountDownLatch(1);
   AtomicInteger ok=new AtomicInteger();
   List<Future<?>> fs=new ArrayList<>();
   for(int i=0;i<12;i++)fs.add(pool.submit(()->{go.await();try{dispense.reserve(pharm,k(),res(o,"1"));ok.incrementAndGet();}catch(Violation v){assertEquals("no_eligible_stock",v.code());}return null;}));
   go.countDown();for(var f:fs)f.get(60,TimeUnit.SECONDS);
   assertEquals(5,ok.get(),"exactly the stock on hand");
   same("5",bal(b,"reserved"));
   UUID d=UUID.fromString(scalar("SELECT dispense_id::text FROM medicuria_pharmacy.dispenses WHERE order_ref=? LIMIT 1",o));
   dispense.requestRelease(pharm,k(),d);
   dispense.prepare(pharm,k(),d,new DispenseService.Prepare(List.of("SYN_CHECK_A","SYN_CHECK_B")));
   // concurrent consume: one consumes, the others see the in-flight or durable state
   var go2=new CountDownLatch(1);List<Future<?>> cs=new ArrayList<>();
   for(int i=0;i<6;i++)cs.add(pool.submit(()->{go2.await();try{dispense.consume(pharm,k(),d);}catch(Violation v){assertEquals("outcome_unknown_use_status_lookup",v.code());}return null;}));
   go2.countDown();for(var f:cs)f.get(60,TimeUnit.SECONDS);
   assertEquals(1,m08.decided.keySet().stream().filter(d::equals).count());
   assertEquals(1L,count("SELECT count(*) FROM medicuria_pharmacy.release_decisions WHERE dispense_id=?",d));
   var go3=new CountDownLatch(1);AtomicInteger handed=new AtomicInteger();List<Future<?>> hs=new ArrayList<>();
   for(int i=0;i<6;i++)hs.add(pool.submit(()->{go3.await();try{dispense.handover(pharm,k(),d,hand("1",null));handed.incrementAndGet();}catch(Violation v){assertEquals("already_handed_over",v.code());}return null;}));
   go3.countDown();for(var f:hs)f.get(60,TimeUnit.SECONDS);
   assertEquals(1,handed.get(),"H03");
   same("4",bal(b,"on_hand"));
  }finally{pool.shutdownNow();}
  verifyAuditChain();
 }

 @Test void replayWrongRoleAndCrossFacilityAreRefused(){
  configure();
  batch(PROD,"B",days(30),"10");
  UUID o=order("5");
  UUID key=k();
  Reply first=dispense.reserve(pharm,key,res(o,"1"));
  Reply replay=dispense.reserve(pharm,key,res(o,"1"));
  assertEquals(body(first).get("dispenseId").toString(),body(replay).get("dispenseId").toString(),"replay returns the stored reply");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_pharmacy.dispenses WHERE order_ref=?",o));
  assertEquals("idempotency_collision",refused(()->dispense.reserve(pharm,key,res(o,"2"))));
  UUID d=id(first,"dispenseId");
  Actor read=actor(UUID.randomUUID(),Set.of(Perm.READ));
  assertEquals("permission_denied",refused(()->dispense.reserve(read,k(),res(o,"1"))));
  assertEquals("permission_denied",refused(()->dispense.consume(read,k(),d)));
  assertEquals("permission_denied",refused(()->dispense.handover(actor(UUID.randomUUID(),Set.of(Perm.RELEASE_CONSUME)),k(),d,hand("1",null))),"release authority is not handover authority");
  assertEquals("permission_denied",refused(()->config.propose(read,k(),"PRODUCT_CONTROL",new ConfigService.Propose(PROD,Map.of(),"x"))));
  Actor stranger=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),ALL);
  assertEquals("not_found",refused(()->dispense.detail(stranger,d)),"cross-facility IDOR");
  assertEquals("not_found",refused(()->dispense.reserve(stranger,k(),res(o,"1"))));
  assertTrue(dispense.queue(stranger).isEmpty());
  assertEquals("OK",attempt(stranger,"UPDATE medicuria_pharmacy.dispenses SET stop_requested=true WHERE dispense_id=?",d));
  assertEquals("false",scalar("SELECT stop_requested::text FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d),"RLS: the row is invisible");
  ENV.values.clear();
  assertEquals("module_not_authorized",refused(()->dispense.queue(pharm)),"service calls are gated as well");
 }

 @Test void everyTableForcesRlsAndTheRuntimeRoleIsRestricted(){
  assertEquals(0L,count("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_pharmacy' AND c.relkind='r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)"));
  assertTrue(count("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_pharmacy' AND c.relkind='r'")>=15);
  assertEquals(0L,count("SELECT count(*) FROM pg_roles WHERE rolname='medicuria_pharmacy_runtime' AND (rolsuper OR rolbypassrls OR rolinherit OR rolcreaterole OR rolcreatedb OR rolreplication)"));
  assertEquals(0L,count("SELECT count(*) FROM information_schema.role_table_grants WHERE grantee='medicuria_pharmacy_runtime' AND table_schema='medicuria_pharmacy' AND privilege_type IN ('DELETE','TRUNCATE')"));
  assertEquals("42501",attempt(new Actor(UUID.randomUUID(),cell,fac,ALL),"DELETE FROM medicuria_pharmacy.dispenses"));
 }

 /** V571: an outpatient pays before the hand-over; preparing goes on unpaid, and the reason of the person who gives it anyway is kept. */
 @Test void aMedicineWaitsForThePaymentAtTheHandOver(){
  configure();batch(PROD,"PAY-1",days(90),"10");Actor who=technician();
  try{
   Cfg.paid="NOT_PAID";
   UUID d=released(who),other=released(who);
   assertEquals("payment_required",refused(()->dispense.handover(who,k(),d,hand("1",null))));
   Cfg.paid="NOT_CHARGED";
   assertEquals("payment_price_missing",refused(()->dispense.handover(who,k(),d,hand("1",null))));
   assertEquals("AUTHORIZED",scalar("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d));
   dispense.handover(who,k(),other,new DispenseService.Handover("SYN-RECIPIENT","SYN_ID_CHECK","1",true,null,Instant.now().toString(),null,null,null,null,"Synthetic reason of the pharmacist"));
   assertEquals("OVERRIDDEN",scalar("SELECT payment_basis FROM medicuria_pharmacy.handovers WHERE dispense_id=?",other));
   Cfg.paid="PAID";
   dispense.handover(who,k(),d,hand("1",null));
   assertEquals("SETTLED",scalar("SELECT payment_basis FROM medicuria_pharmacy.handovers WHERE dispense_id=?",d));
  }finally{Cfg.paid=null;}
 }
 private UUID released(Actor who){
  UUID d=id(dispense.reserve(who,k(),res(order("1"),"1")),"dispenseId");
  dispense.requestRelease(who,k(),d);
  dispense.prepare(who,k(),d,new DispenseService.Prepare(List.of("SYN_CHECK_A","SYN_CHECK_B")));
  assertEquals("AUTHORIZED",body(dispense.consume(who,k(),d)).get("outcome"));
  return d;
 }
}
