package org.medicuria.nutrition;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.nutrition.Db.Reply;
import org.medicuria.nutrition.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Real PostgreSQL integration (disposable PostgreSQL 18.x, restricted non-owner runtime role, forced RLS).
 * Opt-in via MEDICURIA_NUTRITION_PG_TEST=1. All identities and patients below are SYNTHETIC TEST FIXTURES.
 */
@TestInstance(TestInstance.Lifecycle.PER_METHOD)
class NutritionPgIntegrationTest {
 static final String ENV_ON="MEDICURIA_NUTRITION_PG_TEST";
 static String url,adminUrl,adminUser,adminPassword,runtimeUser="medicuria_nutrition_runtime",runtimePassword="m26-ci-only";

 static class MutableClock extends Clock {
  volatile Instant now=Instant.parse("2026-11-07T06:00:00Z");
  public ZoneId getZone(){return ZoneOffset.UTC;}
  public Clock withZone(ZoneId z){return this;}
  public Instant instant(){return now;}
 }

 MutableClock clock;Db db;OrderService orders;ProductionService production;DeliveryService delivery;WorklistService worklist;
 JdbcTemplate admin;DataSource runtimeDs;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 // SYNTHETIC identities, one per role so independence rules are exercised.
 final UUID clinicianId=UUID.randomUUID(),approverId=UUID.randomUUID(),plannerId=UUID.randomUUID(),cookId=UUID.randomUUID(),
  dispatcherId=UUID.randomUUID(),porterId=UUID.randomUUID(),nurseId=UUID.randomUUID(),integratorId=UUID.randomUUID();
 Actor clinician,approver,planner,cook,dispatcher,porter,nurse,integrator;
 final UUID p1=UUID.randomUUID(),p2=UUID.randomUUID();
 static final LocalDate DAY=LocalDate.parse("2026-11-07");

 @BeforeAll static void env(){
  assumeTrue("1".equals(System.getenv(ENV_ON)),"set "+ENV_ON+"=1 with disposable PostgreSQL to run");
  url=System.getenv("MEDICURIA_NUTRITION_TEST_JDBC_URL");
  adminUrl=System.getenv().getOrDefault("MEDICURIA_NUTRITION_TEST_ADMIN_JDBC_URL",url);
  adminUser=System.getenv("MEDICURIA_NUTRITION_TEST_ADMIN_USER");
  adminPassword=System.getenv("MEDICURIA_NUTRITION_TEST_ADMIN_PASSWORD");
  runtimePassword=System.getenv().getOrDefault("MEDICURIA_NUTRITION_TEST_DB_PASSWORD",runtimePassword);
 }

 @BeforeEach void setUp()throws Exception{
  DriverManagerDataSource ads=new DriverManagerDataSource(adminUrl,adminUser,adminPassword);
  admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_nutrition_runtime') THEN "+
   "CREATE ROLE medicuria_nutrition_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+runtimePassword+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_nutrition CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted().toList())s.execute(Files.readString(f));
  }
  DriverManagerDataSource rds=new DriverManagerDataSource(url,runtimeUser,runtimePassword);
  runtimeDs=rds;
  clock=new MutableClock();
  JdbcTemplate jdbc=new JdbcTemplate(rds);
  db=new Db(jdbc,JsonMapper.builder().build(),new DataSourceTransactionManager(rds),clock,"medicuria_nutrition_runtime",24,120,"UTC");
  Safety safety=new Safety(db);
  orders=new OrderService(db);production=new ProductionService(db,safety);delivery=new DeliveryService(db,safety);
  worklist=new WorklistService(db,safety,new ConsentEnforcement(e->{}));
  clinician=actor(clinicianId,cell,facility,Perm.ORDER_PRESCRIBE,Perm.ORDER_AMEND,Perm.ORDER_CANCEL,Perm.ORDER_REVOKE,Perm.ORDER_READ,Perm.WORKLIST_READ);
  approver=actor(approverId,cell,facility,Perm.ORDER_APPROVE,Perm.ORDER_READ,Perm.SUBST_DECIDE,Perm.WORKLIST_READ);
  planner=actor(plannerId,cell,facility,Perm.PLAN_MANAGE,Perm.PLAN_RELEASE,Perm.SUBST_PROPOSE,Perm.WORKLIST_READ);
  cook=actor(cookId,cell,facility,Perm.PREP_RECORD,Perm.WORKLIST_READ);
  dispatcher=actor(dispatcherId,cell,facility,Perm.DISPATCH_APPROVE,Perm.WORKLIST_READ);
  porter=actor(porterId,cell,facility,Perm.DELIVERY_RECORD,Perm.DELIVERY_READ,Perm.WORKLIST_READ);
  nurse=actor(nurseId,cell,facility,Perm.ACK_RECORD,Perm.DELIVERY_READ,Perm.INCIDENT_ESCALATE,Perm.INCIDENT_RESOLVE,Perm.WORKLIST_READ);
  integrator=actor(integratorId,cell,facility,Perm.CLINICAL_FEED);
 }
 static Actor actor(UUID id,UUID cell,UUID facility,String...perms){return new Actor(id,cell,facility,Set.of(perms));}

 // ------------------------------------------------------------------ fixture helpers
 Map<String,Object> body(Reply r){@SuppressWarnings("unchecked") Map<String,Object> m=(Map<String,Object>)r.body();return m;}
 Reply ok(Reply r){assertTrue(r.status()<300,"unexpected "+r.status()+" "+r.body());return r;}
 static UUID k(){return UUID.randomUUID();}
 static long ver(Map<String,Object> m){return ((Number)m.get("version")).longValue();}
 static UUID id(Map<String,Object> m){return m.get("id") instanceof UUID u?u:UUID.fromString((String)m.get("id"));}
 String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation v){return v.code();}}

 void patient(UUID p,String label,String ward,String bed){
  ok(orders.feedPatient(integrator,k(),p,new OrderService.PatientContext(k(),1,label,ward,bed,true,clock.instant())));
 }
 void allergies(UUID p,long v,String...codes){
  ok(orders.feedAllergies(integrator,k(),p,new OrderService.Allergies(k(),v,List.of(codes),clock.instant())));
 }
 OrderService.OrderRequest req(UUID p,String diet,String texture,List<String> excluded,List<String> meals){
  return new OrderService.OrderRequest(p,UUID.randomUUID(),diet,texture,List.of(),excluded,meals,"synthetic instruction",
   clock.instant().minusSeconds(60),null);
 }
 Map<String,Object> approvedOrder(UUID p,String...excluded){
  Map<String,Object> o=body(ok(orders.prescribe(clinician,k(),req(p,"REGULAR","NORMAL",List.of(excluded),List.of("BREAKFAST","LUNCH","DINNER")))));
  return body(ok(orders.approve(approver,k(),id(o),new OrderService.TransitionRequest(ver(o),"checked"))));
 }
 /** patient + allergy + approved order for P1 and P2 in ward W1. */
 void baseline(){
  patient(p1,"SYNTHETIC-PATIENT-001","W1","B01");patient(p2,"SYNTHETIC-PATIENT-002","W1","B02");
  allergies(p1,1,"PEANUT");allergies(p2,1);
  approvedOrder(p1,"PEANUT");approvedOrder(p2);
 }
 Map<String,Object> newBatch(){
  return body(ok(production.create(planner,k(),new ProductionService.BatchRequest("W1",DAY,"LUNCH",clock.instant().plusSeconds(4*3600)))));
 }
 /** Drives a batch to DISPATCH_APPROVED and returns the batch. */
 Map<String,Object> dispatchedBatch(){
  Map<String,Object> b=newBatch();
  b=body(ok(production.release(planner,k(),id(b),new ProductionService.Transition(ver(b)))));
  b=body(ok(production.prepared(cook,k(),id(b),new ProductionService.Transition(ver(b)))));
  return body(ok(production.approveDispatch(dispatcher,k(),id(b),new ProductionService.Transition(ver(b)))));
 }
 @SuppressWarnings("unchecked") List<Map<String,Object>> lines(Map<String,Object> b){return (List<Map<String,Object>>)b.get("lines");}
 UUID mealOf(Map<String,Object> batch,UUID patient){
  return lines(batch).stream().filter(l->patient.equals(l.get("patientRef"))).map(l->(UUID)l.get("id")).findFirst().orElseThrow();
 }
 Map<String,Object> loadTray(UUID meal,String code){
  return body(ok(delivery.load(porter,k(),new DeliveryService.LoadRequest(meal,code))));
 }
 Map<String,Object> inTransit(UUID meal,String code){
  Map<String,Object> t=loadTray(meal,code);
  return body(ok(delivery.dispatch(porter,k(),id(t),new DeliveryService.Transition(ver(t)))));
 }
 String status(String table,UUID id){return admin.queryForObject("SELECT status FROM medicuria_nutrition."+table+" WHERE id=?",String.class,id);}

 // ------------------------------------------------------------------ tests
 @Test void fullLifecyclePrescribedCheckedPreparedDeliveredAcknowledged(){
  baseline();
  Map<String,Object> b=dispatchedBatch();
  assertEquals("DISPATCH_APPROVED",b.get("status"));
  assertEquals(2,lines(b).size());
  @SuppressWarnings("unchecked") Map<String,Object> portions=(Map<String,Object>)b.get("portions");
  assertEquals(2,((Number)portions.get("TOTAL")).intValue());
  UUID meal=mealOf(b,p1);
  Map<String,Object> t=inTransit(meal,"TRAY-0001");
  Map<String,Object> d=body(ok(delivery.deliver(porter,k(),id(t),new DeliveryService.DeliverRequest(ver(t),p1,"WRISTBAND_SCAN"))));
  assertEquals("DELIVERED",d.get("status"));
  assertEquals("DELIVERED",d.get("mealStatus"));
  Map<String,Object> a=body(ok(delivery.acknowledge(nurse,k(),id(d),new DeliveryService.Transition(ver(d)))));
  assertEquals("ACKNOWLEDGED",a.get("status"));
  assertEquals("ACKNOWLEDGED",status("meal_services",meal));
  assertTrue(admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.outbox",Long.class)>10);
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.audit_events e LEFT JOIN medicuria_nutrition.outbox o USING(event_id) WHERE o.event_id IS NULL",Long.class));
 }

 @Test void aServedTrayComesBackAndKeepsItsDeliveryRecord(){
  baseline();
  Map<String,Object> b=dispatchedBatch();
  UUID meal=mealOf(b,p1),meal2=mealOf(b,p2);
  Map<String,Object> t=inTransit(meal,"TRAY-0001"),t2=inTransit(meal2,"TRAY-0002");
  Map<String,Object> d=body(ok(delivery.deliver(porter,k(),id(t),new DeliveryService.DeliverRequest(ver(t),p1,"WRISTBAND_SCAN"))));
  assertEquals("RETURNED",body(ok(delivery.returnTray(porter,k(),id(d),new DeliveryService.Transition(ver(d))))).get("status"));
  assertEquals("DELIVERED",status("meal_services",meal),"the meal was served");
  Map<String,Object> d2=body(ok(delivery.deliver(porter,k(),id(t2),new DeliveryService.DeliverRequest(ver(t2),p2,"WRISTBAND_SCAN"))));
  Map<String,Object> a=body(ok(delivery.acknowledge(nurse,k(),id(d2),new DeliveryService.Transition(ver(d2)))));
  assertEquals("RETURNED",body(ok(delivery.returnTray(porter,k(),id(a),new DeliveryService.Transition(ver(a))))).get("status"));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.trays WHERE id=? AND delivered_by IS NOT NULL AND acknowledged_by IS NOT NULL",Long.class,id(a)));
  assertEquals("invalid_transition",code(()->delivery.returnTray(porter,k(),id(a),new DeliveryService.Transition(ver(a)+1))));
 }

 @Test void kitchenStaffCannotCreateOrChangeClinicalPrescriptions(){
  baseline();
  var r=req(p1,"REGULAR","NORMAL",List.of("PEANUT"),List.of("LUNCH"));
  assertEquals("permission_denied",code(()->orders.prescribe(planner,k(),r)));
  assertEquals("permission_denied",code(()->orders.prescribe(cook,k(),r)));
  assertEquals("permission_denied",code(()->orders.prescribe(porter,k(),r)));
  UUID current=admin.queryForObject("SELECT id FROM medicuria_nutrition.dietary_orders WHERE patient_ref=? AND status='APPROVED'",UUID.class,p1);
  assertEquals("permission_denied",code(()->orders.revoke(planner,k(),current,new OrderService.TransitionRequest(2,"nope"))));
  assertEquals("permission_denied",code(()->orders.amend(cook,k(),current,new OrderService.AmendRequest(2,"nope",r))));
  assertEquals("permission_denied",code(()->orders.approve(planner,k(),current,new OrderService.TransitionRequest(2,"nope"))));
  assertEquals("permission_denied",code(()->production.decide(planner,k(),UUID.randomUUID(),new ProductionService.Decision(1,true,"x"))));
 }

 @Test void prescriberCannotApproveOwnOrderAndApprovalNeedsFreshAllergyReconciliation(){
  patient(p1,"SYNTHETIC-PATIENT-001","W1","B01");
  Actor both=actor(clinicianId,cell,facility,Perm.ORDER_PRESCRIBE,Perm.ORDER_APPROVE,Perm.ORDER_READ);
  Actor manager=actor(k(),cell,facility,Perm.SETTINGS_MANAGE,Perm.WORKLIST_READ);
  ok(new FacilitySettings(db).change(manager,k(),"diet_order_people",new FacilitySettings.Change(2,0L,"This hospital asks for a second person")));
  Map<String,Object> o=body(ok(orders.prescribe(both,k(),req(p1,"REGULAR","NORMAL",List.of("PEANUT"),List.of("LUNCH")))));
  assertEquals("approver_must_be_independent",code(()->orders.approve(both,k(),id(o),new OrderService.TransitionRequest(1,"self"))));
  // no allergy information at all: unknown, therefore not approvable
  assertEquals("allergy_reconciliation_required",code(()->orders.approve(approver,k(),id(o),new OrderService.TransitionRequest(1,"x"))));
  allergies(p1,1,"PEANUT","EGG");
  // the refusal names every recorded allergen the order leaves in, so that the screen can say it in words
  Violation leftIn=assertThrows(Violation.class,()->orders.approve(approver,k(),id(o),new OrderService.TransitionRequest(1,"x")));
  assertEquals("allergen_not_excluded",leftIn.code());assertEquals(List.of("EGG"),leftIn.details());
  // DB-level backstop: without the stamp of the hospital setting, approver == prescriber is refused
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_nutrition.dietary_orders SET status='APPROVED',approver_id=prescriber_id,approved_at=now(),reconciled_allergy_version=1 WHERE id=?",id(o)));
 }

 /** An allergy without a code reaches the kitchen in words: a person confirms exactly what is on record, and nothing is assumed safe. */
 @Test void allergiesInWordsAreConfirmedByAPersonForExactlyOneVersion(){
  baseline();
  var batch=dispatchedBatch();UUID meal=mealOf(batch,p1);
  ok(orders.feedAllergies(integrator,k(),p1,new OrderService.Allergies(k(),2,List.of(),clock.instant(),"WITHDRAWN",List.of("Synthetic yam","Synthetic pepper"))));
  assertEquals("HELD",status("meal_services",meal),"words stop the meals until somebody confirmed them");
  // words only with a withdrawn list, never empty
  assertEquals("invalid_allergy_feed",code(()->orders.feedAllergies(integrator,k(),p1,new OrderService.Allergies(k(),3,List.of("PEANUT"),clock.instant(),"LISTED",List.of("x")))));
  assertEquals("invalid_allergy_feed",code(()->orders.feedAllergies(integrator,k(),p1,new OrderService.Allergies(k(),3,List.of(),clock.instant(),"WITHDRAWN",List.of()))));
  UUID current=admin.queryForObject("SELECT id FROM medicuria_nutrition.dietary_orders WHERE patient_ref=? AND status='APPROVED'",UUID.class,p1);
  long cv=admin.queryForObject("SELECT version FROM medicuria_nutrition.dietary_orders WHERE id=?",Long.class,current);
  ok(orders.revoke(clinician,k(),current,new OrderService.TransitionRequest(cv,"allergies changed")));
  Map<String,Object> o=body(ok(orders.prescribe(clinician,k(),req(p1,"REGULAR","NORMAL",List.of(),List.of("LUNCH")))));
  // refused with the words; confirming another version does not count
  Violation asks=assertThrows(Violation.class,()->orders.approve(approver,k(),id(o),new OrderService.TransitionRequest(1,"x")));
  assertEquals("allergy_words_confirmation_required",asks.code());assertEquals(List.of("Synthetic yam","Synthetic pepper"),asks.details());
  assertEquals("allergy_words_confirmation_required",code(()->orders.approve(approver,k(),id(o),new OrderService.TransitionRequest(1,"x",1L))));
  // the hospital may refuse words altogether
  Actor manager=actor(k(),cell,facility,Perm.SETTINGS_MANAGE,Perm.WORKLIST_READ);
  ok(new FacilitySettings(db).change(manager,k(),"allergies_in_words_accepted",new FacilitySettings.Change(0,0L,"Only coded allergies")));
  assertEquals("allergy_reconciliation_required",code(()->orders.approve(approver,k(),id(o),new OrderService.TransitionRequest(1,"x",2L))));
  // Accepting words again is the weaker check: it waits for a second person (V018).
  assertEquals(202,new FacilitySettings(db).change(manager,k(),"allergies_in_words_accepted",new FacilitySettings.Change(1,1L,"Words are confirmed by a person")).status());
  assertEquals("allergy_reconciliation_required",code(()->orders.approve(approver,k(),id(o),new OrderService.TransitionRequest(1,"x",2L))));
  UUID wish=admin.queryForObject("SELECT proposal_id FROM medicuria_nutrition.facility_setting_proposals WHERE facility_id=? AND setting_key='allergies_in_words_accepted' AND status='PROPOSED'",UUID.class,facility);
  ok(new FacilitySettings(db).decide(actor(k(),cell,facility,Perm.SETTINGS_MANAGE,Perm.WORKLIST_READ),k(),"allergies_in_words_accepted",new FacilitySettings.Decision(wish,"APPROVE",null)));
  // the database takes no words that are not on record
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_nutrition.dietary_orders SET status='APPROVED',approver_id=gen_random_uuid(),approved_at=now(),reconciled_allergy_version=2,allergy_words_confirmed='{other}' WHERE id=?",id(o)));
  Map<String,Object> done=body(ok(orders.approve(approver,k(),id(o),new OrderService.TransitionRequest(1,"x",2L))));
  assertEquals("APPROVED",done.get("status"));assertEquals(List.of("Synthetic yam","Synthetic pepper"),done.get("allergyWordsConfirmed"));
  Safety gate=new Safety(db);java.time.LocalDate today=db.scoped(clinician,()->java.time.LocalDate.ofInstant(clock.instant(),db.zone()));
  assertFalse(db.scoped(clinician,()->gate.check(clinician,p1,id(o),null,today,MealType.LUNCH,true)).contains("ALLERGY_UNKNOWN"));
  // the ward's news that the words still stand keeps them recent
  ok(orders.feedAllergyNews(integrator,k(),p1,new OrderService.AllergyNews(2,List.of(),clock.instant())));
  // new words need a new confirmation
  ok(orders.feedAllergies(integrator,k(),p1,new OrderService.Allergies(k(),3,List.of(),clock.instant(),"WITHDRAWN",List.of("Synthetic yam"))));
  assertTrue(db.scoped(clinician,()->gate.check(clinician,p1,id(o),null,today,MealType.LUNCH,true)).contains("ALLERGY_UNKNOWN"));
 }

 @Test void conflictingDietInstructionsAreRejectedByDomainAndByDatabase(){
  patient(p1,"SYNTHETIC-PATIENT-001","W1","B01");
  assertEquals("diet_contradictory",code(()->orders.prescribe(clinician,k(),req(p1,"NIL_BY_MOUTH","NORMAL",List.of(),List.of()))));
  assertEquals("diet_contradictory",code(()->orders.prescribe(clinician,k(),req(p1,"PUREED","NORMAL",List.of(),List.of("LUNCH")))));
  assertEquals("diet_contradictory",code(()->orders.prescribe(clinician,k(),req(p1,"NIL_BY_MOUTH","NONE",List.of(),List.of("LUNCH")))));
  // bypass the Java layer entirely: the CHECK constraints still hold
  assertThrows(DataAccessException.class,()->admin.update(
   "INSERT INTO medicuria_nutrition.dietary_orders(id,cell_id,facility_id,patient_ref,clinical_order_ref,status,diet_category,texture,restrictions,"+
   "excluded_allergens,meal_timing,effective_from,prescriber_id,version) VALUES (gen_random_uuid(),?,?,?,gen_random_uuid(),'PRESCRIBED','NIL_BY_MOUTH','NORMAL','{}','{}','{}',now(),gen_random_uuid(),1)",
   cell,facility,p1));
 }

 @Test void amendmentSupersedesAtomicallyAndOrderHistoryIsImmutable(){
  baseline();
  UUID old=admin.queryForObject("SELECT id FROM medicuria_nutrition.dietary_orders WHERE patient_ref=? AND status='APPROVED'",UUID.class,p1);
  var next=req(p1,"DIABETIC","SOFT_BITE_SIZED",List.of("PEANUT"),List.of("LUNCH","DINNER"));
  Map<String,Object> am=body(ok(orders.amend(clinician,k(),old,new OrderService.AmendRequest(2,"clinical review",next))));
  assertEquals("PRESCRIBED",am.get("status"));
  assertEquals("APPROVED",status("dietary_orders",old),"the old order stays current until the amendment is independently approved");
  ok(orders.approve(approver,k(),id(am),new OrderService.TransitionRequest(1,"ok")));
  assertEquals("SUPERSEDED",status("dietary_orders",old));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.dietary_orders WHERE patient_ref=? AND status='APPROVED'",Long.class,p1));
  // approved clinical content cannot be edited in place, even by the table owner
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_nutrition.dietary_orders SET diet_category='REGULAR' WHERE id=?",id(am)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_nutrition.dietary_orders SET status='APPROVED' WHERE id=?",old));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_nutrition.dietary_orders WHERE id=?",old));
  // audit history is append-only
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_nutrition.audit_events SET action='X'"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_nutrition.audit_events"));
  assertThrows(DataAccessException.class,()->admin.execute("TRUNCATE medicuria_nutrition.audit_events"));
  List<Map<String,Object>> hist=orders.history(clinician,old);
  assertEquals(List.of("PRESCRIBE","APPROVE","SUPERSEDE"),hist.stream().map(h->(String)h.get("action")).toList());
  // an amendment cannot be made against a stale view of the order
  assertEquals("stale_version",code(()->orders.amend(clinician,k(),old,new OrderService.AmendRequest(2,"late",next))));
 }

 @Test void duplicateMealIssuanceIsImpossible(){
  baseline();
  Map<String,Object> b=dispatchedBatch();
  // second plan for the same ward/date/meal
  assertEquals("batch_already_planned",code(()->production.create(planner,k(),new ProductionService.BatchRequest("W1",DAY,"LUNCH",clock.instant().plusSeconds(3600)))));
  UUID meal=mealOf(b,p1);
  Map<String,Object> t=loadTray(meal,"TRAY-0001");
  assertEquals("tray_already_issued",code(()->delivery.load(porter,k(),new DeliveryService.LoadRequest(meal,"TRAY-0002"))));
  assertEquals("tray_already_issued",code(()->delivery.load(porter,k(),new DeliveryService.LoadRequest(mealOf(b,p2),"TRAY-0001"))));
  // DB backstops, bypassing the service layer
  assertThrows(DataAccessException.class,()->admin.update(
   "INSERT INTO medicuria_nutrition.trays(id,cell_id,facility_id,meal_service_id,tray_code,status,loaded_by,version) VALUES (gen_random_uuid(),?,?,?,'TRAY-9999','LOADED',gen_random_uuid(),1)",cell,facility,meal));
  assertThrows(DataAccessException.class,()->admin.update(
   "INSERT INTO medicuria_nutrition.meal_services(id,cell_id,facility_id,batch_id,patient_ref,order_id,ward_code,bed_code,meal_date,meal_type,diet_category,texture,status,version) "+
   "SELECT gen_random_uuid(),cell_id,facility_id,batch_id,patient_ref,order_id,ward_code,bed_code,meal_date,meal_type,diet_category,texture,'PLANNED',1 FROM medicuria_nutrition.meal_services WHERE id=?",meal));
  assertNotNull(t);
 }

 @Test void concurrentDuplicateRequestsYieldExactlyOneWinner() throws Exception{
  baseline();
  Map<String,Object> b=dispatchedBatch();
  UUID meal=mealOf(b,p1);
  ExecutorService pool=Executors.newFixedThreadPool(6);
  CyclicBarrier gate=new CyclicBarrier(6);
  List<Future<String>> f=new ArrayList<>();
  for(int i=0;i<6;i++){
   final int n=i;
   f.add(pool.submit(()->{gate.await();
    try{Reply r=delivery.load(porter,k(),new DeliveryService.LoadRequest(meal,"TRAY-C"+n+"0"));return "OK"+r.status();}
    catch(Violation v){return v.code();}catch(DataAccessException e){return "duplicate_record";}}));
  }
  List<String> results=new ArrayList<>();for(Future<String> x:f)results.add(x.get(30,TimeUnit.SECONDS));
  pool.shutdown();
  assertEquals(1,results.stream().filter(r->r.startsWith("OK2")).count(),results.toString());
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.trays WHERE meal_service_id=?",Long.class,meal));
 }

 @Test void concurrentApprovalsAreSerialisedByOptimisticVersion() throws Exception{
  patient(p1,"SYNTHETIC-PATIENT-001","W1","B01");allergies(p1,1);
  Map<String,Object> o=body(ok(orders.prescribe(clinician,k(),req(p1,"REGULAR","NORMAL",List.of(),List.of("LUNCH")))));
  Actor a2=actor(UUID.randomUUID(),cell,facility,Perm.ORDER_APPROVE,Perm.ORDER_READ);
  ExecutorService pool=Executors.newFixedThreadPool(2);CyclicBarrier gate=new CyclicBarrier(2);
  Callable<String> c1=()->{gate.await();try{return "OK"+orders.approve(approver,k(),id(o),new OrderService.TransitionRequest(1,"a")).status();}catch(Violation v){return v.code();}};
  Callable<String> c2=()->{gate.await();try{return "OK"+orders.approve(a2,k(),id(o),new OrderService.TransitionRequest(1,"b")).status();}catch(Violation v){return v.code();}};
  Future<String> f1=pool.submit(c1),f2=pool.submit(c2);
  List<String> res=List.of(f1.get(30,TimeUnit.SECONDS),f2.get(30,TimeUnit.SECONDS));
  pool.shutdown();
  assertEquals(1,res.stream().filter(r->r.equals("OK200")).count(),res.toString());
  assertEquals(1,res.stream().filter(r->r.equals("stale_version")).count(),res.toString());
 }

 @Test void idempotentReplayAndKeyReuseWithDifferentPayload(){
  patient(p1,"SYNTHETIC-PATIENT-001","W1","B01");
  UUID key=k();var r=req(p1,"REGULAR","NORMAL",List.of(),List.of("LUNCH"));
  Reply first=orders.prescribe(clinician,key,r),replay=orders.prescribe(clinician,key,r);
  assertEquals(201,first.status());assertEquals(201,replay.status());
  assertEquals(id(body(first)).toString(),String.valueOf(body(replay).get("id")));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.dietary_orders",Long.class));
  var changed=req(p1,"RENAL","NORMAL",List.of(),List.of("LUNCH"));
  assertEquals("idempotency_collision",code(()->orders.prescribe(clinician,key,changed)));
  assertEquals("idempotency_key_required",code(()->orders.prescribe(clinician,null,r)));
 }

 @Test void revokedDietaryOrderHoldsPlannedMealsAndBlocksDelivery(){
  baseline();
  Map<String,Object> b=dispatchedBatch();
  UUID meal=mealOf(b,p1);
  Map<String,Object> t=inTransit(meal,"TRAY-0001");
  UUID order=admin.queryForObject("SELECT id FROM medicuria_nutrition.dietary_orders WHERE patient_ref=? AND status='APPROVED'",UUID.class,p1);
  ok(orders.revoke(clinician,k(),order,new OrderService.TransitionRequest(2,"clinical change")));
  assertEquals("HELD",status("meal_services",meal));
  assertEquals("EXCEPTION",status("trays",id(t)));
  assertEquals("invalid_transition",code(()->delivery.deliver(porter,k(),id(t),new DeliveryService.DeliverRequest(ver(t)+1,p1,"WRISTBAND_SCAN"))));
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.trays WHERE status='DELIVERED'",Long.class));
  // and a revoked order can never be revived or re-approved
  assertEquals("invalid_transition",code(()->orders.cancel(clinician,k(),order,new OrderService.TransitionRequest(3,"again"))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_nutrition.dietary_orders SET status='APPROVED' WHERE id=?",order));
 }

 @Test void revokeRacingTheDeliveryGateNeverShipsRevokedDiet() throws Exception{
  baseline();
  Map<String,Object> b=dispatchedBatch();UUID meal=mealOf(b,p1);
  Map<String,Object> t=inTransit(meal,"TRAY-0001");
  UUID order=admin.queryForObject("SELECT id FROM medicuria_nutrition.dietary_orders WHERE patient_ref=? AND status='APPROVED'",UUID.class,p1);
  ExecutorService pool=Executors.newFixedThreadPool(2);CyclicBarrier gate=new CyclicBarrier(2);
  Future<String> rev=pool.submit(()->{gate.await();try{return "REV"+orders.revoke(clinician,k(),order,new OrderService.TransitionRequest(2,"race")).status();}catch(Violation v){return v.code();}});
  Future<String> del=pool.submit(()->{gate.await();try{return "DEL"+delivery.deliver(porter,k(),id(t),new DeliveryService.DeliverRequest(ver(t),p1,"WRISTBAND_SCAN")).status();}catch(Violation v){return v.code();}});
  String r1=rev.get(30,TimeUnit.SECONDS),r2=del.get(30,TimeUnit.SECONDS);pool.shutdown();
  assertEquals("REV200",r1);
  String trayStatus=status("trays",id(t));
  // either delivery completed strictly before the revoke committed (then revoke could not hold a DELIVERED meal)
  // or it was blocked. A delivery after the revoke committed must never succeed.
  if(r2.equals("DEL200")){
   assertEquals("DELIVERED",trayStatus);
   assertTrue(admin.queryForObject("SELECT delivered_at <= (SELECT max(occurred_at) FROM medicuria_nutrition.audit_events WHERE action='REVOKE') FROM medicuria_nutrition.trays WHERE id=?",Boolean.class,id(t)));
  }else assertEquals("EXCEPTION",trayStatus,r2);
 }

 @Test void outdatedAllergyInformationBlocksProductionAndDelivery(){
  baseline();
  Map<String,Object> b=dispatchedBatch();UUID meal=mealOf(b,p1);
  // 25 hours later with no re-verification of the allergy source: must not be shipped
  clock.now=clock.now.plus(Duration.ofHours(25));
  DeliveryService.LoadRequest load=new DeliveryService.LoadRequest(meal,"TRAY-0001");
  Reply r=delivery.load(porter,k(),load);
  assertEquals(409,r.status());assertEquals("diet_safety_block",body(r).get("error"));
  assertTrue(body(r).get("details").toString().contains("ALLERGY_OUTDATED"));
  assertEquals("HELD",status("meal_services",meal));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.delivery_incidents WHERE meal_service_id=? AND status='ESCALATED'",Long.class,meal));
  // the committed rejection replays identically
 }

 @Test void theWardsDailyNewsKeepsTheSameAllergiesRecent(){
  baseline();
  clock.now=clock.now.plus(Duration.ofHours(20));
  ok(orders.feedAllergyNews(integrator,k(),p1,new OrderService.AllergyNews(1,List.of("PEANUT"),clock.instant())));
  clock.now=clock.now.plus(Duration.ofHours(5));   // 25 hours after the check, 5 after the news
  Map<String,Object> b=newBatch();
  assertEquals(1,lines(b).size(),"only the patient with news is planned");mealOf(b,p1);
  assertTrue(b.get("exceptions").toString().contains("ALLERGY_OUTDATED"),"no news for the other patient: refused as before");
  // The hospital that wants a new check each time keeps the earlier rule.
  admin.update("INSERT INTO medicuria_nutrition.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES(?,?,'accept_daily_allergy_news','0'::jsonb,?)",cell,facility,plannerId);
  assertEquals("batch_empty",code(()->production.release(planner,k(),id(b),new ProductionService.Transition(ver(b)))));
 }

 @Test void newsNeverChangesAListAndNeverReplacesAFirstCheck(){
  baseline();
  assertEquals("source_event_conflict",code(()->orders.feedAllergyNews(integrator,k(),p1,new OrderService.AllergyNews(1,List.of(),clock.instant()))));
  assertEquals("stale_source_version",code(()->orders.feedAllergyNews(integrator,k(),p1,new OrderService.AllergyNews(2,List.of("PEANUT"),clock.instant()))));
  UUID unknown=UUID.randomUUID();patient(unknown,"SYNTHETIC-PATIENT-004","W1","B04");
  assertEquals("stale_source_version",code(()->orders.feedAllergyNews(integrator,k(),unknown,new OrderService.AllergyNews(1,List.of(),clock.instant()))));
  ok(orders.feedAllergyNews(integrator,k(),p1,new OrderService.AllergyNews(1,List.of("PEANUT"),clock.instant())));
  allergies(p1,2,"PEANUT","EGG");
  assertNull(admin.queryForObject("SELECT ward_news_at FROM medicuria_nutrition.allergy_snapshots WHERE patient_ref=?",java.sql.Timestamp.class,p1),"a new list starts its own age");
  assertEquals("permission_denied",code(()->orders.feedAllergyNews(nurse,k(),p1,new OrderService.AllergyNews(2,List.of("PEANUT","EGG"),clock.instant()))));
 }

 @Test void allergyAddedAfterApprovalBlocksUntilClinicallyReconciled(){
  baseline();
  Map<String,Object> b=dispatchedBatch();UUID meal=mealOf(b,p2);
  allergies(p2,2,"SHELLFISH");
  assertEquals("HELD",status("meal_services",meal));   // feed-time review already held it
  // defence in depth: even if that review were bypassed, the load gate still refuses
  admin.update("UPDATE medicuria_nutrition.meal_services SET status='DISPATCHED',hold_reason=NULL WHERE id=?",meal);
  Reply r=delivery.load(porter,k(),new DeliveryService.LoadRequest(meal,"TRAY-0001"));
  assertEquals(409,r.status());
  String d=body(r).get("details").toString();
  assertTrue(d.contains("ALLERGY_CHANGED")&&d.contains("ALLERGEN_CONFLICT"),d);
  var inc=admin.queryForMap("SELECT incident_type,severity FROM medicuria_nutrition.delivery_incidents WHERE meal_service_id=?",meal);
  assertEquals("ALLERGEN_RISK",inc.get("incident_type"));assertEquals("CRITICAL",inc.get("severity"));
  // stale allergy feed versions are refused (cannot roll back to an older allergy view)
  assertEquals("stale_source_version",code(()->orders.feedAllergies(integrator,k(),p2,new OrderService.Allergies(k(),1,List.of(),clock.instant()))));
 }

 @Test void activeFastingExcludesPatientFromPlanAndBlocksLater(){
  patient(p1,"SYNTHETIC-PATIENT-001","W1","B01");patient(p2,"SYNTHETIC-PATIENT-002","W1","B02");
  allergies(p1,1);allergies(p2,1);approvedOrder(p1);approvedOrder(p2);
  UUID ins=UUID.randomUUID();
  ok(orders.feedFasting(integrator,k(),ins,new OrderService.FastingFeed(k(),p1,1,"ACTIVE","PRE_PROCEDURE",clock.instant().minusSeconds(60),null,clock.instant())));
  Map<String,Object> b=newBatch();
  assertEquals(1,lines(b).size());
  assertTrue(b.get("exceptions").toString().contains("FASTING_ACTIVE"));
  // fasting revoked by the clinical authority => P1 can be planned in a new batch after cancel
  ok(orders.feedFasting(integrator,k(),ins,new OrderService.FastingFeed(k(),p1,2,"REVOKED","PRE_PROCEDURE",clock.instant().minusSeconds(60),null,clock.instant())));
  assertEquals("stale_source_version",code(()->orders.feedFasting(integrator,k(),ins,new OrderService.FastingFeed(k(),p1,2,"ACTIVE","PRE_PROCEDURE",clock.instant(),null,clock.instant()))));
 }

 @Test void aStoppedTrayIsReplacedForTheSameMealInOneStep(){
  baseline();
  Map<String,Object> b=dispatchedBatch();UUID meal=mealOf(b,p1);
  Map<String,Object> t=inTransit(meal,"TRAY-0001");
  assertEquals("invalid_transition",code(()->delivery.replace(porter,k(),id(t),new DeliveryService.ReplaceRequest(ver(t),"TRAY-0009"))),"only a stopped tray is replaced");
  Map<String,Object> x=body(ok(delivery.reportException(porter,k(),id(t),new DeliveryService.ExceptionRequest(ver(t),"DIET_MISMATCH","HIGH","wrong tray"))));
  UUID cmd=k();var ask=new DeliveryService.ReplaceRequest(ver(x),"TRAY-0009");
  assertEquals("tray_already_issued",code(()->delivery.replace(porter,k(),id(t),new DeliveryService.ReplaceRequest(ver(x),"TRAY-0001"))));
  Map<String,Object> n=body(ok(delivery.replace(porter,cmd,id(t),ask)));
  assertEquals(id(n).toString(),id(body(ok(delivery.replace(porter,cmd,id(t),ask)))).toString(),"a repeated request loads no second tray");
  assertEquals("RETURNED",status("trays",id(t)));assertEquals("DISPATCHED",status("meal_services",meal));
  assertEquals("LOADED",n.get("status"));
  Map<String,Object> go=body(ok(delivery.dispatch(porter,k(),id(n),new DeliveryService.Transition(ver(n)))));
  assertEquals("DELIVERED",body(ok(delivery.deliver(porter,k(),id(go),new DeliveryService.DeliverRequest(ver(go),p1,"WRISTBAND_SCAN")))).get("status"));
 }

 @Test void aTrayIsNotReplacedWhileTheAllergyIsNotSettled(){
  baseline();
  Map<String,Object> b=dispatchedBatch();UUID meal=mealOf(b,p1);
  Map<String,Object> t=inTransit(meal,"TRAY-0001");
  Map<String,Object> x=body(ok(delivery.reportException(porter,k(),id(t),new DeliveryService.ExceptionRequest(ver(t),"ALLERGEN_RISK","HIGH","egg on the tray"))));
  allergies(p1,2,"PEANUT","EGG");
  assertEquals(409,delivery.replace(porter,k(),id(t),new DeliveryService.ReplaceRequest(ver(x),"TRAY-0009")).status());
  assertEquals("HELD",status("meal_services",meal));assertEquals("EXCEPTION",status("trays",id(t)));
 }

 @Test void aPatientWhoComesAfterThePlanIsAddedUntilTheMealsAreCooked(){
  baseline();
  Map<String,Object> b=body(ok(production.release(planner,k(),id(newBatch()),new ProductionService.Transition(1))));
  UUID late=UUID.randomUUID();patient(late,"SYNTHETIC-PATIENT-003","W1","B03");allergies(late,1);
  Map<String,Object> r=body(ok(production.refresh(planner,k(),id(b),new ProductionService.Transition(ver(b)))));
  assertEquals(2,lines(r).size());assertTrue(r.get("exceptions").toString().contains(late.toString()),"no approved diet yet: named with the reason");
  approvedOrder(late);
  Map<String,Object> r2=body(ok(production.refresh(planner,k(),id(b),new ProductionService.Transition(ver(r)))));
  assertEquals(3,lines(r2).size());assertFalse(r2.get("exceptions").toString().contains(late.toString()));
  Map<String,Object> r3=body(ok(production.refresh(planner,k(),id(b),new ProductionService.Transition(ver(r2)))));
  assertEquals(3,lines(r3).size(),"nobody is added twice");
  Map<String,Object> done=body(ok(production.prepared(cook,k(),id(b),new ProductionService.Transition(ver(r3)))));
  assertEquals("invalid_transition",code(()->production.refresh(planner,k(),id(b),new ProductionService.Transition(ver(done)))));
 }

 @Test void aWaitingTrayComesBeforeTheServedOnes(){
  baseline();
  Map<String,Object> b=dispatchedBatch();
  Map<String,Object> t=inTransit(mealOf(b,p1),"TRAY-0001");
  ok(delivery.deliver(porter,k(),id(t),new DeliveryService.DeliverRequest(ver(t),p1,"WRISTBAND_SCAN")));
  loadTray(mealOf(b,p2),"TRAY-0002");
  @SuppressWarnings("unchecked") List<Map<String,Object>> first=(List<Map<String,Object>>)delivery.listTrays(porter,null,null,0,1).get("items");
  assertEquals("TRAY-0002",first.getFirst().get("trayCode"));
 }

 @Test void fastingStartedAfterDispatchApprovalBlocksTrayLoad(){
  baseline();
  Map<String,Object> b=dispatchedBatch();UUID meal=mealOf(b,p1);
  ok(orders.feedFasting(integrator,k(),UUID.randomUUID(),new OrderService.FastingFeed(k(),p1,1,"ACTIVE","SURGERY",clock.instant(),null,clock.instant())));
  assertEquals("HELD",status("meal_services",meal));   // feed-time review already held it
  // defence in depth: even if that review were bypassed, the load gate still refuses
  admin.update("UPDATE medicuria_nutrition.meal_services SET status='DISPATCHED',hold_reason=NULL WHERE id=?",meal);
  Reply r=delivery.load(porter,k(),new DeliveryService.LoadRequest(meal,"TRAY-0001"));
  assertEquals(409,r.status());assertTrue(body(r).get("details").toString().contains("FASTING_ACTIVE"));
  assertEquals("DIETITIAN",admin.queryForObject("SELECT escalated_to_role FROM medicuria_nutrition.delivery_incidents WHERE meal_service_id=? AND status='ESCALATED'",String.class,meal),"the first role of the shipped list");
  // A hospital without a dietitian writes its own list, and the next automatic block goes to its first role.
  ok(new FacilitySettings(db).change(actor(k(),cell,facility,Perm.SETTINGS_MANAGE,Perm.WORKLIST_READ),k(),"incident_escalation_roles",new FacilitySettings.Change(
   List.of(Map.of("code","WARD_MANAGER","en","Ward manager","fr","Cadre du service"),Map.of("code","NURSE_IN_CHARGE","en","Nurse in charge","fr","Infirmier responsable")),0L,"No dietitian here")));
  admin.update("UPDATE medicuria_nutrition.meal_services SET status='DISPATCHED',hold_reason=NULL WHERE id=?",meal);
  assertEquals(409,delivery.load(porter,k(),new DeliveryService.LoadRequest(meal,"TRAY-0002")).status());
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.delivery_incidents WHERE meal_service_id=? AND escalated_to_role='WARD_MANAGER'",Long.class,meal));
 }

 @Test void mistakenPatientIdentityIsRejectedAndEscalated(){
  baseline();
  Map<String,Object> b=dispatchedBatch();UUID meal=mealOf(b,p1);
  Map<String,Object> t=inTransit(meal,"TRAY-0001");
  Reply r=delivery.deliver(porter,k(),id(t),new DeliveryService.DeliverRequest(ver(t),p2,"WRISTBAND_SCAN"));
  assertEquals(409,r.status());assertEquals("identity_mismatch",body(r).get("error"));
  assertEquals("EXCEPTION",status("trays",id(t)));
  assertEquals("HELD",status("meal_services",meal));
  var inc=admin.queryForMap("SELECT incident_type,severity,status,escalated_to_role FROM medicuria_nutrition.delivery_incidents WHERE meal_service_id=?",meal);
  assertEquals("WRONG_PATIENT",inc.get("incident_type"));assertEquals("CRITICAL",inc.get("severity"));assertEquals("ESCALATED",inc.get("status"));
  assertNull(admin.queryForObject("SELECT delivered_at FROM medicuria_nutrition.trays WHERE id=?",Timestamp.class,id(t)));
  // a null/absent scan is refused outright
  assertEquals("identity_confirmation_required",code(()->delivery.deliver(porter,k(),id(t),new DeliveryService.DeliverRequest(ver(t),null,"WRISTBAND_SCAN"))));
 }

 // ------------------------------------------------------------------ review triggers (bed move, discharge, fasting, allergy)
 @Test void bedMoveDischargeAndNewFastingAreReviewedAtFeedTimeNotAtTheDoor(){
  baseline();
  Map<String,Object> b=dispatchedBatch();UUID m1=mealOf(b,p1),m2=mealOf(b,p2);
  Map<String,Object> t=inTransit(m1,"TRAY-0001");
  // bed move: the in-transit tray goes to EXCEPTION and the meal is held immediately, with an audit row
  ok(orders.feedPatient(integrator,k(),p1,new OrderService.PatientContext(k(),2,"SYNTHETIC-PATIENT-001","W1","B09",true,clock.instant())));
  assertEquals("HELD",status("meal_services",m1));
  assertEquals("PATIENT_MOVED",admin.queryForObject("SELECT hold_reason FROM medicuria_nutrition.meal_services WHERE id=?",String.class,m1));
  assertEquals("EXCEPTION",status("trays",id(t)));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.audit_events WHERE aggregate_id=? AND action='HOLD'",Long.class,m1));
  // an unrelated patient is untouched; an identical (same location) refresh holds nothing
  assertEquals("DISPATCHED",status("meal_services",m2));
  ok(orders.feedPatient(integrator,k(),p2,new OrderService.PatientContext(k(),2,"SYNTHETIC-PATIENT-002","W1","B02",true,clock.instant())));
  assertEquals("DISPATCHED",status("meal_services",m2));
  // newly active fasting overlapping the meal holds it
  ok(orders.feedFasting(integrator,k(),UUID.randomUUID(),new OrderService.FastingFeed(k(),p2,1,"ACTIVE","SURGERY",clock.instant().minusSeconds(60),null,clock.instant())));
  assertEquals("HELD",status("meal_services",m2));
  assertEquals("FASTING_ACTIVE",admin.queryForObject("SELECT hold_reason FROM medicuria_nutrition.meal_services WHERE id=?",String.class,m2));
  // a HELD meal can never be loaded or delivered
  assertEquals("meal_not_dispatch_approved",code(()->delivery.load(porter,k(),new DeliveryService.LoadRequest(m2,"TRAY-0002"))));
 }

 @Test void dischargeHoldsUndeliveredMealsAndDeliveredMealsAreLeftAlone(){
  baseline();
  Map<String,Object> b=dispatchedBatch();UUID m1=mealOf(b,p1),m2=mealOf(b,p2);
  Map<String,Object> t=inTransit(m2,"TRAY-0002");
  t=body(ok(delivery.deliver(porter,k(),id(t),new DeliveryService.DeliverRequest(ver(t),p2,"WRISTBAND_SCAN"))));
  ok(orders.feedPatient(integrator,k(),p1,new OrderService.PatientContext(k(),2,"SYNTHETIC-PATIENT-001","W1","B01",false,clock.instant())));
  ok(orders.feedPatient(integrator,k(),p2,new OrderService.PatientContext(k(),2,"SYNTHETIC-PATIENT-002","W1","B02",false,clock.instant())));
  assertEquals("PATIENT_DISCHARGED",admin.queryForObject("SELECT hold_reason FROM medicuria_nutrition.meal_services WHERE id=?",String.class,m1));
  assertEquals("DELIVERED",status("meal_services",m2));
  assertEquals("DELIVERED",status("trays",id(t)));
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.dietary_orders WHERE patient_ref IN (?,?) AND status IN ('PRESCRIBED','APPROVED')",Long.class,p1,p2),"the diet ends with the stay");
  assertEquals("STAY_ENDED",admin.queryForObject("SELECT DISTINCT status_reason FROM medicuria_nutrition.dietary_orders WHERE patient_ref=? AND status='EXPIRED'",String.class,p1));
 }

 @Test void theDietTheWardWroteIsStoredUntilTheStayEnds(){
  baseline();String sql="SELECT ward_diet FROM medicuria_nutrition.patient_context WHERE patient_ref=?";
  ok(orders.feedPatient(integrator,k(),p1,new OrderService.PatientContext(k(),2,"SYNTHETIC-PATIENT-001","W1","B01",true,clock.instant(),"No salt",clock.instant())));
  assertEquals("No salt",admin.queryForObject(sql,String.class,p1));
  ok(orders.feedPatient(integrator,k(),p1,new OrderService.PatientContext(k(),3,"SYNTHETIC-PATIENT-001","W1","B01",false,clock.instant())));
  assertNull(admin.queryForObject(sql,String.class,p1));
 }

 @Test void allergyAddedAfterPlanningHoldsOnlyAffectedUndeliveredMeals(){
  baseline();
  Map<String,Object> b=dispatchedBatch();UUID m1=mealOf(b,p1),m2=mealOf(b,p2);
  allergies(p2,2,"SHELLFISH");
  assertEquals("HELD",status("meal_services",m2));
  assertEquals("DISPATCHED",status("meal_services",m1));
  allergies(p1,2,"PEANUT");   // same codes, newer source version: still needs clinical re-reconciliation
  assertEquals("HELD",status("meal_services",m1));
 }

 @Test void invalidHandoversAreRefused(){
  baseline();
  Map<String,Object> b=dispatchedBatch();UUID meal=mealOf(b,p1);
  Map<String,Object> t=loadTray(meal,"TRAY-0001");
  // cannot deliver a tray that has not left the kitchen
  assertEquals("invalid_transition",code(()->delivery.deliver(porter,k(),id(t),new DeliveryService.DeliverRequest(ver(t),p1,"WRISTBAND_SCAN"))));
  assertEquals("invalid_transition",code(()->delivery.acknowledge(nurse,k(),id(t),new DeliveryService.Transition(ver(t)))));
  Map<String,Object> t2=body(ok(delivery.dispatch(porter,k(),id(t),new DeliveryService.Transition(ver(t)))));
  assertEquals("stale_version",code(()->delivery.dispatch(porter,k(),id(t),new DeliveryService.Transition(ver(t)))));
  assertEquals("invalid_identity_method",code(()->delivery.deliver(porter,k(),id(t),new DeliveryService.DeliverRequest(ver(t2),p1,"GUESS"))));
  Map<String,Object> d=body(ok(delivery.deliver(porter,k(),id(t),new DeliveryService.DeliverRequest(ver(t2),p1,"DUAL_VERBAL"))));
  // the deliverer cannot acknowledge their own delivery
  Actor porterAsNurse=actor(porterId,cell,facility,Perm.ACK_RECORD,Perm.DELIVERY_RECORD,Perm.DELIVERY_READ);
  assertEquals("ack_must_be_independent",code(()->delivery.acknowledge(porterAsNurse,k(),id(d),new DeliveryService.Transition(ver(d)))));
  assertEquals("permission_denied",code(()->delivery.acknowledge(porter,k(),id(d),new DeliveryService.Transition(ver(d)))));
  ok(delivery.acknowledge(nurse,k(),id(d),new DeliveryService.Transition(ver(d))));
  // delivery evidence is immutable afterwards
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_nutrition.trays SET delivered_by=gen_random_uuid() WHERE id=?",id(t)));
  // meals that were never dispatch-approved cannot be loaded
  UUID other=mealOf(b,p2);
  admin.update("UPDATE medicuria_nutrition.meal_services SET status='PREPARED' WHERE id=?",other);
  assertEquals("meal_not_dispatch_approved",code(()->delivery.load(porter,k(),new DeliveryService.LoadRequest(other,"TRAY-0002"))));
 }

 /** Two people is chosen by one person; going back to one waits for another person, in the service and in the database (V018). */
 @Test void goingBackToOnePersonNeedsASecondPerson(){
  Actor manager=actor(k(),cell,facility,Perm.SETTINGS_MANAGE,Perm.WORKLIST_READ),other=actor(k(),cell,facility,Perm.SETTINGS_MANAGE,Perm.WORKLIST_READ);
  var settings=new FacilitySettings(db);
  for(String key:List.of("diet_order_people","meal_dispatch_people")){
   ok(settings.change(manager,k(),key,new FacilitySettings.Change(2,0L,"This hospital asks for a second person")));
   assertEquals(202,settings.change(manager,k(),key,new FacilitySettings.Change(1,1L,"One dietitian works this month")).status());
   assertEquals("2",admin.queryForObject("SELECT value::text FROM medicuria_nutrition.facility_settings WHERE cell_id=? AND setting_key=?",String.class,cell,key),"nothing changes yet");
   assertThrows(org.springframework.dao.DataAccessException.class,()->db.scoped(manager,()->db.jdbc.update("UPDATE medicuria_nutrition.facility_settings SET value='1'::jsonb,version=version+1,updated_by=? WHERE setting_key=?",manager.id(),key)),
    "the database refuses it without the approval");
   UUID proposal=admin.queryForObject("SELECT proposal_id FROM medicuria_nutrition.facility_setting_proposals WHERE cell_id=? AND setting_key=? AND status='PROPOSED'",UUID.class,cell,key);
   assertEquals("approver_must_be_independent",code(()->settings.decide(manager,k(),key,new FacilitySettings.Decision(proposal,"APPROVE",null))));
   ok(settings.decide(other,k(),key,new FacilitySettings.Decision(proposal,"APPROVE",null)));
   assertEquals("1",admin.queryForObject("SELECT value::text FROM medicuria_nutrition.facility_settings WHERE cell_id=? AND setting_key=?",String.class,cell,key));
  }
 }

 /** Allergies read in words is the weaker check: one person switches it off, two people switch it on again (V018). */
 @Test void theWeakerAllergyCheckIsSwitchedOnByTwoPeople(){
  Actor manager=actor(k(),cell,facility,Perm.SETTINGS_MANAGE,Perm.WORKLIST_READ);var settings=new FacilitySettings(db);String key="allergies_in_words_accepted";
  ok(settings.change(manager,k(),key,new FacilitySettings.Change(0,0L,"Only the kitchen's own list")));
  assertEquals(202,settings.change(manager,k(),key,new FacilitySettings.Change(1,1L,"The list is not ready")).status());
  assertEquals("0",admin.queryForObject("SELECT value::text FROM medicuria_nutrition.facility_settings WHERE cell_id=? AND setting_key=?",String.class,cell,key));
 }

 /** Where the hospital lets one person work alone, the one who brought the tray acknowledges it. */
 @Test void onePersonMayAcknowledgeWhereTheHospitalAllowsIt(){
  baseline();Actor manager=actor(k(),cell,facility,Perm.SETTINGS_MANAGE,Perm.WORKLIST_READ);var settings=new FacilitySettings(db);
  // Loosening a check is a proposal: nothing changes until a second person approves it.
  assertEquals(202,settings.change(manager,k(),"tray_acknowledgement_people",new FacilitySettings.Change(1,0L,"One person serves the ward")).status());
  UUID proposal=admin.queryForObject("SELECT proposal_id FROM medicuria_nutrition.facility_setting_proposals WHERE cell_id=?",UUID.class,cell);
  assertEquals("approver_must_be_independent",code(()->settings.decide(manager,k(),"tray_acknowledgement_people",new FacilitySettings.Decision(proposal,"APPROVE",null))));
  ok(settings.decide(actor(k(),cell,facility,Perm.SETTINGS_MANAGE,Perm.WORKLIST_READ),k(),"tray_acknowledgement_people",new FacilitySettings.Decision(proposal,"APPROVE",null)));
  Map<String,Object> b=dispatchedBatch(),t=inTransit(mealOf(b,p1),"TRAY-0001");
  Map<String,Object> d=body(ok(delivery.deliver(porter,k(),id(t),new DeliveryService.DeliverRequest(ver(t),p1,"DUAL_VERBAL"))));
  ok(delivery.acknowledge(actor(porterId,cell,facility,Perm.ACK_RECORD,Perm.DELIVERY_RECORD,Perm.DELIVERY_READ),k(),id(d),new DeliveryService.Transition(ver(d))));
 }

 @Test void dispatchApprovalMustBeIndependentAndSubstitutionsMustBeDecided(){
  baseline();
  Map<String,Object> b=newBatch();
  b=body(ok(production.release(planner,k(),id(b),new ProductionService.Transition(ver(b)))));
  UUID meal=mealOf(b,p2);
  Map<String,Object> s=body(ok(production.propose(planner,k(),new ProductionService.SubstitutionRequest(meal,"RICE_MEAL","POTATO_MEAL",List.of(),"OUT_OF_STOCK"))));
  final Map<String,Object> released=b;
  assertEquals("substitutions_pending",code(()->production.prepared(cook,k(),id(released),new ProductionService.Transition(ver(released)))));
  assertEquals("decider_must_be_independent",code(()->production.decide(
   actor(plannerId,cell,facility,Perm.SUBST_DECIDE),k(),id(s),new ProductionService.Decision(1,true,"self"))));
  admin.update("INSERT INTO medicuria_nutrition.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES(?,?,'substitution_people','1'::jsonb,?)",cell,facility,plannerId);
  ok(production.decide(actor(plannerId,cell,facility,Perm.SUBST_DECIDE),k(),id(s),new ProductionService.Decision(1,true,"self")));
  @SuppressWarnings("unchecked") List<Map<String,Object>> listed=(List<Map<String,Object>>)production.listSubstitutions(planner,"APPROVED",0,25).get("items");
  assertTrue(listed.stream().anyMatch(x->String.valueOf(x.get("id")).equals(String.valueOf(id(s)))&&meal.equals(x.get("mealServiceId"))&&x.get("wardCode")!=null));
  assertEquals("invalid_status",code(()->production.listSubstitutions(planner,"BOGUS",0,25)));
  assertThrows(RuntimeException.class,()->production.listSubstitutions(actor(cookId,cell,facility,Perm.PREP_RECORD),null,0,25));
  Map<String,Object> prep=body(ok(production.prepared(cook,k(),id(b),new ProductionService.Transition(ver(b)))));
  Actor plannerAsDispatcher=actor(plannerId,cell,facility,Perm.DISPATCH_APPROVE),manager=actor(k(),cell,facility,Perm.SETTINGS_MANAGE,Perm.WORKLIST_READ);
  ok(new FacilitySettings(db).change(manager,k(),"meal_dispatch_people",new FacilitySettings.Change(2,0L,"This hospital asks for a second person")));
  assertEquals("dispatch_must_be_independent",code(()->production.approveDispatch(plannerAsDispatcher,k(),id(prep),new ProductionService.Transition(ver(prep)))));
  Actor cookAsDispatcher=actor(cookId,cell,facility,Perm.DISPATCH_APPROVE);
  assertEquals("dispatch_must_be_independent",code(()->production.approveDispatch(cookAsDispatcher,k(),id(prep),new ProductionService.Transition(ver(prep)))));
  // a second person may
  ok(production.approveDispatch(dispatcher,k(),id(prep),new ProductionService.Transition(ver(prep))));
  assertEquals("DISPATCH_APPROVED",status("production_batches",id(prep)));
  assertEquals(false,admin.queryForObject("SELECT own_dispatch_allowed FROM medicuria_nutrition.production_batches WHERE id=?",Boolean.class,id(prep)));
 }

 /** A batch cooked by the cook, waiting to leave the kitchen. */
 Map<String,Object> cookedBatch(){
  Map<String,Object> b=newBatch();
  b=body(ok(production.release(planner,k(),id(b),new ProductionService.Transition(ver(b)))));
  return body(ok(production.prepared(cook,k(),id(b),new ProductionService.Transition(ver(b)))));
 }

 /** As shipped (meal_dispatch_people = 1) one dietitian plans a meal and lets it leave; the cook never may, and the history says who did both. */
 @Test void oneDietitianMayLetTheirOwnPlanLeaveButTheCookNeverMay(){
  baseline();
  Map<String,Object> b=cookedBatch();
  Actor plannerAsDispatcher=actor(plannerId,cell,facility,Perm.DISPATCH_APPROVE),cookAsDispatcher=actor(cookId,cell,facility,Perm.DISPATCH_APPROVE);
  assertEquals("dispatch_must_be_independent",code(()->production.approveDispatch(cookAsDispatcher,k(),id(b),new ProductionService.Transition(ver(b)))));
  // the database holds both rules: the planner only with the stamp of the setting, the cook not even with it
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_nutrition.production_batches SET status='DISPATCH_APPROVED',dispatch_approved_by=planned_by,dispatch_approved_at=now() WHERE id=?",id(b)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_nutrition.production_batches SET status='DISPATCH_APPROVED',dispatch_approved_by=prepared_by,dispatch_approved_at=now(),own_dispatch_allowed=true WHERE id=?",id(b)));
  ok(production.approveDispatch(plannerAsDispatcher,k(),id(b),new ProductionService.Transition(ver(b))));
  assertEquals("DISPATCH_APPROVED",status("production_batches",id(b)));
  assertEquals("DISPATCHED",status("meal_services",mealOf(b,p1)));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.audit_events WHERE aggregate_id=? AND action='DISPATCH_APPROVE' AND actor_id=? "+
   "AND details @> '{\"ownPlan\":true,\"ownPlanAllowed\":true}'",Long.class,id(b),plannerId));
 }

 /** One person less changes nothing in the check of the meals: with an allergy list that is too old no meal leaves. */
 @Test void theSafetyCheckStillStopsAMealThatThePlannerLetsLeave(){
  baseline();
  Map<String,Object> b=cookedBatch();
  Actor plannerAsDispatcher=actor(plannerId,cell,facility,Perm.DISPATCH_APPROVE);
  admin.update("UPDATE medicuria_nutrition.allergy_snapshots SET verified_at=verified_at-interval '30 days'");
  assertEquals("batch_empty",code(()->production.approveDispatch(plannerAsDispatcher,k(),id(b),new ProductionService.Transition(ver(b)))));
  assertEquals("PREPARED",status("production_batches",id(b)));
 }

 /** V016 on a database in use: meals that left before stay as they are, and a meal cooked before the update can leave after it. */
 @Test void theUpdateKeepsEarlierMealsAndLetsWaitingOnesLeave()throws Exception{
  baseline();
  Map<String,Object> left=dispatchedBatch();
  Map<String,Object> plan=body(ok(production.create(planner,k(),new ProductionService.BatchRequest("W1",DAY,"DINNER",clock.instant().plusSeconds(4*3600)))));
  Map<String,Object> released=body(ok(production.release(planner,k(),id(plan),new ProductionService.Transition(ver(plan)))));
  Map<String,Object> waiting=body(ok(production.prepared(cook,k(),id(released),new ProductionService.Transition(ver(released)))));
  Actor manager=actor(k(),cell,facility,Perm.SETTINGS_MANAGE,Perm.WORKLIST_READ);
  ok(new FacilitySettings(db).change(manager,k(),"diet_order_people",new FacilitySettings.Change(2,0L,"A setting saved before the update")));
  // back to the table as it was before V016, then the update again
  admin.execute(Files.readString(Path.of("db","undo","U016__m26_one_dietitian_lets_meals_leave.sql")));
  admin.execute(Files.readString(Path.of("db","migration","V016__m26_one_dietitian_lets_meals_leave.sql")));
  assertEquals("DISPATCH_APPROVED",status("production_batches",id(left)));
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.production_batches WHERE own_dispatch_allowed",Long.class));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.facility_settings",Long.class));
  ok(production.approveDispatch(actor(plannerId,cell,facility,Perm.DISPATCH_APPROVE),k(),id(waiting),new ProductionService.Transition(ver(waiting))));
  assertEquals("DISPATCH_APPROVED",status("production_batches",id(waiting)));
 }

 @Test void substitutionWithPatientAllergenCannotBeApproved(){
  baseline();
  Map<String,Object> b=newBatch();UUID meal=mealOf(b,p1);
  Map<String,Object> s=body(ok(production.propose(planner,k(),new ProductionService.SubstitutionRequest(meal,"RICE_MEAL","SATAY",List.of("PEANUT"),"OUT_OF_STOCK"))));
  assertEquals("substitution_allergen_conflict",code(()->production.decide(approver,k(),id(s),new ProductionService.Decision(1,true,"x"))));
  ok(production.decide(approver,k(),id(s),new ProductionService.Decision(1,false,"rejected")));
 }

 @Test void releaseHoldsLinesWhoseDietChangedSincePlanning(){
  baseline();
  Map<String,Object> b=newBatch();
  UUID order=admin.queryForObject("SELECT id FROM medicuria_nutrition.dietary_orders WHERE patient_ref=? AND status='APPROVED'",UUID.class,p2);
  ok(orders.revoke(clinician,k(),order,new OrderService.TransitionRequest(2,"changed")));
  Map<String,Object> rel=body(ok(production.release(planner,k(),id(b),new ProductionService.Transition(ver(b)))));
  assertEquals(1,lines(rel).stream().filter(l->"PLANNED".equals(l.get("status"))).count());
  assertEquals(1,lines(rel).stream().filter(l->"HELD".equals(l.get("status"))).count());
  @SuppressWarnings("unchecked") Map<String,Object> portions=(Map<String,Object>)rel.get("portions");
  assertEquals(1,((Number)portions.get("TOTAL")).intValue());
 }

 @Test void cutoffIsEnforced(){
  baseline();
  Map<String,Object> b=newBatch();
  clock.now=clock.now.plus(Duration.ofHours(5));
  assertEquals("cutoff_passed",code(()->production.release(planner,k(),id(b),new ProductionService.Transition(ver(b)))));
  assertEquals("cutoff_passed",code(()->production.create(planner,k(),new ProductionService.BatchRequest("W2",DAY,"LUNCH",clock.instant().minusSeconds(1)))));
 }

 @Test void crossHospitalAndCrossFacilityAccessIsImpossible()throws Exception{
  baseline();
  Map<String,Object> b=dispatchedBatch();UUID meal=mealOf(b,p1);Map<String,Object> t=loadTray(meal,"TRAY-0001");
  UUID order=admin.queryForObject("SELECT id FROM medicuria_nutrition.dietary_orders WHERE patient_ref=? AND status='APPROVED'",UUID.class,p1);
  Actor otherCell=actor(UUID.randomUUID(),UUID.randomUUID(),facility,Perm.ORDER_READ,Perm.ORDER_REVOKE,Perm.WORKLIST_READ,Perm.DELIVERY_READ,Perm.DELIVERY_RECORD,Perm.PLAN_MANAGE);
  Actor otherFacility=actor(UUID.randomUUID(),cell,UUID.randomUUID(),Perm.ORDER_READ,Perm.ORDER_REVOKE,Perm.WORKLIST_READ,Perm.DELIVERY_READ,Perm.DELIVERY_RECORD,Perm.PLAN_MANAGE);
  for(Actor foreign:List.of(otherCell,otherFacility)){
   assertEquals("not_found",code(()->orders.get(foreign,order)));
   assertEquals("not_found",code(()->orders.revoke(foreign,k(),order,new OrderService.TransitionRequest(2,"x"))));
   assertEquals("not_found",code(()->production.get(foreign,id(b))));
   assertEquals("not_found",code(()->delivery.get(foreign,id(t))));
   assertEquals("not_found",code(()->worklist.detail(foreign,p1)));
   assertEquals(0L,((Number)worklist.list(foreign,new WorklistService.Query(null,null,null,null,null,null,null,null,null,0,50)).get("total")).longValue());
   assertEquals(0L,((Number)orders.list(foreign,null,null,0,50).get("total")).longValue());
   assertEquals("patient_unknown",code(()->orders.prescribe(actor(UUID.randomUUID(),foreign.cell(),foreign.facility(),Perm.ORDER_PRESCRIBE),k(),req(p1,"REGULAR","NORMAL",List.of(),List.of("LUNCH")))));
  }
  // raw SQL under the runtime principal: no scope => nothing; wrong scope => nothing; forged insert => rejected by RLS
  try(Connection c=runtimeDs.getConnection()){
   c.setAutoCommit(false);
   assertEquals(0,count(c,"SELECT count(*) FROM medicuria_nutrition.dietary_orders"));
   try(PreparedStatement ps=c.prepareStatement("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)")){
    ps.setString(1,UUID.randomUUID().toString());ps.setString(2,facility.toString());ps.execute();
   }
   assertEquals(0,count(c,"SELECT count(*) FROM medicuria_nutrition.patient_context"));
   assertEquals(0,count(c,"SELECT count(*) FROM medicuria_nutrition.audit_events"));
   assertThrows(SQLException.class,()->{
    try(Statement s=c.createStatement()){s.execute("INSERT INTO medicuria_nutrition.consumed_events(cell_id,facility_id,source_event_id,kind) VALUES ('"+cell+"','"+facility+"',gen_random_uuid(),'ALLERGY')");}
   });
   c.rollback();
  }
 }
 static int count(Connection c,String sql)throws SQLException{try(Statement s=c.createStatement();ResultSet r=s.executeQuery(sql)){r.next();return r.getInt(1);}}

 @Test void runtimeRoleIsLeastPrivilegedAndRlsIsForcedEverywhere()throws Exception{
  List<String> unforced=admin.queryForList("SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_nutrition' AND c.relkind='r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)",String.class);
  assertEquals(List.of(),unforced);
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM information_schema.role_table_grants WHERE grantee='medicuria_nutrition_runtime' AND table_schema='medicuria_nutrition' AND privilege_type IN ('DELETE','TRUNCATE')",Long.class));
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM information_schema.role_table_grants WHERE grantee='medicuria_nutrition_runtime' AND table_name IN ('audit_events','outbox','consumed_events') AND privilege_type IN ('UPDATE')",Long.class));
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM information_schema.role_table_grants WHERE grantee='PUBLIC' AND table_schema='medicuria_nutrition'",Long.class));
  // an owner-level or BYPASSRLS login is refused by the service
  DriverManagerDataSource ads=new DriverManagerDataSource(adminUrl,adminUser,adminPassword);
  Db bad=new Db(new JdbcTemplate(ads),JsonMapper.builder().build(),new DataSourceTransactionManager(ads),clock,"medicuria_nutrition_runtime",24,120,"UTC");
  assertEquals("database_role_denied",code(()->new OrderService(bad).get(clinician,UUID.randomUUID())));
  assertThrows(IllegalStateException.class,()->new Db(admin,JsonMapper.builder().build(),new DataSourceTransactionManager(ads),clock,"postgres",24,120,"UTC"));
  // runtime principal cannot rewrite history even in its own scope
  try(Connection c=runtimeDs.getConnection()){
   c.setAutoCommit(false);
   try(PreparedStatement ps=c.prepareStatement("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)")){ps.setString(1,cell.toString());ps.setString(2,facility.toString());ps.execute();}
   assertThrows(SQLException.class,()->{try(Statement s=c.createStatement()){s.execute("DELETE FROM medicuria_nutrition.audit_events");}});
   c.rollback();
  }
 }

 @Test void worklistFiltersSortsPagesAndFlagsExceptions(){
  baseline();
  patient(UUID.randomUUID(),"SYNTHETIC-PATIENT-003","W2","B07"); // admitted, no allergy info, no order => unknown diet
  ok(orders.feedFasting(integrator,k(),UUID.randomUUID(),new OrderService.FastingFeed(k(),p2,1,"ACTIVE","SURGERY",clock.instant().minusSeconds(60),null,clock.instant())));
  var all=worklist.list(planner,new WorklistService.Query(null,null,null,null,null,null,null,"ward","asc",0,25));
  assertEquals(3L,((Number)all.get("total")).longValue());
  @SuppressWarnings("unchecked") List<Map<String,Object>> items=(List<Map<String,Object>>)all.get("items");
  assertEquals("SYNTHETIC-PATIENT-001",items.get(0).get("patientLabel"));
  assertEquals(List.of("W1","W1","W2"),items.stream().map(i->(String)i.get("wardCode")).toList());
  Map<String,Object> r1=items.get(0),r2=items.get(1),r3=items.get(2);
  assertEquals(List.of(),r1.get("exceptions"));assertEquals(false,r1.get("hasException"));
  assertEquals(List.of("FASTING_ACTIVE"),r2.get("exceptions"));assertEquals(true,r2.get("hasException"));
  assertTrue(r3.get("exceptions").toString().contains("DIET_UNKNOWN"));
  // every row flagged by the SQL mirror has at least one code from the domain gate, and vice versa
  for(Map<String,Object> r:items)assertEquals(Boolean.TRUE.equals(r.get("hasException")),!((List<?>)r.get("exceptions")).isEmpty(),r.toString());
  assertEquals(2L,total(new WorklistService.Query("W1",null,null,null,null,null,null,null,null,0,25)));
  assertEquals(1L,total(new WorklistService.Query(null,null,null,true,null,null,null,null,null,0,25)));
  assertEquals(1L,total(new WorklistService.Query(null,null,null,null,true,null,null,null,null,0,25)));
  assertEquals(2L,total(new WorklistService.Query(null,null,null,null,null,true,null,null,null,0,25)));
  assertEquals(1L,total(new WorklistService.Query(null,null,null,null,null,false,null,null,null,0,25)));
  assertEquals(1L,total(new WorklistService.Query(null,null,"NONE",null,null,null,null,null,null,0,25)));
  assertEquals(1L,total(new WorklistService.Query(null,null,null,null,null,null,"patient-002",null,null,0,25)));
  assertEquals(0L,total(new WorklistService.Query(null,null,null,null,null,null,"%",null,null,0,25)));
  var desc=worklist.list(planner,new WorklistService.Query(null,null,null,null,null,null,null,"patient","desc",0,2));
  @SuppressWarnings("unchecked") List<Map<String,Object>> d=(List<Map<String,Object>>)desc.get("items");
  assertEquals(2,d.size());assertEquals("SYNTHETIC-PATIENT-003",d.get(0).get("patientLabel"));assertEquals(3L,((Number)desc.get("total")).longValue());
  assertEquals("invalid_sort",code(()->worklist.list(planner,new WorklistService.Query(null,null,null,null,null,null,null,"patient_label; DROP TABLE x","asc",0,2))));
  assertEquals("invalid_pagination",code(()->worklist.list(planner,new WorklistService.Query(null,null,null,null,null,null,null,null,null,0,1000))));
  assertEquals("permission_denied",code(()->worklist.list(integrator,new WorklistService.Query(null,null,null,null,null,null,null,null,null,0,5))));
 }
 /** The diet list must not wait while somebody changes a diet or an allergy, and still shows the same reasons. */
 @Test void theDietListIsShownWhileADietAndAnAllergyAreLocked()throws Exception{
  baseline();
  var q=new WorklistService.Query(null,null,null,null,null,null,null,"ward","asc",0,25);
  var before=worklist.list(planner,q);
  try(Connection writer=admin.getDataSource().getConnection();Statement s=writer.createStatement()){
   writer.setAutoCommit(false);
   s.execute("SELECT 1 FROM medicuria_nutrition.dietary_orders FOR UPDATE");s.execute("SELECT 1 FROM medicuria_nutrition.allergy_snapshots FOR UPDATE");
   var during=assertTimeoutPreemptively(Duration.ofSeconds(10),()->worklist.list(planner,q));
   assertEquals(2L,((Number)during.get("total")).longValue());assertEquals(before,during);
   writer.rollback();
  }
 }
 long total(WorklistService.Query q){return ((Number)worklist.list(planner,q).get("total")).longValue();}

 @Test void incidentsEscalateAndResolveWithIndependence(){
  baseline();
  Map<String,Object> b=dispatchedBatch();UUID meal=mealOf(b,p1);Map<String,Object> t=inTransit(meal,"TRAY-0001");
  Map<String,Object> ex=body(ok(delivery.reportException(porter,k(),id(t),new DeliveryService.ExceptionRequest(ver(t),"LATE","LOW","ward closed for round"))));
  assertEquals("EXCEPTION",ex.get("status"));
  UUID inc=admin.queryForObject("SELECT id FROM medicuria_nutrition.delivery_incidents WHERE meal_service_id=?",UUID.class,meal);
  Actor porterEsc=actor(porterId,cell,facility,Perm.INCIDENT_ESCALATE,Perm.INCIDENT_RESOLVE);
  Map<String,Object> e=body(ok(delivery.escalate(nurse,k(),inc,new DeliveryService.EscalateRequest(1,"NURSE_IN_CHARGE"))));
  assertEquals("ESCALATED",e.get("status"));
  assertEquals("resolver_must_be_independent",code(()->delivery.resolve(porterEsc,k(),inc,new DeliveryService.ResolveRequest(2,"self-resolve"))));
  assertEquals("resolution_note_required",code(()->delivery.resolve(nurse,k(),inc,new DeliveryService.ResolveRequest(2,""))));
  Map<String,Object> r=body(ok(delivery.resolve(nurse,k(),inc,new DeliveryService.ResolveRequest(2,"re-delivered after round"))));
  assertEquals("RESOLVED",r.get("status"));
  assertEquals("invalid_transition",code(()->delivery.resolve(nurse,k(),inc,new DeliveryService.ResolveRequest(3,"again"))));
 }

 @Test void withdrawalHoldsOnlyUndeliveredMealsAndCannotBeReplayedAcrossPatients(){
  baseline();var batch=dispatchedBatch();UUID m1=mealOf(batch,p1),m2=mealOf(batch,p2);
  var t1=inTransit(m1,"TRAY-WITHDRAWN-1");var t2=inTransit(m2,"TRAY-WITHDRAWN-2");
  ok(delivery.deliver(porter,k(),id(t2),new DeliveryService.DeliverRequest(ver(t2),p2,"WRISTBAND_SCAN")));
  UUID ev=k();
  var withdrawn=new OrderService.Allergies(ev,2,List.of(),clock.instant(),"WITHDRAWN");
  assertEquals("applied",body(ok(orders.feedAllergies(integrator,k(),p1,withdrawn))).get("status"));
  assertEquals("HELD",status("meal_services",m1));
  assertEquals("EXCEPTION",status("trays",id(t1)));
  assertEquals(List.of(),worklist.detail(clinician,p1).get("allergies"));
  assertEquals("already_applied",body(ok(orders.feedAllergies(integrator,k(),p1,withdrawn))).get("status"));
  assertEquals("source_event_conflict",code(()->orders.feedAllergies(integrator,k(),p2,withdrawn)));
  assertEquals("source_event_conflict",code(()->orders.feedAllergies(integrator,k(),p1,new OrderService.Allergies(ev,2,List.of(),clock.instant()))));
  assertEquals("DELIVERED",status("meal_services",m2));assertEquals("DELIVERED",status("trays",id(t2)));
  // A later withdrawal for the patient who has already received a meal preserves that delivery record.
  ok(orders.feedAllergies(integrator,k(),p2,new OrderService.Allergies(k(),2,List.of(),clock.instant(),"UNKNOWN")));
  assertEquals("DELIVERED",status("meal_services",m2));assertEquals("DELIVERED",status("trays",id(t2)));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.audit_events WHERE aggregate_id=? AND action='HOLD'",Long.class,m1));
 }

 @Test void invalidStateCodeCombinationsCannotCreateOrReplaceAnAssessment(){
  patient(p1,"SYNTHETIC-PATIENT","W1","B01");UUID event=k();
  for(var bad:List.of(new OrderService.Allergies(event,1,null,clock.instant()),
    new OrderService.Allergies(event,1,List.of(),clock.instant(),"LISTED"),
    new OrderService.Allergies(event,1,List.of("SYNTH_ONE"),clock.instant(),"NO_KNOWN"),
    new OrderService.Allergies(event,1,List.of("SYNTH_ONE"),clock.instant(),"UNKNOWN"),
    new OrderService.Allergies(event,1,List.of(),clock.instant(),"UNREVIEWED"))){
   assertEquals("invalid_allergy_feed",code(()->orders.feedAllergies(integrator,k(),p1,bad)));
  }
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.consumed_events WHERE source_event_id=?",Long.class,event));
  ok(orders.feedAllergies(integrator,k(),p1,new OrderService.Allergies(event,1,List.of(),clock.instant(),"UNKNOWN")));
  var proposal=body(ok(orders.prescribe(clinician,k(),req(p1,"REGULAR","NORMAL",List.of(),List.of("LUNCH")))));
  assertEquals("allergy_reconciliation_required",code(()->orders.approve(approver,k(),id(proposal),new OrderService.TransitionRequest(ver(proposal),"checked"))));
 }

 /** One undelivered tray per call, reported by the porter; the incident id is returned. */
 UUID reported(UUID meal,String trayCode,String severity){
  Map<String,Object> t=inTransit(meal,trayCode);
  ok(delivery.reportException(porter,k(),id(t),new DeliveryService.ExceptionRequest(ver(t),"LATE",severity,"synthetic delay")));
  return admin.queryForObject("SELECT id FROM medicuria_nutrition.delivery_incidents WHERE meal_service_id=?",UUID.class,meal);
 }
 Map<String,Object> incidentRead(UUID id){
  @SuppressWarnings("unchecked") List<Map<String,Object>> items=(List<Map<String,Object>>)delivery.listIncidents(nurse,null,0,100).get("items");
  return items.stream().filter(i->id.equals(i.get("id"))).findFirst().orElseThrow();
 }
 List<String> incidentAudit(UUID id){
  return admin.queryForList("SELECT action||':'||COALESCE(from_status,'-')||'>'||to_status FROM medicuria_nutrition.audit_events WHERE aggregate_id=? ORDER BY aggregate_version",String.class,id);
 }

 @Test void resolvingANeverEscalatedIncidentRecordsNoEscalation(){
  baseline();
  UUID inc=reported(mealOf(dispatchedBatch(),p1),"TRAY-0001","LOW");
  UUID key=k();var request=new DeliveryService.ResolveRequest(1,"re-delivered after round");
  Map<String,Object> r=body(ok(delivery.resolve(nurse,key,inc,request)));
  assertEquals("RESOLVED",r.get("status"));assertEquals(nurseId,r.get("resolvedBy"));assertNotNull(r.get("resolvedAt"));
  for(Map<String,Object> view:List.of(r,incidentRead(inc)))for(String f:List.of("escalatedAt","escalatedBy","escalatedToRole"))
   assertNull(view.get(f),f+" must stay empty when nobody escalated");
  Map<String,Object> row=admin.queryForMap("SELECT * FROM medicuria_nutrition.delivery_incidents WHERE id=?",inc);
  assertNull(row.get("escalated_at"));assertNotNull(row.get("resolved_at"));
  assertEquals(List.of("REPORT:->OPEN","RESOLVE:OPEN>RESOLVED"),incidentAudit(inc));
  assertEquals(2L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.outbox WHERE aggregate_id=?",Long.class,inc));
  ok(delivery.resolve(nurse,key,inc,request));
  assertEquals(2,incidentAudit(inc).size(),"an idempotent replay adds no event");
 }

 @Test void resolvingAnEscalatedIncidentKeepsTheOriginalEscalation(){
  baseline();
  Map<String,Object> b=dispatchedBatch();
  UUID manual=reported(mealOf(b,p1),"TRAY-0001","LOW"),automatic=reported(mealOf(b,p2),"TRAY-0002","HIGH");
  ok(delivery.escalate(nurse,k(),manual,new DeliveryService.EscalateRequest(1,"DIETITIAN")));
  String facts="SELECT escalated_at,escalated_by,escalated_to_role FROM medicuria_nutrition.delivery_incidents WHERE id=?";
  for(UUID inc:List.of(manual,automatic)){
   Map<String,Object> before=admin.queryForMap(facts,inc);
   assertFalse(before.containsValue(null),before.toString());
   ok(delivery.resolve(nurse,k(),inc,new DeliveryService.ResolveRequest(inc==manual?2:1,"handled")));
   assertEquals(before,admin.queryForMap(facts,inc));
   assertNotNull(incidentRead(inc).get("escalatedAt"));
  }
  assertEquals(List.of("REPORT:->OPEN","ESCALATE:OPEN>ESCALATED","RESOLVE:ESCALATED>RESOLVED"),incidentAudit(manual));
  assertEquals(List.of("AUTO_ESCALATE:->ESCALATED","RESOLVE:ESCALATED>RESOLVED"),incidentAudit(automatic));
 }

 @Test void databaseRefusesPartialOrMissingEscalationFacts(){
  baseline();
  Map<String,Object> b=dispatchedBatch();
  UUID open=reported(mealOf(b,p1),"TRAY-0001","LOW"),escalated=reported(mealOf(b,p2),"TRAY-0002","HIGH");
  String u="UPDATE medicuria_nutrition.delivery_incidents SET ";
  // as the restricted runtime role, inside its own cell and facility
  for(String sql:List.of(
    u+"escalated_at=now() WHERE id='"+open+"'",
    u+"escalated_at=now(),escalated_by=reporter_id,escalated_to_role='NURSE_IN_CHARGE' WHERE id='"+open+"'",
    u+"status='ESCALATED' WHERE id='"+open+"'",
    u+"status='ESCALATED',escalated_at=now() WHERE id='"+open+"'",
    u+"status='RESOLVED',resolved_at=now(),resolved_by=gen_random_uuid(),escalated_at=now() WHERE id='"+open+"'",
    u+"escalated_to_role=NULL WHERE id='"+escalated+"'",
    u+"escalated_at=NULL,escalated_by=NULL,escalated_to_role=NULL WHERE id='"+escalated+"'")){
   var e=assertThrows(DataAccessException.class,()->db.scoped(nurse,()->db.jdbc.update(sql)),sql);
   assertEquals("23514",((SQLException)e.getMostSpecificCause()).getSQLState(),sql);
  }
 }

 @Test void upgradeLeavesEarlierResolvedRowsUntouched()throws Exception{
  baseline();
  UUID inc=reported(mealOf(dispatchedBatch(),p1),"TRAY-0001","LOW");
  // Recreate the V001 rule and a row exactly as the earlier resolve command wrote it.
  admin.execute("ALTER TABLE medicuria_nutrition.delivery_incidents DROP CONSTRAINT escalated_has_time,DROP CONSTRAINT escalation_facts_complete,"+
   "ADD CONSTRAINT escalation_atomic CHECK((status = 'OPEN') OR escalated_at IS NOT NULL)");
  admin.update("UPDATE medicuria_nutrition.delivery_incidents SET status='RESOLVED',resolved_by=?,resolved_at=clock_timestamp(),resolution_note='earlier',"+
   "escalated_at=clock_timestamp(),version=2 WHERE id=?",nurseId,inc);
  String all="SELECT to_jsonb(i)::text FROM medicuria_nutrition.delivery_incidents i WHERE id=?";
  String before=admin.queryForObject(all,String.class,inc);
  try(Connection c=admin.getDataSource().getConnection();Statement s=c.createStatement()){
   s.execute(Files.readString(Path.of("db","migration","V004__m26_incident_escalation_facts.sql")));
  }
  assertEquals(before,admin.queryForObject(all,String.class,inc));
  assertEquals(Boolean.FALSE,admin.queryForObject("SELECT convalidated FROM pg_constraint WHERE conname='escalation_facts_complete'",Boolean.class));
  assertEquals(Boolean.TRUE,admin.queryForObject("SELECT convalidated FROM pg_constraint WHERE conname='escalated_has_time'",Boolean.class));
 }

 @Test void feedRejectsStaleAndUnknownPatients(){
  assertEquals("patient_unknown",code(()->orders.feedAllergies(integrator,k(),UUID.randomUUID(),new OrderService.Allergies(k(),1,List.of(),clock.instant()))));
  patient(p1,"SYNTHETIC-PATIENT-001","W1","B01");
  assertEquals("stale_source_version",code(()->orders.feedPatient(integrator,k(),p1,new OrderService.PatientContext(k(),1,"SYNTHETIC-PATIENT-001","W1","B01",true,clock.instant()))));
  assertEquals("permission_denied",code(()->orders.feedPatient(clinician,k(),p1,new OrderService.PatientContext(k(),2,"X","W1","B01",true,clock.instant()))));
  assertEquals("invalid_verified_at",code(()->orders.feedAllergies(integrator,k(),p1,new OrderService.Allergies(k(),5,List.of(),clock.instant().plus(Duration.ofDays(2))))));
  UUID ev=k();OrderService.Allergies a=new OrderService.Allergies(ev,3,List.of("EGG"),clock.instant());
  ok(orders.feedAllergies(integrator,k(),p1,a));
  Reply again=orders.feedAllergies(integrator,k(),p1,a); // same source event, new key: applied once
  assertEquals("already_applied",body(again).get("status"));
 }
 // ------------------------------------------------------------------ persisted expiry (sweep)
 static Actor sweeperOf(UUID cell,UUID facility){return actor(UUID.randomUUID(),cell,facility,Perm.ORDER_EXPIRE);}
 /** admitted patient with a fresh allergy snapshot and an APPROVED order that ends in `hours` hours. */
 UUID windowedOrder(String label,int hours){
  UUID p=UUID.randomUUID();
  patient(p,label,"W1","B"+(10+Math.abs(label.hashCode()%80)));allergies(p,1);
  OrderService.OrderRequest r=new OrderService.OrderRequest(p,UUID.randomUUID(),"REGULAR","NORMAL",List.of(),List.of(),
   List.of("BREAKFAST","LUNCH","DINNER"),"synthetic",clock.instant().minusSeconds(60),clock.instant().plus(Duration.ofHours(hours)));
  Map<String,Object> o=body(ok(orders.prescribe(clinician,k(),r)));
  return id(body(ok(orders.approve(approver,k(),id(o),new OrderService.TransitionRequest(ver(o),"checked")))));
 }
 long audits(UUID order,String action){
  return admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.audit_events WHERE aggregate_id=? AND action=?",Long.class,order,action);
 }

 @Test void expirySweepPersistsExpiredOnceWithAuditOutboxAndHoldsMeals(){
  baseline();
  UUID windowed=windowedOrder("SYNTHETIC-PATIENT-W",2);
  Actor sweeper=sweeperOf(cell,facility);
  // nothing is due yet: nothing changes
  assertEquals(0,((Number)body(ok(orders.expireDue(sweeper,k(),null))).get("expired")).intValue());
  assertEquals("APPROVED",status("dietary_orders",windowed));
  // a meal on the windowed order is planned and dispatch-approved, then the window ends
  Map<String,Object> batch=dispatchedBatch();
  UUID wp=admin.queryForObject("SELECT patient_ref FROM medicuria_nutrition.dietary_orders WHERE id=?",UUID.class,windowed);
  UUID meal=mealOf(batch,wp);
  clock.now=clock.now.plus(Duration.ofHours(3));
  // read-time gate already fails closed BEFORE any sweep ran, and the stored state is still APPROVED
  assertEquals("APPROVED",status("dietary_orders",windowed));
  List<String> before=db.scoped(approver,()->new Safety(db).check(approver,wp,windowed,null,DAY,MealType.LUNCH,false));
  assertTrue(before.contains("DIET_EXPIRED"),before.toString());
  UUID key=k();
  Reply first=ok(orders.expireDue(sweeper,key,new OrderService.SweepRequest(50)));
  assertEquals(1,((Number)body(first).get("expired")).intValue());
  assertEquals("EXPIRED",status("dietary_orders",windowed));
  assertEquals(1L,audits(windowed,"EXPIRE"));
  assertEquals("EFFECTIVE_WINDOW_ENDED",admin.queryForObject("SELECT status_reason FROM medicuria_nutrition.dietary_orders WHERE id=?",String.class,windowed));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.outbox WHERE aggregate_id=? AND event_type='m26.order.expire'",Long.class,windowed));
  assertEquals("HELD",status("meal_services",meal));
  assertEquals("ORDER_EXPIRED",admin.queryForObject("SELECT hold_reason FROM medicuria_nutrition.meal_services WHERE id=?",String.class,meal));
  // orders without an end date and other patients are untouched
  assertEquals(2L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.dietary_orders WHERE status='APPROVED'",Long.class));
  // idempotent: same key replays the stored reply; a new key expires nothing and writes nothing
  Reply replay=orders.expireDue(sweeper,key,new OrderService.SweepRequest(50));
  assertEquals(body(first).get("orderIds"),body(replay).get("orderIds"));
  assertEquals(0,((Number)body(ok(orders.expireDue(sweeper,k(),new OrderService.SweepRequest(50)))).get("expired")).intValue());
  assertEquals(1L,audits(windowed,"EXPIRE"));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.outbox WHERE aggregate_id=? AND event_type='m26.order.expire'",Long.class,windowed));
  assertEquals("idempotency_collision",code(()->orders.expireDue(sweeper,key,new OrderService.SweepRequest(7))));
  // read-time still blocks after persistence (EXPIRED status)
  List<String> after=db.scoped(approver,()->new Safety(db).check(approver,wp,windowed,null,DAY,MealType.LUNCH,false));
  assertTrue(after.contains("DIET_EXPIRED"),after.toString());
  // EXPIRED is terminal: it cannot be revoked/cancelled or re-approved
  Map<String,Object> cur=body(new Reply(200,orders.get(approver,windowed)));
  assertEquals("invalid_transition",code(()->orders.revoke(clinician,k(),windowed,new OrderService.TransitionRequest(ver(cur),"late"))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_nutrition.dietary_orders SET status='APPROVED' WHERE id=?",windowed));
 }

 @Test void expirySweepIsPermissionedScopedAndBounded(){
  baseline();
  UUID windowed=windowedOrder("SYNTHETIC-PATIENT-S",1);
  clock.now=clock.now.plus(Duration.ofHours(2));
  assertEquals("permission_denied",code(()->orders.expireDue(clinician,k(),null)));
  assertEquals("permission_denied",code(()->orders.expireDue(planner,k(),null)));
  assertEquals("idempotency_key_required",code(()->orders.expireDue(sweeperOf(cell,facility),null,null)));
  assertEquals("invalid_limit",code(()->orders.expireDue(sweeperOf(cell,facility),k(),new OrderService.SweepRequest(0))));
  assertEquals("invalid_limit",code(()->orders.expireDue(sweeperOf(cell,facility),k(),new OrderService.SweepRequest(501))));
  // another facility / cell cannot expire this facility's orders (forced RLS)
  assertEquals(0,((Number)body(ok(orders.expireDue(sweeperOf(cell,UUID.randomUUID()),k(),null))).get("expired")).intValue());
  assertEquals(0,((Number)body(ok(orders.expireDue(sweeperOf(UUID.randomUUID(),facility),k(),null))).get("expired")).intValue());
  assertEquals("APPROVED",status("dietary_orders",windowed));
  // the batch limit bounds one call and `remaining` reports the rest
  UUID w2=windowedOrder("SYNTHETIC-PATIENT-S2",1);   // created after the clock moved: still in future, so not due
  assertEquals("APPROVED",status("dietary_orders",w2));
  Map<String,Object> one=body(ok(orders.expireDue(sweeperOf(cell,facility),k(),new OrderService.SweepRequest(1))));
  assertEquals(1,((Number)one.get("expired")).intValue());
  assertEquals(0L,((Number)one.get("remaining")).longValue());
  assertEquals("EXPIRED",status("dietary_orders",windowed));
 }

 @Test void concurrentSweepsExpireEachOrderExactlyOnce() throws Exception{
  baseline();
  List<UUID> due=new ArrayList<>();
  for(int i=0;i<6;i++)due.add(windowedOrder("SYNTHETIC-PATIENT-C"+i,1));
  clock.now=clock.now.plus(Duration.ofHours(2));
  int n=8;ExecutorService pool=Executors.newFixedThreadPool(n);CyclicBarrier gate=new CyclicBarrier(n);
  List<Future<Integer>> fs=new ArrayList<>();
  for(int i=0;i<n;i++)fs.add(pool.submit(()->{gate.await();
   return ((Number)body(ok(orders.expireDue(sweeperOf(cell,facility),k(),new OrderService.SweepRequest(3)))).get("expired")).intValue();}));
  int total=0;for(Future<Integer> f:fs)total+=f.get(60,TimeUnit.SECONDS);
  pool.shutdown();
  // each call is bounded to 3, so a final sweep finishes whatever the contention left
  total+=((Number)body(ok(orders.expireDue(sweeperOf(cell,facility),k(),null))).get("expired")).intValue();
  assertEquals(6,total);
  for(UUID o:due){assertEquals("EXPIRED",status("dietary_orders",o));assertEquals(1L,audits(o,"EXPIRE"));}
 }

 @Test void sweepRacingRevokeProducesExactlyOneTerminalTransition() throws Exception{
  baseline();
  UUID windowed=windowedOrder("SYNTHETIC-PATIENT-R",1);
  long v=((Number)admin.queryForObject("SELECT version FROM medicuria_nutrition.dietary_orders WHERE id=?",Long.class,windowed)).longValue();
  clock.now=clock.now.plus(Duration.ofHours(2));
  ExecutorService pool=Executors.newFixedThreadPool(2);CyclicBarrier gate=new CyclicBarrier(2);
  Future<String> rev=pool.submit(()->{gate.await();try{return "REV"+orders.revoke(clinician,k(),windowed,new OrderService.TransitionRequest(v,"race")).status();}catch(Violation x){return x.code();}});
  Future<String> sw=pool.submit(()->{gate.await();return "SWP"+orders.expireDue(sweeperOf(cell,facility),k(),null).status();});
  String r1=rev.get(30,TimeUnit.SECONDS),r2=sw.get(30,TimeUnit.SECONDS);pool.shutdown();
  assertEquals("SWP200",r2);
  String finalStatus=status("dietary_orders",windowed);
  assertTrue(finalStatus.equals("REVOKED")||finalStatus.equals("EXPIRED"),finalStatus);
  assertEquals(1L,audits(windowed,"REVOKE")+audits(windowed,"EXPIRE"),r1+" "+finalStatus);
  if(finalStatus.equals("EXPIRED"))assertTrue(r1.equals("stale_version")||r1.equals("invalid_transition"),r1);
 }

 // ------------------------------------------------------------------ print data models (HT-REH-001 / HT-REH-002)
 @SuppressWarnings("unchecked")
 static Map<String,Map<String,Object>> bindings()throws Exception{
  Path f=Path.of("..","..","apps","web","app","ui","printables","data-bindings-m26.json");
  Map<String,Object> doc=(Map<String,Object>)JsonMapper.builder().build().readValue(Files.readString(f),Object.class);
  Map<String,Map<String,Object>> out=new HashMap<>();
  for(Object b:(List<Object>)doc.get("bindings")){Map<String,Object> m=(Map<String,Object>)b;out.put((String)m.get("templateId"),(Map<String,Object>)m.get("fields"));}
  return out;
 }
 @SuppressWarnings("unchecked")
 static Set<String> labels(Map<String,Object> model){
  Set<String> out=new TreeSet<>();
  for(Object s:(List<Object>)model.get("sections"))for(Object f:(List<Object>)((Map<String,Object>)s).get("fields"))out.add((String)((Map<String,Object>)f).get("label"));
  return out;
 }
 void assertSampleOnly(Map<String,Object> model,String template){
  assertEquals(template,model.get("templateId"));
  assertEquals("BLANK_SPECIMEN_UNAPPROVED",model.get("templateStatus"));
  assertEquals("SAMPLE_ONLY",model.get("watermark"));
  assertEquals(Boolean.FALSE,model.get("issuable"));
  List<?> b=(List<?>)model.get("blockers");
  assertTrue(b.contains("templateApprovalNotRecorded")&&b.contains("clinicalApproval")&&b.contains("legalReviewNotRecorded")&&b.contains("productionIssuanceServiceNotImplemented"),b.toString());
 }

 @Test void refusedM32DecisionStopsPatientReadAndBothPrintModels()throws Exception{
  baseline();
  Map<String,Object> b=dispatchedBatch();UUID meal=mealOf(b,p1);Map<String,Object> t=loadTray(meal,"TRAY-0001");
  UUID order=admin.queryForObject("SELECT id FROM medicuria_nutrition.dietary_orders WHERE patient_ref=? AND status='APPROVED'",UUID.class,p1);
  for(String denial:List.of("consent_denied","consent_unavailable","consent_not_configured")){
   var refused=new ConsentEnforcement(e->{throw new org.medicuria.privacyclient.PrivacyGate.Denied(denial);});
   assertEquals(denial,code(()->new WorklistService(db,new Safety(db),refused).detail(planner,p1)));
   assertEquals(denial,code(()->new PrintService(db,new Safety(db),refused).dietOrder(approver,order)));
   assertEquals(denial,code(()->new PrintService(db,new Safety(db),refused).trayVerification(porter,id(t))));
  }
  List<String> asked=new ArrayList<>();
  new WorklistService(db,new Safety(db),new ConsentEnforcement(e->asked.add(e.path()+"|"+e.subject()+"|"+e.facility()))).detail(planner,p1);
  assertEquals(List.of("nutrition.patient.read|"+p1+"|"+facility),asked);
 }

 @Test void dietOrderPrintModelIsBoundToTheCatalogAndNeverIssuable()throws Exception{
  baseline();
  UUID order=admin.queryForObject("SELECT id FROM medicuria_nutrition.dietary_orders WHERE patient_ref=? AND status='APPROVED'",UUID.class,p1);
  PrintService print=new PrintService(db,new Safety(db),new ConsentEnforcement(e->{}));
  Map<String,Object> model=print.dietOrder(approver,order);
  assertSampleOnly(model,"HT-REH-001");
  assertEquals(bindings().get("HT-REH-001").keySet(),labels(model));
  assertTrue(model.toString().contains("PEANUT"));
  assertFalse(model.toString().contains("ORDER_NOT_CURRENT_APPROVED"));
  // a field M26 does not hold is explicit, not invented
  assertTrue(model.toString().contains("NOT_HELD_BY_M26"));
  // a non-current order is flagged and still not issuable
  ok(orders.revoke(clinician,k(),order,new OrderService.TransitionRequest(2,"synthetic")));
  Map<String,Object> revoked=print.dietOrder(approver,order);
  assertSampleOnly(revoked,"HT-REH-001");
  assertTrue(((List<?>)revoked.get("blockers")).contains("ORDER_NOT_CURRENT_APPROVED:REVOKED"));
  // permission and scope
  assertEquals("permission_denied",code(()->print.dietOrder(porter,order)));
  assertEquals("not_found",code(()->print.dietOrder(actor(UUID.randomUUID(),cell,UUID.randomUUID(),Perm.ORDER_READ),order)));
  assertEquals("not_found",code(()->print.dietOrder(approver,UUID.randomUUID())));
 }

 @Test void trayPrintModelIsBoundShowsSafetyBlocksAndRespectsScope()throws Exception{
  baseline();
  Map<String,Object> b=dispatchedBatch();UUID meal=mealOf(b,p1);
  Map<String,Object> t=loadTray(meal,"TRAY-0001");
  PrintService print=new PrintService(db,new Safety(db),new ConsentEnforcement(e->{}));
  Map<String,Object> model=print.trayVerification(porter,id(t));
  assertSampleOnly(model,"HT-REH-002");
  assertEquals(bindings().get("HT-REH-002").keySet(),labels(model));
  assertTrue(model.toString().contains("SYNTHETIC-PATIENT-001")&&model.toString().contains("TRAY-0001"));
  assertFalse(((List<?>)model.get("blockers")).stream().anyMatch(x->x.toString().startsWith("SAFETY:")));
  // a safety block is carried into the model
  allergies(p1,2,"PEANUT","SHELLFISH");
  Map<String,Object> blocked=print.trayVerification(porter,id(t));
  assertSampleOnly(blocked,"HT-REH-002");
  assertTrue(((List<?>)blocked.get("blockers")).stream().anyMatch(x->x.toString().startsWith("SAFETY:")),blocked.get("blockers").toString());
  assertEquals("permission_denied",code(()->print.trayVerification(clinician,id(t))));
  assertEquals("not_found",code(()->print.trayVerification(actor(UUID.randomUUID(),cell,UUID.randomUUID(),Perm.DELIVERY_READ),id(t))));
 }

 @Test void theAuthorApprovesAloneWhereTheHospitalNeedsOnePersonAndTheAllergyCheckStays(){
  patient(p1,"SYNTHETIC-PATIENT-001","W1","B01");
  Actor both=actor(clinicianId,cell,facility,Perm.ORDER_PRESCRIBE,Perm.ORDER_APPROVE,Perm.ORDER_READ);
  Map<String,Object> o=body(ok(orders.prescribe(both,k(),req(p1,"REGULAR","NORMAL",List.of("PEANUT"),List.of("LUNCH")))));
  assertEquals("allergy_reconciliation_required",code(()->orders.approve(both,k(),id(o),new OrderService.TransitionRequest(1,"alone"))));
  allergies(p1,1,"PEANUT");
  assertEquals("APPROVED",body(ok(orders.approve(both,k(),id(o),new OrderService.TransitionRequest(1,"alone")))).get("status"));
  assertEquals(Boolean.TRUE,admin.queryForObject("SELECT own_approval_allowed AND approver_id=prescriber_id FROM medicuria_nutrition.dietary_orders WHERE id=?",Boolean.class,id(o)));
 }

 @SuppressWarnings("unchecked") static Map<String,Object> setting(Map<String,Object> view){return ((List<Map<String,Object>>)view.get("settings")).getFirst();}
 @Test void hospitalSettingIsVersionedPermissionedAndScoped(){
  FacilitySettings fs=new FacilitySettings(db);Actor manager=actor(k(),cell,facility,Perm.SETTINGS_MANAGE,Perm.WORKLIST_READ),viewer=actor(k(),cell,facility,Perm.WORKLIST_READ),elsewhere=actor(k(),cell,UUID.randomUUID(),Perm.WORKLIST_READ);
  assertEquals(4L,((Number)setting(fs.view(viewer)).get("value")).longValue());assertEquals(Boolean.FALSE,fs.view(viewer).get("canEdit"));
  assertEquals(Boolean.TRUE,fs.view(actor(k(),cell,facility,Perm.SETTINGS_MANAGE)).get("canEdit"),"whoever changes the settings reads them");
  assertEquals("permission_denied",code(()->fs.view(actor(k(),cell,facility,Perm.ORDER_READ))));
  var c=new FacilitySettings.Change(6,0L,"Local working rule");
  assertEquals("permission_denied",code(()->fs.change(viewer,k(),"meal_cutoff_hours",c)));
  assertEquals("invalid_setting_value",code(()->fs.change(manager,k(),"meal_cutoff_hours",new FacilitySettings.Change(25,0L,"Local working rule"))));
  assertEquals("not_found",code(()->fs.change(manager,k(),"nothing",c)));
  UUID cmd=k();ok(fs.change(manager,cmd,"meal_cutoff_hours",c));ok(fs.change(manager,cmd,"meal_cutoff_hours",c));
  assertEquals(6L,((Number)setting(fs.view(viewer)).get("value")).longValue());
  assertEquals("stale_version",code(()->fs.change(manager,k(),"meal_cutoff_hours",c)));
  assertEquals(4L,((Number)setting(fs.view(elsewhere)).get("value")).longValue(),"another hospital keeps its own value");
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_nutrition.facility_setting_history",Long.class));
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("DELETE FROM medicuria_nutrition.facility_setting_history"));
 }

 /** Closing the kitchen's list and changing the hospital's rules are two rights, and neither opens the other. */
 @Test void theKitchenReleasesItsPlanWithoutTheRightToChangeSettings(){
  baseline();
  FacilitySettings fs=new FacilitySettings(db);Actor manager=actor(k(),cell,facility,Perm.SETTINGS_MANAGE,Perm.WORKLIST_READ);
  assertEquals("permission_denied",code(()->fs.change(planner,k(),"meal_cutoff_hours",new FacilitySettings.Change(6,0L,"Local working rule"))));
  assertEquals("permission_denied",code(()->fs.decide(planner,k(),"allergy_max_age_hours",new FacilitySettings.Decision(k(),"APPROVE",null))));
  assertEquals(Boolean.FALSE,fs.view(planner).get("canEdit"));assertEquals(Boolean.TRUE,fs.view(manager).get("canEdit"));
  Map<String,Object> b=newBatch();
  assertEquals("permission_denied",code(()->production.release(manager,k(),id(b),new ProductionService.Transition(ver(b)))));
  // The person who made the plan may release it: a kitchen with one person can work.
  assertEquals("RELEASED",body(ok(production.release(planner,k(),id(b),new ProductionService.Transition(ver(b))))).get("status"));
 }

 @SuppressWarnings("unchecked") static Map<String,Object> settingNamed(Map<String,Object> view,String key){
  return ((List<Map<String,Object>>)view.get("settings")).stream().filter(x->key.equals(x.get("key"))).findFirst().orElseThrow();
 }
 /** allergy_max_age_hours and meal_window_minutes: no shipped value; the safety check is refused until a second, independent person approves. */
 @Test void dietSafetyLimitsAreTwoPersonSettingsWithNoClinicalDefault(){
  Db unseeded=new Db(new JdbcTemplate(runtimeDs),JsonMapper.builder().build(),new DataSourceTransactionManager(runtimeDs),clock,"medicuria_nutrition_runtime",
   (Long)null,(Long)null,FacilityZones.from(Map.of(),"MEDICURIA_NUTRITION_","UTC",clock));
  Safety safety=new Safety(unseeded);FacilitySettings fs=new FacilitySettings(unseeded);
  Actor proposer=actor(UUID.randomUUID(),cell,facility,Perm.SETTINGS_MANAGE,Perm.WORKLIST_READ),second=actor(UUID.randomUUID(),cell,facility,Perm.SETTINGS_MANAGE,Perm.WORKLIST_READ);
  UUID patient=UUID.randomUUID();LocalDate day=LocalDate.parse("2026-01-05");
  var refused=assertThrows(Violation.class,()->unseeded.scoped(proposer,()->safety.check(proposer,patient,null,null,day,MealType.LUNCH,false)));
  assertEquals("setting_not_approved",refused.code());assertEquals(List.of("allergy_max_age_hours"),refused.details());
  for(String key:List.of("allergy_max_age_hours","meal_window_minutes")){
   var v=settingNamed(fs.view(proposer),key);
   assertNull(v.get("value"));assertNull(v.get("default"));assertEquals("not_set",v.get("source"));assertEquals(Boolean.TRUE,v.get("twoPerson"));
   assertEquals("deployment_seed",settingNamed(new FacilitySettings(db).view(proposer),key).get("source"),"the seeded fixture (24 h, 120 min) keeps working");
  }
  assertEquals("invalid_setting_value",code(()->fs.change(proposer,k(),"allergy_max_age_hours",new FacilitySettings.Change(73,0L,"Dietetics committee"))));
  assertEquals(202,fs.change(proposer,k(),"allergy_max_age_hours",new FacilitySettings.Change(48,0L,"Dietetics committee")).status());
  @SuppressWarnings("unchecked") UUID pid=(UUID)((Map<String,Object>)settingNamed(fs.view(second),"allergy_max_age_hours").get("proposal")).get("proposalId");
  assertEquals("approver_must_be_independent",code(()->fs.decide(proposer,k(),"allergy_max_age_hours",new FacilitySettings.Decision(pid,"APPROVE",null))));
  ok(fs.decide(second,k(),"allergy_max_age_hours",new FacilitySettings.Decision(pid,"APPROVE",null)));
  var still=assertThrows(Violation.class,()->unseeded.scoped(proposer,()->safety.check(proposer,patient,null,null,day,MealType.LUNCH,false)));
  assertEquals(List.of("meal_window_minutes"),still.details(),"each limit is approved on its own");
  ok(fs.change(proposer,k(),"meal_window_minutes",new FacilitySettings.Change(90,0L,"Dietetics committee")));
  @SuppressWarnings("unchecked") UUID pid2=(UUID)((Map<String,Object>)settingNamed(fs.view(second),"meal_window_minutes").get("proposal")).get("proposalId");
  ok(fs.decide(second,k(),"meal_window_minutes",new FacilitySettings.Decision(pid2,"APPROVE",null)));
  List<String> blocks=unseeded.scoped(proposer,()->safety.check(proposer,patient,null,null,day,MealType.LUNCH,false));
  assertFalse(blocks.isEmpty(),"with both limits approved the ordinary safety rules run (no order: blocked)");
  assertEquals(48L,(long)db.scoped(proposer,()->FacilitySettings.governed(db,"allergy_max_age_hours")),"the approved value outranks the deployment seed");
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("UPDATE medicuria_nutrition.facility_setting_proposals SET decided_by=proposed_by WHERE proposal_id=?",pid));
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("DELETE FROM medicuria_nutrition.facility_setting_proposals"));
  assertEquals("not_set",settingNamed(fs.view(actor(UUID.randomUUID(),cell,UUID.randomUUID(),Perm.WORKLIST_READ)),"meal_window_minutes").get("source"),"another hospital is not affected");
 }
 /** The change history says who changed a setting, from which value to which and why, and never shows the changes of another hospital. */
 @Test @SuppressWarnings("unchecked") void settingHistoryTellsWhoChangedWhatInThisHospitalOnly(){
  SettingHistory history=new SettingHistory(db);
  Actor manager=actor(k(),cell,facility,Perm.SETTINGS_MANAGE),elsewhere=actor(k(),cell,k(),Perm.WORKLIST_READ);
  ok(new FacilitySettings(db).change(manager,k(),"meal_cutoff_hours",new FacilitySettings.Change(6L,0L,"First value of the test")));
  ok(new FacilitySettings(db).change(manager,k(),"meal_cutoff_hours",new FacilitySettings.Change(8L,1L,"Second value of the test")));
  var items=(List<Map<String,Object>>)history.list(manager,null,null,null,0,50).get("items");
  assertEquals(2,items.size());
  var last=items.getFirst();
  assertEquals("meal_cutoff_hours",last.get("key"));assertEquals("CHANGED",last.get("step"));assertEquals(2L,((Number)last.get("version")).longValue());
  assertEquals(6L,((Number)last.get("previousValue")).longValue());assertEquals(8L,((Number)last.get("value")).longValue());
  assertEquals(manager.id().toString(),String.valueOf(last.get("actorId")));assertEquals("Second value of the test",last.get("reason"));assertNotNull(last.get("occurredAt"));
  assertNull(items.get(1).get("previousValue"),"before the first change the standard value was in force");
  var page=history.list(manager,Instant.parse("2000-01-01T00:00:00Z"),null,manager.id(),0,1);
  assertEquals(1,((List<?>)page.get("items")).size());assertEquals(1,page.get("nextOffset"));
  assertEquals(List.of(),history.list(manager,null,null,UUID.randomUUID(),0,50).get("items"),"another person changed nothing");
  assertEquals(List.of(),history.list(elsewhere,null,null,null,0,50).get("items"),"another hospital sees nothing");
 }

 /** A value that a second person approves appears twice in the history: asked for by one person, approved by the other. */
 @Test @SuppressWarnings("unchecked") void settingHistoryShowsTheQuestionAndTheApproval(){
  FacilitySettings fs=new FacilitySettings(db);Actor asks=actor(k(),cell,facility,Perm.SETTINGS_MANAGE),decides=actor(k(),cell,facility,Perm.SETTINGS_MANAGE);
  assertEquals(202,fs.change(asks,k(),"allergy_max_age_hours",new FacilitySettings.Change(48L,0L,"Asked for in the test")).status());
  UUID proposal=(UUID)((Map<String,Object>)settingNamed(fs.view(decides),"allergy_max_age_hours").get("proposal")).get("proposalId");
  ok(fs.decide(decides,k(),"allergy_max_age_hours",new FacilitySettings.Decision(proposal,"APPROVE",null)));
  var items=(List<Map<String,Object>>)new SettingHistory(db).list(asks,null,null,null,0,50).get("items");
  assertEquals(List.of("APPROVED","PROPOSED"),items.stream().map(x->x.get("step")).toList());
  assertEquals(List.of(decides.id().toString(),asks.id().toString()),items.stream().map(x->String.valueOf(x.get("actorId"))).toList());
  for(var x:items){assertEquals("allergy_max_age_hours",x.get("key"));assertEquals(48L,((Number)x.get("value")).longValue());assertNull(x.get("previousValue"));}
 }
}
