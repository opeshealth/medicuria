package org.medicuria.insurance;

import java.nio.file.*;
import java.sql.*;
import java.time.Clock;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.insurance.InsuranceApplication.*;
import static org.medicuria.insurance.InsuranceStore.*;

/** V537 drawn registers on a REAL PostgreSQL as the restricted runtime role with FORCE RLS. Synthetic test data only. */
class InsuranceRegisterPgTest{
 private static final UUID CELL=UUID.fromString("20000000-0000-4000-8000-000000000011");
 private static final UUID FAC=UUID.fromString("20000000-0000-4000-8000-000000000012");
 private static final UUID OTHER_FAC=UUID.fromString("20000000-0000-4000-8000-000000000013");
 private static final UUID CLERK=UUID.fromString("20000000-0000-4000-8000-0000000000c1");
 private static final UUID PEER=UUID.fromString("20000000-0000-4000-8000-0000000000c2");
 private JdbcTemplate admin;private InsuranceRegisterStore reg;private InsuranceStore store;private JdbcTemplate runtime;
 private static Actor who(UUID id,UUID fac){return new Actor(id,CELL,fac,PERMISSIONS);}
 private static Actor who(UUID id){return who(id,FAC);}
 @SuppressWarnings("unchecked") private static Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 private static UUID id(Reply r){return UUID.fromString((String)body(r).get("id"));}
 /** Billing as the desk sees it: it keeps one posting for each command, as the real one does, and refuses the same command with other content. */
 private final Map<UUID,String> posted=new java.util.concurrent.ConcurrentHashMap<>();private volatile String billingSays;
 private final BillingLedgerPort billing=new BillingLedgerPort(){
  @Override public EncounterCharges chargesForEncounter(UUID c,UUID f,UUID e){throw new Problem("billing_ledger_unavailable");}
  @Override public String postPayerSettlement(UUID c,UUID f,UUID claim,long a,String cur,String p,UUID cmd){throw new Problem("billing_ledger_unavailable");}
  @Override public String settleVisit(UUID c,UUID f,UUID claim,UUID patient,String visit,String payer,long amount,String cur,String ref,UUID cmd){
   if(billingSays!=null)throw new Problem(billingSays);
   String what=claim+"|"+amount+"|"+cur+"|"+ref,before=posted.putIfAbsent(cmd,what);
   if(before!=null&&!before.equals(what))throw new Problem("billing_ledger_rejected:idempotency_collision");
   return "LEDGER-"+cmd;
  }
 };
 private static final UUID SICK=UUID.fromString("20000000-0000-4000-8000-0000000000a1");
 /** An insurer in use under this name. */
 private UUID insurer(String name){
  UUID p=id(store.createPayer(who(CLERK),UUID.randomUUID(),name,InsuranceStore.PayerTerms.NONE));
  store.addRule(who(CLERK),UUID.randomUUID(),p,"CODE","LOCAL","CONSULT",null,null);store.setPayerStatus(who(PEER),UUID.randomUUID(),p,1,"ACTIVE");return p;
 }
 private UUID sent(UUID claim){return id(reg.create(who(CLERK),UUID.randomUUID(),new InsuranceRegisterStore.CreateRequest("submissions",Map.of("f0",claim.toString().substring(0,8).toUpperCase(),"f1","1","f2","2026-12-24"),null,null,null)));}
 private static InsuranceRegisterStore.StepRequest paid(long version,String step,String note,Long amount,String ref){return new InsuranceRegisterStore.StepRequest(version,step,note,null,amount,amount==null?null:"XTS",ref);}
 private long settlements(){return admin.queryForObject("SELECT count(*) FROM medicuria_insurance.register_settlements",Long.class);}
 @Test void thePaymentRecordedAtTheDeskIsPostedToBillingOnce(){
  insurer("PA");UUID c=id(bill(UUID.randomUUID(),CLERK,SICK,"PA","0A1B2C3D",null)),s=sent(c),press=UUID.randomUUID();
  // The words alone are not money: an amount that billing would not hear of is refused.
  assertEquals("invalid_amount",refusal(()->reg.step(who(CLERK),UUID.randomUUID(),s,new InsuranceRegisterStore.StepRequest(1,"a1","2000 · Part only"))));
  var part=paid(1,"a1","2000 · Part only",2000L,"BANK-7");
  reg.step(who(CLERK),press,s,part);reg.step(who(CLERK),press,s,part);
  assertEquals(1,posted.size());assertEquals(1,settlements());assertEquals(2000L,((Number)only("submissions").get("settled_minor")).longValue());
  // Sent again and paid in full: billing gets only what was left, never the whole claim a second time.
  reg.step(who(CLERK),UUID.randomUUID(),s,new InsuranceRegisterStore.StepRequest(2,"a2","Sent again"));
  assertEquals("paid_more_than_claimed",refusal(()->reg.step(who(CLERK),UUID.randomUUID(),s,paid(3,"a0","Paid",3001L,null))));
  reg.step(who(CLERK),UUID.randomUUID(),s,paid(3,"a0","Paid",null,"BANK-8"));
  assertTrue(posted.containsValue(c+"|3000|XTS|BANK-8"));assertEquals(2,settlements());
  assertEquals(5000L,admin.queryForObject("SELECT sum(amount_minor)::bigint FROM medicuria_insurance.register_settlements",Long.class));
  assertThrows(Exception.class,()->admin.update("UPDATE medicuria_insurance.register_settlements SET amount_minor=1"));
  assertThrows(Exception.class,()->admin.update("INSERT INTO medicuria_insurance.register_settlements(id,cell_id,facility_id,case_id,case_version,claim_case,amount_minor,currency,payment_ref,ledger_posting_ref,settled_by) "+
   "VALUES(?,?,?,?,9,?,1,'XTS','x','y',?)",UUID.randomUUID(),CELL,FAC,s,c,CLERK),"the database refuses more than the claim");
 }
 @Test void aPaymentBillingDoesNotTakeIsNotKeptAtTheDeskEither(){
  insurer("PA");UUID c=id(bill(UUID.randomUUID(),CLERK,SICK,"PA","0A1B2C3D",null)),s=sent(c);
  for(var e:Map.of("billing_ledger_unavailable","billing_ledger_unavailable","billing_ledger_rejected:settlement_amount_mismatch","insurer_share_not_on_bill",
    "billing_ledger_rejected:claim_visit_not_found","claim_visit_not_found","billing_ledger_rejected:idempotency_collision","payment_already_in_billing").entrySet()){
   billingSays=e.getKey();assertEquals(e.getValue(),refusal(()->reg.step(who(CLERK),UUID.randomUUID(),s,paid(1,"a0","Paid",null,null))));}
  assertEquals("SENT",only("submissions").get("status"));assertEquals(0,settlements());
  billingSays=null;
  assertEquals("permission_denied",refusal(()->reg.step(holding(CLERK,"m20:read","m20:adjudicate"),UUID.randomUUID(),s,paid(1,"a0","Paid",null,null))),"money needs the right to settle");
  // A claim that names no insurer in use cannot be paid into nowhere; a refusal without money still closes it.
  UUID t=sent(id(bill(UUID.randomUUID(),CLERK,SICK,"Unknown","0A1B2C3D",null)));
  assertEquals("claim_not_joined",refusal(()->reg.step(who(CLERK),UUID.randomUUID(),t,paid(1,"a0","Paid",null,null))));
  reg.step(who(CLERK),UUID.randomUUID(),t,new InsuranceRegisterStore.StepRequest(1,"a1","Not covered"));
  assertEquals(0,settlements());
 }
 @Test void theChoiceForAClaimAboveItsAgreementIsOneOfThree(){
  assertEquals("WARN",store.scoped(who(CLERK),()->store.overRule(who(CLERK))),"as shipped");
  assertEquals("invalid_request",refusal(()->reg.proposeSetting(holding(CLERK,"m20:configure"),UUID.randomUUID(),new InsuranceRegisterStore.SettingProposal(null,"Hospital choice","claim_over_agreement",null,"EITHER"))));
  Reply p=reg.proposeSetting(holding(CLERK,"m20:configure"),UUID.randomUUID(),new InsuranceRegisterStore.SettingProposal(null,"Hospital choice","claim_over_agreement",null,"REFUSE"));
  reg.decideSetting(holding(PEER,"m20:configure"),UUID.randomUUID(),UUID.fromString((String)body(p).get("proposalId")),new InsuranceRegisterStore.SettingDecision(true,null));
  assertEquals("REFUSE",store.scoped(who(CLERK),()->store.overRule(who(CLERK))));
 }
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M20_PG_TEST")));
  String url=System.getenv("MEDICURIA_M20_TEST_JDBC_URL");
  var adminDb=new DriverManagerDataSource(url,System.getenv("MEDICURIA_M20_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M20_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_insurance_runtime') THEN CREATE ROLE medicuria_insurance_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm20-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_insurance CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt((Path p)->Integer.parseInt(p.getFileName().toString().replaceAll("^V(\\d+)__.*$","$1")))).toList())s.execute(Files.readString(f));
  }
  var rt=new DriverManagerDataSource(url,"medicuria_insurance_runtime","m20-ci-only");
  store=new InsuranceStore(new JdbcTemplate(rt),JsonMapper.builder().build(),new DataSourceTransactionManager(rt),Clock.systemUTC(),"medicuria_insurance_runtime",
   billing,new PayerGateway.Unconfigured());
  runtime=new JdbcTemplate(rt);
  reg=new InsuranceRegisterStore(store,new JdbcTemplate(rt),JsonMapper.builder().build(),false);
 }
 /** Needs no database: a screen can only place a moment that names its zone. */
 static class Moments{
 @Test void anAnswerIsDueFromTheHospitalsDay(){
  var reg=new InsuranceRegisterStore(null,null,null,false);
  reg.zones(FacilityZones.fixed("Africa/Douala"));
  assertEquals(java.time.LocalDate.parse("2026-12-15"),reg.today(who(CLERK),java.time.Instant.parse("2026-12-14T23:30:00Z")));
 }
  @Test void aRegisterTimeNamesItsZone(){
   assertEquals("2026-12-23T09:15:00Z",InsuranceRegisterStore.moment(Timestamp.from(java.time.Instant.parse("2026-12-23T09:15:00Z"))));
   assertNull(InsuranceRegisterStore.moment(null));
  }
 }
 /** A reminder the inbox refuses for good is told to the management once; a missing right uses up no attempt. */
 @Test void aRefusedReminderIsToldOnceAndAMissingRightIsNot(){
  UUID c=id(preauth(UUID.randomUUID())),r=UUID.randomUUID();
  admin.update("INSERT INTO medicuria_insurance.register_reminders(id,cell_id,facility_id,case_id,case_version,setting_key,limit_value) SELECT ?,cell_id,facility_id,id,1,'payer_chase_days',1 FROM medicuria_insurance.register_cases WHERE id=?",r,c);
  Map<String,Object> scope=admin.queryForMap("SELECT cell_id,facility_id FROM medicuria_insurance.register_cases WHERE id=?",c);
  int[] answer={403};List<Map<String,Object>> told=new ArrayList<>();
  RegisterReminderRelay.Inbox inbox=(facility,body,key)->{
   if(String.valueOf(body).contains(RegisterFaults.TITLE)){told.add(body);return new RegisterReminderRelay.Answer(201,null);}
   return new RegisterReminderRelay.Answer(answer[0],null);
  };
  var relay=new RegisterReminderRelay(store,reg,runtime,inbox,new RegisterReminderRelay.Settings(UUID.randomUUID(),
   List.of(new RegisterReminderRelay.Scope((UUID)scope.get("cell_id"),(UUID)scope.get("facility_id"))),2,java.time.Duration.ZERO,java.time.Duration.ofSeconds(60),25),Clock.systemUTC());
  for(int i=0;i<4;i++)relay.runOnce();
  assertEquals("PENDING",admin.queryForObject("SELECT state FROM medicuria_insurance.register_reminders WHERE id=?",String.class,r));
  assertTrue(told.isEmpty());
  answer[0]=400;for(int i=0;i<4;i++)relay.runOnce();
  assertEquals("DEAD_LETTERED",admin.queryForObject("SELECT state FROM medicuria_insurance.register_reminders WHERE id=?",String.class,r));
  assertEquals(1,told.size());
 }
 private Reply preauth(UUID key){
  return reg.create(who(CLERK),key,new InsuranceRegisterStore.CreateRequest("preauth",
   Map.of("f0","REC-1","f1","Synthetic payer","f2","Scan","f3","Pain","f4","150","f5","2026-12-30"),null,15000L,"XTS"));
 }
 @Test void preauthRequestIsRecordedOnceSentHeldAndListedAsAuthorization(){
  UUID key=UUID.randomUUID();
  Reply first=preauth(key),again=preauth(key);
  assertEquals(201,first.status());assertEquals(id(first),id(again));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.register_cases",Integer.class));
  reg.step(who(CLERK),UUID.randomUUID(),id(first),new InsuranceRegisterStore.StepRequest(1,"a0",null));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.outbox WHERE event_type='m20.register.outward_held' AND payload->>'transmit'='false'",Integer.class));
  var auths=reg.preauthorisations(who(PEER),25);
  assertEquals("SUBMITTED",auths.getFirst().get("status"));assertEquals(15000L,((Number)auths.getFirst().get("estimate_minor")).longValue());
  assertTrue(reg.preauthorisations(who(PEER,OTHER_FAC),25).isEmpty(),"another facility sees nothing");
  assertEquals("reason_required",assertThrows(Problem.class,()->reg.step(who(PEER),UUID.randomUUID(),id(first),new InsuranceRegisterStore.StepRequest(2,"a1",null))).code);
  reg.step(who(PEER),UUID.randomUUID(),id(first),new InsuranceRegisterStore.StepRequest(2,"a1","Payer letter 12"));
  assertEquals("invalid_transition",assertThrows(Problem.class,()->reg.step(who(PEER),UUID.randomUUID(),id(first),new InsuranceRegisterStore.StepRequest(3,"a2","x y z"))).code);
 }
 private Map<String,Object> only(String screen){var l=reg.list(who(PEER),screen,25);assertEquals(1,l.size());return l.getFirst();}
 @Test void theAnswerOnTrackingCarriesTheLimitAndMovesTheRequest(){
  Reply p=preauth(UUID.randomUUID());reg.step(who(CLERK),UUID.randomUUID(),id(p),new InsuranceRegisterStore.StepRequest(1,"a0",null));
  UUID t=UUID.fromString((String)only("tracking").get("id")),key=UUID.randomUUID();
  var yes=new InsuranceRegisterStore.StepRequest(1,"a1","Payer letter 12","APPROVED",9000L,"XTS");
  reg.step(who(PEER),key,t,yes);reg.step(who(PEER),key,t,yes);
  assertEquals("DONE",only("tracking").get("status"));assertEquals("OK",only("preauth").get("status"));
  assertEquals(9000L,((Number)reg.preauthorisations(who(PEER),25).getFirst().get("approved_minor")).longValue());
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.register_steps WHERE screen='preauth' AND step='a1' AND note='Payer letter 12'",Integer.class));
  assertThrows(Exception.class,()->admin.update("UPDATE medicuria_insurance.register_cases SET amount_minor=1,version=version+1 WHERE screen='tracking'"));
 }
 @Test void anAnswerOnTheRequestClosesItsTracking(){
  Reply p=preauth(UUID.randomUUID());reg.step(who(CLERK),UUID.randomUUID(),id(p),new InsuranceRegisterStore.StepRequest(1,"a0",null));
  assertEquals("invalid_amount",assertThrows(Problem.class,()->reg.step(who(PEER),UUID.randomUUID(),id(p),new InsuranceRegisterStore.StepRequest(2,"a2","No cover","REFUSED",5L,"XTS"))).code);
  reg.step(who(PEER),UUID.randomUUID(),id(p),new InsuranceRegisterStore.StepRequest(2,"a2","No cover"));
  assertEquals("DONE",only("tracking").get("status"));assertEquals("REJECTED",only("preauth").get("status"));
 }
 @Test void aSubmissionFollowsTheClaimItsNumberNames(){
  Reply c=reg.create(who(CLERK),UUID.randomUUID(),new InsuranceRegisterStore.CreateRequest("claims",
   Map.of("f0","REC-1","f1","PA","f2","ENC-1","f3","A09","f4","Consult 1","f5","50"),UUID.fromString("20000000-0000-4000-8000-0000000000a1"),5000L,"XTS"));
  Reply s=reg.create(who(CLERK),UUID.randomUUID(),new InsuranceRegisterStore.CreateRequest("submissions",Map.of("f0",id(c).toString().substring(0,8).toUpperCase(),"f1","1","f2","2026-12-24"),null,null,null));
  assertEquals(id(c).toString(),body(s).get("source_case"));assertEquals("20000000-0000-4000-8000-0000000000a1",body(s).get("patient_ref"));
 }
 private Reply bill(UUID key,UUID who,UUID patient,String insurer,String visit,String why){
  Map<String,String> f=new HashMap<>(Map.of("f0","REC-1","f1",insurer,"f2",visit,"f3","A09","f4","1 x Consultation = 50","f5","50"));if(why!=null)f.put("f9",why);
  return reg.create(who(who),key,new InsuranceRegisterStore.CreateRequest("claims",f,patient,5000L,"XTS"));
 }
 private String refused(UUID patient,String insurer,String visit){return assertThrows(Problem.class,()->bill(UUID.randomUUID(),PEER,patient,insurer,visit,null)).code;}
 @Test void theSameBillIsNotClaimedTwiceUnlessThePersonSaysWhy(){
  UUID p=UUID.fromString("20000000-0000-4000-8000-0000000000a1"),key=UUID.randomUUID();
  Reply first=bill(key,CLERK,p,"PA","ENC-1",null);
  assertEquals(id(first),id(bill(key,CLERK,p,"PA","ENC-1",null)),"a retry after a lost answer is the same claim");
  assertEquals("bill_already_claimed",refused(p,"PA","ENC-1"));assertEquals("bill_already_claimed",refused(p,"pa "," enc-1"));
  // Another visit, another insurer or another patient is another claim; a written reason lets the same one through and stays on the record.
  bill(UUID.randomUUID(),PEER,p,"PA","ENC-2",null);bill(UUID.randomUUID(),PEER,p,"Q","ENC-1",null);
  bill(UUID.randomUUID(),PEER,UUID.fromString("20000000-0000-4000-8000-0000000000a2"),"PA","ENC-1",null);
  assertEquals("The diagnosis was wrong",((Map<?,?>)body(bill(UUID.randomUUID(),PEER,p,"PA","ENC-1","The diagnosis was wrong")).get("fields")).get("f9"));
 }
 @Test void aRefusedClaimMayBeClaimedAgainAPaidOrAppealedOneNot(){
  insurer("PA");UUID p=UUID.fromString("20000000-0000-4000-8000-0000000000a1");String n=id(bill(UUID.randomUUID(),CLERK,p,"PA","ENC-1",null)).toString().substring(0,8).toUpperCase();
  UUID s=id(reg.create(who(CLERK),UUID.randomUUID(),new InsuranceRegisterStore.CreateRequest("submissions",Map.of("f0",n,"f1","1","f2","2026-12-24"),null,null,null)));
  assertEquals("bill_already_claimed",refused(p,"PA","ENC-1"));
  reg.step(who(CLERK),UUID.randomUUID(),s,paid(1,"a1","50 · Part only",50L,null));
  assertEquals("bill_already_claimed",refused(p,"PA","ENC-1"));
  reg.step(who(CLERK),UUID.randomUUID(),s,new InsuranceRegisterStore.StepRequest(2,"a2","Sent again"));
  reg.step(who(CLERK),UUID.randomUUID(),s,new InsuranceRegisterStore.StepRequest(3,"a1","Not covered"));
  reg.create(who(CLERK),UUID.randomUUID(),new InsuranceRegisterStore.CreateRequest("appeals",Map.of("f0",n,"f1","x","f2","y","f3","5"),null,500L,"XTS"));
  assertEquals("bill_already_claimed",refused(p,"PA","ENC-1"));
  // The same without an appeal.
  UUID q=UUID.fromString("20000000-0000-4000-8000-0000000000a2");String m=id(bill(UUID.randomUUID(),CLERK,q,"PA","ENC-1",null)).toString().substring(0,8).toUpperCase();
  UUID t=id(reg.create(who(CLERK),UUID.randomUUID(),new InsuranceRegisterStore.CreateRequest("submissions",Map.of("f0",m,"f1","1","f2","2026-12-24"),null,null,null)));
  reg.step(who(CLERK),UUID.randomUUID(),t,new InsuranceRegisterStore.StepRequest(1,"a1","Not covered"));
  assertEquals(201,bill(UUID.randomUUID(),PEER,q,"PA","ENC-1",null).status());
 }
 /** A claim that CLERK wrote. */
 private UUID claim(){return id(reg.create(who(CLERK),UUID.randomUUID(),new InsuranceRegisterStore.CreateRequest("claims",
  Map.of("f0","REC-1","f1","PA","f2","ENC-1","f3","A09","f4","Consult 1","f5","50"),null,5000L,"XTS")));}
 /** An approved change of a yes/no setting, proposed by one person and approved by another. */
 private void decide(String key,boolean value){
  Reply p=reg.proposeSetting(holding(CLERK,"m20:configure"),UUID.randomUUID(),new InsuranceRegisterStore.SettingProposal(value,"Hospital choice",key,null));
  reg.decideSetting(holding(PEER,"m20:configure"),UUID.randomUUID(),UUID.fromString((String)body(p).get("proposalId")),new InsuranceRegisterStore.SettingDecision(true,null));
 }
 @Test void oneOfficerApprovesTheirClaimAndTheRecordSaysSo(){
  UUID c=claim();
  reg.step(who(CLERK),UUID.randomUUID(),c,new InsuranceRegisterStore.StepRequest(1,"a0",null));
  reg.step(who(CLERK),UUID.randomUUID(),c,new InsuranceRegisterStore.StepRequest(2,"a1",null));
  var last=reg.steps(who(CLERK),c).getLast();
  assertEquals(true,last.get("second_person"));assertEquals(true,last.get("self_approved"));
  // Another person's approval is not marked.
  UUID d=claim();
  reg.step(who(CLERK),UUID.randomUUID(),d,new InsuranceRegisterStore.StepRequest(1,"a0",null));
  reg.step(who(PEER),UUID.randomUUID(),d,new InsuranceRegisterStore.StepRequest(2,"a1",null));
  assertEquals(false,reg.steps(who(CLERK),d).getLast().get("self_approved"));
 }
 @Test void theListShowsWhatTheInsurerPaidUntilTheClaimIsSentAgain(){
  insurer("PA");UUID s=sent(id(bill(UUID.randomUUID(),CLERK,SICK,"PA","ENC-1",null)));
  reg.step(who(CLERK),UUID.randomUUID(),s,paid(1,"a1","500 · Part only",500L,null));
  assertEquals("500 · Part only",only("submissions").get("answer_note"));
  reg.step(who(CLERK),UUID.randomUUID(),s,new InsuranceRegisterStore.StepRequest(2,"a2","Sent again"));
  assertNull(only("submissions").get("answer_note"));
 }
 @Test void theOpenDefaultIsForClaimsOnly(){
  UUID appeal=id(reg.create(who(CLERK),UUID.randomUUID(),new InsuranceRegisterStore.CreateRequest("appeals",Map.of("f0","1","f1","x","f2","y","f3","5"),null,500L,"XTS")));
  reg.step(who(CLERK),UUID.randomUUID(),appeal,new InsuranceRegisterStore.StepRequest(1,"a0",null));
  reg.step(who(CLERK),UUID.randomUUID(),appeal,new InsuranceRegisterStore.StepRequest(2,"a2","Lost at the payer"));
  assertEquals("independent_checker_required",refusal(()->reg.step(who(CLERK),UUID.randomUUID(),appeal,new InsuranceRegisterStore.StepRequest(3,"a3","Write it off"))));
 }
 @Test void anEarlierDecisionOfTheHospitalStillHolds(){
  decide("register_single_person_allowed",false);
  UUID c=claim();
  reg.step(who(CLERK),UUID.randomUUID(),c,new InsuranceRegisterStore.StepRequest(1,"a0",null));
  assertEquals("independent_checker_required",refusal(()->reg.step(who(CLERK),UUID.randomUUID(),c,new InsuranceRegisterStore.StepRequest(2,"a1",null))));
  decide("claim_second_person_required",false);
  reg.step(who(CLERK),UUID.randomUUID(),c,new InsuranceRegisterStore.StepRequest(2,"a1",null));
 }
 @Test void theOfficerChasesThePayerWithoutAnswering(){
  UUID t=sentRequest();
  reg.step(officer(SENDER),UUID.randomUUID(),t,new InsuranceRegisterStore.StepRequest(1,"a0","Called the payer"));
  reg.step(manager(),UUID.randomUUID(),t,new InsuranceRegisterStore.StepRequest(2,"a0","Called again"));
  assertEquals("PROGRESS",only("tracking").get("status"));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.register_steps WHERE answered_as IS NOT NULL",Integer.class));
  assertEquals("permission_denied",refusal(()->reg.step(holding(OFFICER,"m20:read"),UUID.randomUUID(),t,new InsuranceRegisterStore.StepRequest(3,"a0","Called"))));
 }
 @Test void secondPersonStepRefusesTheCreatorAndThePreviousActor(){
  decide("claim_second_person_required",true);
  Reply c=reg.create(who(CLERK),UUID.randomUUID(),new InsuranceRegisterStore.CreateRequest("claims",
   Map.of("f0","REC-1","f1","PA","f2","ENC-1","f3","A09","f4","Consult 1","f5","50"),null,5000L,"XTS"));
  reg.step(who(PEER),UUID.randomUUID(),id(c),new InsuranceRegisterStore.StepRequest(1,"a0",null));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->reg.step(who(CLERK),UUID.randomUUID(),id(c),new InsuranceRegisterStore.StepRequest(2,"a1",null))).code);
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->reg.step(who(PEER),UUID.randomUUID(),id(c),new InsuranceRegisterStore.StepRequest(2,"a1",null))).code);
  UUID third=UUID.fromString("20000000-0000-4000-8000-0000000000c3");
  reg.step(who(third),UUID.randomUUID(),id(c),new InsuranceRegisterStore.StepRequest(2,"a1",null));
  assertEquals(2,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.register_steps",Integer.class));
  assertThrows(Exception.class,()->admin.update("UPDATE medicuria_insurance.register_steps SET note='x'"));
 }
 // ---------------------------------------------------------------- who records the insurer's answer (V1290)
 private static final UUID SENDER=UUID.fromString("20000000-0000-4000-8000-0000000000d1"),OFFICER=UUID.fromString("20000000-0000-4000-8000-0000000000d2");
 private static Actor holding(UUID id,String...rights){return new Actor(id,CELL,FAC,Set.of(rights));}
 private static Actor officer(UUID id){return holding(id,"m20:read","m20:auth_request","m20:auth_record_officer");}
 private static Actor manager(){return holding(PEER,"m20:read","m20:auth_record");}
 private static final InsuranceRegisterStore.StepRequest ANSWER=new InsuranceRegisterStore.StepRequest(1,"a1","Payer letter 12","APPROVED",9000L,"XTS");
 private static String refusal(org.junit.jupiter.api.function.Executable e){return assertThrows(Problem.class,e).code;}
 /** A request that SENDER sent; returns its tracking record. */
 private UUID sentRequest(){
  Reply p=reg.create(officer(SENDER),UUID.randomUUID(),new InsuranceRegisterStore.CreateRequest("preauth",
   Map.of("f0","REC-1","f1","Synthetic payer","f2","Scan","f3","Pain","f4","150","f5","2026-12-30"),null,15000L,"XTS"));
  reg.step(officer(SENDER),UUID.randomUUID(),id(p),new InsuranceRegisterStore.StepRequest(1,"a0",null));
  return UUID.fromString((String)only("tracking").get("id"));
 }
 private void choose(String who){
  Reply p=reg.proposeSetting(holding(CLERK,"m20:configure"),UUID.randomUUID(),new InsuranceRegisterStore.SettingProposal(null,"Hospital choice","insurer_answer_recorder",null,who));
  reg.decideSetting(holding(PEER,"m20:configure"),UUID.randomUUID(),UUID.fromString((String)body(p).get("proposalId")),new InsuranceRegisterStore.SettingDecision(true,null));
 }
 @Test void byDefaultOnlyTheFinanceManagerRecordsTheAnswer(){
  UUID t=sentRequest();
  assertEquals("answer_recorder_other_job",refusal(()->reg.step(officer(OFFICER),UUID.randomUUID(),t,ANSWER)));
  assertEquals("permission_denied",refusal(()->reg.step(holding(OFFICER,"m20:read"),UUID.randomUUID(),t,ANSWER)));
  assertEquals(false,reg.settings(officer(OFFICER)).get("mayRecordAnswer"));assertEquals(true,reg.settings(manager()).get("mayRecordAnswer"));
  reg.step(manager(),UUID.randomUUID(),t,ANSWER);
  assertEquals(2,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.register_steps WHERE answered_as='FINANCE_MANAGER'",Integer.class));
 }
 @Test void theChosenOfficerRecordsItButNeverForTheirOwnRequest(){
  UUID t=sentRequest();choose("INSURANCE_OFFICER");
  assertEquals("answer_recorder_other_job",refusal(()->reg.step(manager(),UUID.randomUUID(),t,ANSWER)));
  assertEquals("independent_checker_required",refusal(()->reg.step(officer(SENDER),UUID.randomUUID(),t,ANSWER)));
  reg.step(officer(OFFICER),UUID.randomUUID(),t,ANSWER);
  assertEquals("OK",only("preauth").get("status"));
 }
 @Test void theDatabaseRefusesAnAnswerOfAJobThatWasNotChosen(){
  UUID t=sentRequest();
  assertThrows(Exception.class,()->admin.update("INSERT INTO medicuria_insurance.register_steps(id,cell_id,facility_id,case_id,screen,step,from_status,to_status,actor_id,case_creator,previous_actor,second_person,single_person_allowed,note,version,answered_as)"
   +" SELECT gen_random_uuid(),cell_id,facility_id,id,'tracking','a1','PROGRESS','DONE',?,created_by,last_actor,false,false,'x y z',2,'INSURANCE_OFFICER' FROM medicuria_insurance.register_cases WHERE id=?",OFFICER,t));
 }
 @Test void nobodyGivesThemselvesTheAnswer(){
  var own=holding(OFFICER,"m20:configure","m20:auth_record_officer");
  var choice=new InsuranceRegisterStore.SettingProposal(null,"Hospital choice","insurer_answer_recorder",null,"EITHER");
  assertEquals("own_access_forbidden",refusal(()->reg.proposeSetting(own,UUID.randomUUID(),choice)));
  Reply p=reg.proposeSetting(holding(CLERK,"m20:configure"),UUID.randomUUID(),choice);
  UUID proposal=UUID.fromString((String)body(p).get("proposalId"));
  assertEquals("own_access_forbidden",refusal(()->reg.decideSetting(own,UUID.randomUUID(),proposal,new InsuranceRegisterStore.SettingDecision(true,null))));
  assertEquals("invalid_request",refusal(()->reg.proposeSetting(holding(CLERK,"m20:configure"),UUID.randomUUID(),new InsuranceRegisterStore.SettingProposal(null,"Hospital choice","insurer_answer_recorder",null,"NURSE"))));
 }
 /** Launch test of 28 December 2026: a cover check never ends before it starts, and "covered" means covered on the hospital's day. */
 @Test void aCoverCheckKeepsItsDatesInOrderAndIsCoveredOnlyOnTheDay(){
  java.time.LocalDate today=reg.today(who(CLERK),java.time.Instant.now());
  java.util.function.BiFunction<String,String,InsuranceRegisterStore.CreateRequest> check=(from,to)->
   new InsuranceRegisterStore.CreateRequest("eligibility",Map.of("f0","a","f1","b","f2","c","f3","d","f4",from,"f5",to),null,null,null);
  assertEquals("invalid_dates",assertThrows(Problem.class,()->reg.create(who(CLERK),UUID.randomUUID(),check.apply("2027-01-01","2026-01-01"))).code);
  assertEquals("invalid_dates",assertThrows(Problem.class,()->reg.create(who(CLERK),UUID.randomUUID(),check.apply("soon","2026-01-01"))).code);
  Reply later=reg.create(who(CLERK),UUID.randomUUID(),check.apply(today.plusDays(1).toString(),today.plusDays(30).toString()));
  assertEquals("cover_not_valid_today",assertThrows(Problem.class,()->reg.step(who(CLERK),UUID.randomUUID(),id(later),new InsuranceRegisterStore.StepRequest(1,"a0","card seen"))).code);
  assertEquals("NEW",admin.queryForObject("SELECT status FROM medicuria_insurance.register_cases WHERE id=?",String.class,id(later)),"a refused step changes nothing");
  assertEquals("REJECTED",body(reg.step(who(CLERK),UUID.randomUUID(),id(later),new InsuranceRegisterStore.StepRequest(1,"a1","starts tomorrow"))).get("status"));
  Reply now=reg.create(who(CLERK),UUID.randomUUID(),check.apply(today.minusDays(1).toString(),today.plusDays(1).toString()));
  assertEquals("OK",body(reg.step(who(CLERK),UUID.randomUUID(),id(now),new InsuranceRegisterStore.StepRequest(1,"a0","card seen"))).get("status"));
  // The database refuses the same around the service (V1302).
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("INSERT INTO medicuria_insurance.register_cases(id,cell_id,facility_id,screen,status,fields,created_by,command_id,last_actor) "+
   "VALUES(?,?,?,'eligibility','NEW','{\"f4\":\"2027-01-01\",\"f5\":\"2026-01-01\"}'::jsonb,?,?,?)",UUID.randomUUID(),CELL,FAC,CLERK,UUID.randomUUID(),CLERK));
 }
 @Test void missingRequiredFieldAndStaleVersionAreRefused(){
  assertEquals("field_required_f5",assertThrows(Problem.class,()->reg.create(who(CLERK),UUID.randomUUID(),
   new InsuranceRegisterStore.CreateRequest("eligibility",Map.of("f0","a","f1","b","f2","c","f3","d","f4","2026-01-01"),null,null,null))).code);
  Reply r=preauth(UUID.randomUUID());
  assertEquals("stale_version",assertThrows(Problem.class,()->reg.step(who(CLERK),UUID.randomUUID(),id(r),new InsuranceRegisterStore.StepRequest(5,"a0",null))).code);
 }
}
