package org.medicuria.insurance;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.insurance.InsuranceApplication.*;
import static org.medicuria.insurance.InsuranceStore.*;

/**
 * M20 on a REAL PostgreSQL as the restricted non-owner runtime role with FORCE RLS. All payer rules/codes below are SYNTHETIC test data
 * inserted by the tests themselves (the shipped schema is empty). The ledger and payer gateway are test doubles that exist only here.
 */
class InsurancePgIntegrationTest{
 private static final UUID CELL=UUID.fromString("20000000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("20000000-0000-4000-8000-000000000002");
 private static final UUID ADMIN=UUID.fromString("20000000-0000-4000-8000-0000000000a1");
 private static final UUID CHECKER=UUID.fromString("20000000-0000-4000-8000-0000000000a2");
 private static final UUID CLERK=UUID.fromString("20000000-0000-4000-8000-0000000000a3");
 private static final UUID PEER=UUID.fromString("20000000-0000-4000-8000-0000000000a4");
 private static final UUID PATIENT=UUID.fromString("20000000-0000-4000-8000-0000000000b1");
 private static final String CUR="XTS";
 private static final String SHA="a".repeat(64);
 private static final Set<String> ALL=PERMISSIONS;
 private DriverManagerDataSource runtimeDs;private JdbcTemplate admin;
 private final AtomicInteger postings=new AtomicInteger();
 private final List<String> sent=new CopyOnWriteArrayList<>();
 private volatile boolean ledgerUp=true,gatewayUp=true,shareUp=true;private volatile int scans=2;private final List<Long> shares=new CopyOnWriteArrayList<>();
 private InsuranceStore store;
 private final BillingLedgerPort ledger=new BillingLedgerPort(){
  @Override public EncounterCharges chargesForEncounter(UUID c,UUID f,UUID e){
   if(!ledgerUp)throw new Problem("billing_ledger_unavailable");
   return new EncounterCharges(CUR,"SNAP-"+e,List.of(
    new Charge(UUID.nameUUIDFromBytes((e+"1").getBytes()),"LOCAL","CONSULT",  "Consultation",1,5000,5000),
    new Charge(UUID.nameUUIDFromBytes((e+"2").getBytes()),"LOCAL","SCAN",     "Imaging",scans,7500,scans*7500L)));
  }
  @Override public long shareClaim(UUID c,UUID f,UUID claim,UUID enc,String payer,long amount,String cur,UUID cmd){if(!shareUp)throw new Problem("billing_ledger_unavailable");shares.add(amount);return amount;}
  @Override public String postPayerSettlement(UUID c,UUID f,UUID claim,long amount,String cur,String pay,UUID cmd){postings.incrementAndGet();return "LEDGER-"+cmd;}
 };
 private final PayerGateway gateway=(kind,payer,agg,sha,cmd)->{
  if(!gatewayUp)throw new Problem("payer_endpoint_not_configured");
  sent.add(kind+":"+agg+":"+sha);return "RECEIPT-"+kind+"-"+cmd;
 };
 private static UUID key(){return UUID.randomUUID();}
 private Actor who(UUID id){return new Actor(id,CELL,FAC,ALL);}
 private static Map<String,Object> body(Reply r){@SuppressWarnings("unchecked")Map<String,Object> m=(Map<String,Object>)r.body();return m;}
 private static UUID id(Reply r){return UUID.fromString((String)body(r).get("id"));}
 private static long ver(Reply r){return ((Number)body(r).get("version")).longValue();}
 private static String code(Executable e){return assertThrows(Problem.class,e::run).code;}
 private interface Executable{void run()throws Exception;}
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M20_PG_TEST")));}
 private DriverManagerDataSource ds(String user,String pw){return new DriverManagerDataSource(System.getenv("MEDICURIA_M20_TEST_JDBC_URL"),user,pw);}
 @BeforeEach void setup()throws Exception{
  ready();
  var adminDb=ds(System.getenv("MEDICURIA_M20_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M20_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_insurance_runtime') THEN CREATE ROLE medicuria_insurance_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm20-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_insurance CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement()){
   try(var files=Files.list(Path.of("db","migration"))){for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt((Path p)->Integer.parseInt(p.getFileName().toString().replaceAll("^V(\\d+)__.*$","$1")))).toList())s.execute(Files.readString(f));}
  }
  runtimeDs=ds("medicuria_insurance_runtime","m20-ci-only");
  ledgerUp=true;gatewayUp=true;shareUp=true;scans=2;shares.clear();postings.set(0);sent.clear();
  store=newStore(ledger,gateway);
 }
 private InsuranceStore newStore(BillingLedgerPort l,PayerGateway g){
  return new InsuranceStore(new JdbcTemplate(runtimeDs),JsonMapper.builder().build(),new DataSourceTransactionManager(runtimeDs),Clock.systemUTC(),"medicuria_insurance_runtime",l,g);
 }
 // ---- fixtures
 private UUID activePayer(boolean withRules){return activePayer(withRules,InsuranceStore.PayerTerms.NONE);}
 private UUID activePayer(boolean withRules,InsuranceStore.PayerTerms terms){
  UUID payer=id(store.createPayer(who(ADMIN),key(),"Synthetic Payer",terms));
  if(withRules){
   for(String c:List.of("CONSULT","SCAN"))store.addRule(who(ADMIN),key(),payer,"CODE","LOCAL",c,null,null);
   store.addRule(who(ADMIN),key(),payer,"CODE","CURRENCY",CUR,null,null);
   store.addRule(who(ADMIN),key(),payer,"AUTH_REQUIRED","LOCAL","SCAN",null,true);
   store.addRule(who(ADMIN),key(),payer,"APPEAL_GROUND","APPEAL","MEDICAL_NECESSITY",null,null);
   store.setPayerStatus(who(CHECKER),key(),payer,1,"ACTIVE");
  }
  return payer;
 }
 /** The reception desk (m20:cover_read) reads the cover of one named patient with the insurer's name, and nothing else of insurance. */
 @Test void theDeskReadsTheCoverOfOnePatientOnly(){
  UUID payer=activePayer(true);coverage(payer);
  Actor desk=new Actor(CLERK,CELL,FAC,Set.of("m20:cover_read"));
  var rows=store.coverages(desk,PATIENT,10);assertFalse(rows.isEmpty());
  assertNotNull(rows.get(0).get("payer_name"));assertEquals("POL-1",rows.get(0).get("policy_ref"));assertFalse(rows.get(0).containsKey("created_by"));
  assertEquals("permission_denied",code(()->store.coverages(desk,null,10)));
  assertEquals("permission_denied",code(()->store.payers(desk,10)));assertEquals("permission_denied",code(()->store.claims(desk,null,10)));
 }
 /**
  * The registration desk records a cover with its own right (m20:cover_record_desk) only while the hospital's setting reception_records_cover is on;
  * it starts off, two people switch it on, and the database refuses a cover marked as the desk's while it is off (V1303).
  */
 @Test void theDeskRecordsACoverOnlyWhileTheHospitalSaysSo(){
  UUID payer=activePayer(true);
  Actor desk=new Actor(PEER,CELL,FAC,Set.of("m20:cover_read","m20:cover_record_desk")),reader=new Actor(PEER,CELL,FAC,Set.of("m20:cover_read"));
  LocalDate from=LocalDate.now().minusDays(1);
  // Off at the start: the desk is told so without a refusal, sees no insurer and records nothing.
  assertEquals(false,store.deskInsurers(desk).get("recording"));assertEquals(List.of(),store.deskInsurers(desk).get("items"));
  assertEquals("reception_cover_off",code(()->store.createCoverage(desk,key(),PATIENT,payer,"POL-D","MEM-D",null,from,null,null)));
  assertEquals("permission_denied",code(()->store.createCoverage(reader,key(),PATIENT,payer,"POL-D","MEM-D",null,from,null,null)));
  assertEquals("permission_denied",code(()->store.deskInsurers(reader)));
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_insurance.coverages(id,cell_id,facility_id,patient_ref,payer_id,policy_ref,member_ref,coverage_from,created_by,recorded_at_desk) VALUES(?,?,?,?,?,'POL-X','MEM-X',?,?,true)",
   UUID.randomUUID(),CELL,FAC,PATIENT,payer,from,PEER));
  // Two people switch it on; the one who proposed cannot approve.
  var reg=new InsuranceRegisterStore(store,new JdbcTemplate(runtimeDs),JsonMapper.builder().build(),false);
  Actor asks=new Actor(ADMIN,CELL,FAC,Set.of("m20:read","m20:configure")),agrees=new Actor(CHECKER,CELL,FAC,Set.of("m20:read","m20:configure"));
  UUID prop=UUID.fromString((String)body(reg.proposeSetting(asks,key(),new InsuranceRegisterStore.SettingProposal(true,"Hospital choice","reception_records_cover",null))).get("proposalId"));
  assertEquals("reception_cover_off",code(()->store.createCoverage(desk,key(),PATIENT,payer,"POL-D","MEM-D",null,from,null,null)));
  assertEquals("independent_checker_required",code(()->reg.decideSetting(asks,key(),prop,new InsuranceRegisterStore.SettingDecision(true,null))));
  reg.decideSetting(agrees,key(),prop,new InsuranceRegisterStore.SettingDecision(true,null));
  // On: the desk sees the insurers in use by id and name, records the cover once for one key, and the row carries the desk's mark.
  var ask=store.deskInsurers(desk);assertEquals(true,ask.get("recording"));
  @SuppressWarnings("unchecked")var items=(List<Map<String,Object>>)ask.get("items");
  assertTrue(items.stream().anyMatch(x->payer.toString().equals(String.valueOf(x.get("id")))));assertEquals(Set.of("id","name"),items.get(0).keySet());
  UUID once=key();
  UUID cov=id(store.createCoverage(desk,once,PATIENT,payer,"POL-D","MEM-D",null,from,null,null));
  assertEquals(cov,id(store.createCoverage(desk,once,PATIENT,payer,"POL-D","MEM-D",null,from,null,null)));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.coverages WHERE policy_ref='POL-D' AND recorded_at_desk",Integer.class));
  assertEquals(false,admin.queryForObject("SELECT recorded_at_desk FROM medicuria_insurance.coverages WHERE id=?",Boolean.class,coverage(payer)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_insurance.coverages SET recorded_at_desk=false WHERE id=?",cov));
  // The desk's right is narrow: no list of covers, no insurers' register, no ending of a cover.
  assertEquals("permission_denied",code(()->store.coverages(desk,null,10)));assertEquals("permission_denied",code(()->store.payers(desk,10)));
  // Switched off again by two people: the desk stops, what it recorded stays.
  UUID off=UUID.fromString((String)body(reg.proposeSetting(agrees,key(),new InsuranceRegisterStore.SettingProposal(false,"Back to the insurance desk","reception_records_cover",null))).get("proposalId"));
  reg.decideSetting(asks,key(),off,new InsuranceRegisterStore.SettingDecision(true,null));
  assertEquals("reception_cover_off",code(()->store.createCoverage(desk,key(),PATIENT,payer,"POL-E","MEM-E",null,from,null,null)));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.coverages WHERE policy_ref='POL-D'",Integer.class));
 }
 private UUID coverage(UUID payer){return id(store.createCoverage(who(CLERK),key(),PATIENT,payer,"POL-1","MEM-1",null,LocalDate.now().minusDays(30),null));}
 private UUID eligible(UUID coverage){
  return id(store.recordEligibility(who(CLERK),key(),coverage,"RESP-1",SHA,"ELIGIBLE",LocalDate.now().minusDays(10),LocalDate.now().plusDays(60),"none noted",Instant.now().plusSeconds(3600)));
 }
 private UUID approvedAuth(UUID elig,UUID enc){
  UUID au=id(store.createAuthorization(who(CLERK),key(),elig,enc,LocalDate.now(),LocalDate.now().plusDays(5),
   List.of(new ServiceLine("LOCAL","SCAN",2,15000)),"CLIN-1",SHA,Instant.now().plusSeconds(86400)));
  store.submitAuthorization(who(CLERK),key(),au,1);
  store.recordAuthorizationDecision(who(PEER),key(),au,2,"APPROVED","AUTH-REF-1",SHA,15000L,2,null,Instant.now().plusSeconds(86400));
  return au;
 }
 private long claimVersion(UUID claim){return admin.queryForObject("SELECT version FROM medicuria_insurance.claims WHERE id=?",Long.class,claim);}
 private UUID submittedClaim(UUID cov,UUID enc,UUID auth){
  UUID claim=id(store.prepareClaim(who(CLERK),key(),enc,cov,auth==null?List.of():List.of(auth),List.of(new Evidence("EV-1",SHA))));
  store.validateClaim(who(CHECKER),key(),claim,1);
  store.submitClaim(who(PEER),key(),claim,2);
  return claim;
 }
 private UUID adjudicatedClaim(UUID claim,String outcome,long approved){
  UUID adj=id(store.recordAdjudication(who(CLERK),key(),claim,3,outcome,approved,
   "PAID".equals(outcome)?List.of():List.of(Map.of("code","SCAN","reason","NOT_COVERED")),"REMIT-1",SHA));
  store.confirmAdjudication(who(CHECKER),key(),adj,claim,3);
  return adj;
 }

 @Test void aBillThatChangedIsNeitherCheckedNorSentUntilTheClaimIsPreparedAgain(){
  UUID enc=UUID.randomUUID(),cov=coverage(activePayer(true)),au=approvedAuth(eligible(cov),enc);
  UUID claim=id(store.prepareClaim(who(CLERK),key(),enc,cov,List.of(au),List.of(new Evidence("EV-1",SHA))));
  scans=1;assertEquals("bill_changed",code(()->store.validateClaim(who(CHECKER),key(),claim,1)));
  scans=2;store.validateClaim(who(CHECKER),key(),claim,1);
  scans=1;assertEquals("bill_changed",code(()->store.submitClaim(who(PEER),key(),claim,2)));
  store.reviseClaim(who(CLERK),key(),claim,2,List.of(au),List.of(new Evidence("EV-1",SHA)));
  store.validateClaim(who(CHECKER),key(),claim,3);store.submitClaim(who(PEER),key(),claim,4);
  assertEquals("SUBMITTED",admin.queryForObject("SELECT status FROM medicuria_insurance.claims WHERE id=?",String.class,claim));
 }
 @Test void anInsurerShareThatBillingCouldNotTakeWaitsAndReachesTheBillOnce(){
  UUID enc=UUID.randomUUID(),cov=coverage(activePayer(true,new InsuranceStore.PayerTerms(null,null,null,java.math.BigDecimal.valueOf(20),null,null))),au=approvedAuth(eligible(cov),enc);
  shareUp=false;UUID claim=submittedClaim(cov,enc,au);
  assertEquals(Boolean.TRUE,store.claims(who(CLERK),null,10).getFirst().get("share_waiting"));
  Duration wait=Duration.ofMinutes(5);assertEquals(0,store.retryShares(who(CLERK),wait));shareUp=true;
  assertEquals(0,store.retryShares(who(CLERK),wait),"not due yet");
  admin.update("UPDATE medicuria_insurance.claim_shares SET next_attempt_at=clock_timestamp()-interval '1 second'");
  assertEquals(1,store.retryShares(who(CLERK),wait));assertEquals(0,store.retryShares(who(CLERK),wait));
  assertEquals(16000L,store.claims(who(CLERK),null,10).getFirst().get("insurer_part_minor"),"the list says the part that billing got");
  assertEquals(List.of(16000L),shares);assertEquals(Boolean.FALSE,store.claims(who(CLERK),null,10).getFirst().get("share_waiting"));
  assertEquals(3,claimVersion(claim),"the claim itself did not change");
 }
 @Test void shippedSchemaIsEmptyAndPayerCannotActivateWithoutConfiguredRulesOrIndependentChecker(){
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.payer_rules",Integer.class));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.payers",Integer.class));
  UUID payer=activePayer(false);
  assertEquals("payer_rules_not_configured",code(()->store.setPayerStatus(who(CHECKER),key(),payer,1,"ACTIVE")));
  store.addRule(who(ADMIN),key(),payer,"CODE","LOCAL","CONSULT",null,null);
  assertEquals("independent_checker_required",code(()->store.setPayerStatus(who(ADMIN),key(),payer,1,"ACTIVE")));
  assertEquals("duplicate_entry",code(()->store.addRule(who(ADMIN),key(),payer,"CODE","LOCAL","CONSULT",null,null)));
  assertEquals("payer_not_active",code(()->coverage(payer)));
  store.setPayerStatus(who(CHECKER),key(),payer,1,"ACTIVE");
  assertNotNull(coverage(payer));
  assertEquals("permission_denied",code(()->store.createPayer(new Actor(CLERK,CELL,FAC,Set.of("m20:read")),key(),"x")));
 }

 /** Payer rules are financial: a change on a payer in use needs it suspended first, and only a person who did not make the change may put it back in use. */
 @Test void payerRuleChangesNeedASuspendedPayerAndASecondPersonToReactivate(){
  UUID payer=activePayer(true);
  assertEquals("payer_active_suspend_first",code(()->store.addRule(who(ADMIN),key(),payer,"CODE","LOCAL","XRAY",null,null)));
  UUID rule=(UUID)admin.queryForObject("SELECT id FROM medicuria_insurance.payer_rules WHERE payer_id=? AND code='SCAN' AND rule_kind='CODE'",UUID.class,payer);
  assertEquals("payer_active_suspend_first",code(()->store.retireRule(who(ADMIN),key(),rule)));
  store.setPayerStatus(who(CHECKER),key(),payer,2,"SUSPENDED");
  store.addRule(who(CHECKER),key(),payer,"CODE","LOCAL","XRAY",null,null);
  assertEquals("independent_checker_required",code(()->store.setPayerStatus(who(CHECKER),key(),payer,3,"ACTIVE")),"the person who changed the rules cannot put them in use");
  UUID third=UUID.fromString("20000000-0000-4000-8000-0000000000a3");
  store.setPayerStatus(who(third),key(),payer,3,"ACTIVE");
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.audit_events WHERE aggregate_id=? AND action='payer.rule_added' AND actor_id=?",Integer.class,payer,CHECKER));
 }

 @Test void fullLifecycleEligibilityAuthorizationClaimAdjudicationAppealSettlement(){
  UUID payer=activePayer(true),cov=coverage(payer),enc=UUID.randomUUID();
  UUID el=eligible(cov);
  UUID auth=approvedAuth(el,enc);
  UUID claim=submittedClaim(cov,enc,auth);
  var detail=store.claim(who(CLERK),claim);
  assertEquals("SUBMITTED",detail.get("status"));assertEquals(20000L,((Number)detail.get("total_minor")).longValue());
  assertEquals(1,sent.stream().filter(s->s.startsWith("CLAIM:")).count());
  UUID adj=adjudicatedClaim(claim,"PARTIAL",5000);
  assertEquals("ADJUDICATED",store.claim(who(CLERK),claim).get("status"));
  assertEquals("evidence_required",code(()->store.submitAppeal(who(CLERK),key(),claim,4,adj,"MEDICAL_NECESSITY",List.of())));
  assertEquals("appeal_ground_not_configured",code(()->store.submitAppeal(who(CLERK),key(),claim,4,adj,"INVENTED_GROUND",List.of(new Evidence("E",SHA)))));
  UUID appeal=id(store.submitAppeal(who(CLERK),key(),claim,4,adj,"MEDICAL_NECESSITY",List.of(new Evidence("LETTER-1",SHA))));
  assertEquals("APPEALED",store.claim(who(CLERK),claim).get("status"));
  assertEquals("independent_checker_required",code(()->store.recordAppealDecision(who(CLERK),key(),appeal,claim,5,"OVERTURNED",20000L,"DEC-1",SHA)));
  assertEquals("invalid_adjudication_amount",code(()->store.recordAppealDecision(who(PEER),key(),appeal,claim,5,"OVERTURNED",19000L,"DEC-1",SHA)));
  decided("claim_payment_answer_second_person",false);
  store.recordAppealDecision(who(CLERK),key(),appeal,claim,5,"OVERTURNED",20000L,"DEC-1",SHA);
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.audit_events WHERE aggregate_id=? AND action='appeal.one_person_decided'",Integer.class,appeal));
  assertEquals("settlement_variance_refused",code(()->store.settleClaim(who(CLERK),key(),claim,6,"PAY-1",19999L)));
  var settled=store.settleClaim(who(CLERK),key(),claim,6,"PAY-1",20000L);
  assertEquals("SETTLED",body(settled).get("status"));assertEquals(1,postings.get());
  assertEquals("invalid_transition",code(()->store.settleClaim(who(CLERK),key(),claim,7,"PAY-2",20000L)));
  var full=store.claim(who(CLERK),claim);
  assertNotNull(full.get("settlement"));assertEquals(1,((List<?>)full.get("versions")).size());
  assertEquals(1,((List<?>)full.get("appeals")).size());
  // Every audited step is handed on, except the line that one person did both steps: it is for the audit only.
  long audits=admin.queryForObject("SELECT count(*) FROM medicuria_insurance.audit_events WHERE action NOT LIKE '%.one_person_decided'",Long.class);
  assertEquals(audits,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.outbox",Long.class));
  assertTrue(audits>=20);
  assertTrue(store.history(who(CLERK),"CLAIM",claim,50).size()>=7);
 }

 @Test void gatewayAndLedgerFailClosedAndFailedSendLeavesNoStateChange(){
  UUID payer=activePayer(true),cov=coverage(payer),enc=UUID.randomUUID();
  InsuranceStore noLedger=newStore(new BillingLedgerPort.Unavailable(),gateway);
  assertEquals("billing_ledger_unavailable",code(()->noLedger.prepareClaim(who(CLERK),key(),enc,cov,List.of(),List.of())));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.claims",Integer.class));
  UUID el=eligible(cov);
  UUID auth=id(store.createAuthorization(who(CLERK),key(),el,enc,LocalDate.now(),LocalDate.now().plusDays(2),List.of(new ServiceLine("LOCAL","SCAN",1,100)),"C",SHA,null));
  InsuranceStore noGateway=newStore(ledger,new PayerGateway.Unconfigured());
  assertEquals("payer_endpoint_not_configured",code(()->noGateway.submitAuthorization(who(CLERK),key(),auth,1)));
  assertEquals("DRAFT",admin.queryForObject("SELECT status FROM medicuria_insurance.authorizations WHERE id=?",String.class,auth));
  assertEquals(1L,admin.queryForObject("SELECT version FROM medicuria_insurance.authorizations WHERE id=?",Long.class,auth));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.transition_events WHERE aggregate_id=? AND to_status='SUBMITTED'",Integer.class,auth));
 }

 @Test void unconfiguredEligibilityCodesCurrencyAndCoverageWindowFailClosed(){
  UUID payer=activePayer(true),cov=coverage(payer),enc=UUID.randomUUID();
  UUID notElig=id(store.recordEligibility(who(CLERK),key(),cov,"RESP-2",SHA,"INCONCLUSIVE",null,null,null,Instant.now().plusSeconds(60)));
  assertEquals("eligibility_not_confirmed",code(()->store.createAuthorization(who(CLERK),key(),notElig,enc,LocalDate.now(),LocalDate.now(),List.of(new ServiceLine("LOCAL","SCAN",1,1)),"C",SHA,null)));
  UUID el=eligible(cov);
  assertEquals("code_not_configured",code(()->store.createAuthorization(who(CLERK),key(),el,enc,LocalDate.now(),LocalDate.now(),List.of(new ServiceLine("LOCAL","UNKNOWN",1,1)),"C",SHA,null)));
  assertEquals("outside_confirmed_coverage",code(()->store.createAuthorization(who(CLERK),key(),el,enc,LocalDate.now(),LocalDate.now().plusDays(200),List.of(new ServiceLine("LOCAL","SCAN",1,1)),"C",SHA,null)));
  assertEquals("invalid_valid_until",code(()->store.recordEligibility(who(CLERK),key(),cov,"R",SHA,"ELIGIBLE",LocalDate.now(),null,null,Instant.now().minusSeconds(5))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_insurance.eligibility_checks SET decision='ELIGIBLE' WHERE id=?",notElig));
  // a payer with no CURRENCY rule cannot price an estimate
  UUID bare=id(store.createPayer(who(ADMIN),key(),"Bare payer"));
  store.addRule(who(ADMIN),key(),bare,"CODE","LOCAL","SCAN",null,null);store.setPayerStatus(who(CHECKER),key(),bare,1,"ACTIVE");
  UUID cov2=coverage(bare);UUID el2=eligible(cov2);
  assertEquals("currency_not_configured",code(()->store.createAuthorization(who(CLERK),key(),el2,enc,LocalDate.now(),LocalDate.now(),List.of(new ServiceLine("LOCAL","SCAN",1,1)),"C",SHA,null)));
 }

 @Test void makerCheckerOnAuthorizationClaimValidationAdjudicationAndAppeal(){
  UUID payer=activePayer(true),cov=coverage(payer),enc=UUID.randomUUID();
  UUID el=eligible(cov);
  UUID au=id(store.createAuthorization(who(CLERK),key(),el,enc,LocalDate.now(),LocalDate.now().plusDays(1),List.of(new ServiceLine("LOCAL","SCAN",1,100)),"C",SHA,null));
  store.submitAuthorization(who(CLERK),key(),au,1);
  assertEquals("independent_checker_required",code(()->store.recordAuthorizationDecision(who(CLERK),key(),au,2,"DENIED","D",SHA,null,null,"NOT_COVERED",null)));
  store.recordAuthorizationDecision(who(PEER),key(),au,2,"DENIED","D",SHA,null,null,"NOT_COVERED",null);
  assertEquals("invalid_transition",code(()->store.recordAuthorizationDecision(who(PEER),key(),au,3,"APPROVED","D",SHA,1L,null,null,Instant.now().plusSeconds(60))));
  UUID claim=id(store.prepareClaim(who(CLERK),key(),enc,cov,List.of(),List.of()));
  decided("claim_second_person_required",false);decided("register_single_person_allowed",true); // neither opens the check of a claim
  assertEquals("independent_checker_required",code(()->store.validateClaim(who(CLERK),key(),claim,1)));
  // SCAN requires authorization and none is APPROVED -> validation FAILS, is recorded, claim stays DRAFT and cannot be submitted
  var failed=store.validateClaim(who(CHECKER),key(),claim,1);
  assertEquals("FAIL",body(failed).get("outcome"));assertEquals("DRAFT",body(failed).get("status"));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.claim_validations WHERE outcome='FAIL'",Integer.class));
  assertEquals("invalid_transition",code(()->store.submitClaim(who(PEER),key(),claim,1)));
  store.cancelClaim(who(CLERK),key(),claim,1);
  // a clean claim with approved authorization
  UUID enc2=UUID.randomUUID();UUID auth2=approvedAuth(el,enc2);
  UUID c2=submittedClaim(cov,enc2,auth2);
  UUID adj=id(store.recordAdjudication(who(CLERK),key(),c2,3,"DENIED",0L,List.of(Map.of("code","SCAN")),"R",SHA));
  assertEquals("independent_checker_required",code(()->store.confirmAdjudication(who(CLERK),key(),adj,c2,3)));
  assertEquals("duplicate_entry",code(()->store.recordAdjudication(who(PEER),key(),c2,3,"DENIED",0L,List.of(Map.of("code","SCAN")),"R2",SHA)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_insurance.adjudications SET status='CONFIRMED',confirmed_by=recorded_by,confirmed_at=clock_timestamp(),single_person_allowed=true WHERE id=?",adj),"the stamp of the caller is not used");
  decided("claim_payment_answer_second_person",false);
  store.confirmAdjudication(who(CLERK),key(),adj,c2,3);
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.audit_events WHERE aggregate_id=? AND action='adjudication.one_person_decided'",Integer.class,adj));
  assertEquals("nothing_to_settle",code(()->store.settleClaim(who(CLERK),key(),c2,4,"P",0L)));
 }

 /** The working screen asks the same setting as the drawn registers (V1290): the job that was not chosen is refused, and the job that answered is kept. */
 @Test void theWorkingScreenRecordsTheAnswerOnlyForTheChosenJob(){
  UUID payer=activePayer(true),cov=coverage(payer),el=eligible(cov);
  Actor manager=new Actor(PEER,CELL,FAC,Set.of("m20:read","m20:auth_record")),officer=new Actor(CHECKER,CELL,FAC,Set.of("m20:read","m20:auth_record_officer"));
  UUID first=sentAuth(el),second=sentAuth(el);
  assertEquals("answer_recorder_other_job",code(()->store.recordAuthorizationDecision(officer,key(),first,2,"DENIED","D",SHA,null,null,"NOT_COVERED",null)));
  store.recordAuthorizationDecision(manager,key(),first,2,"DENIED","D",SHA,null,null,"NOT_COVERED",null);
  var reg=new InsuranceRegisterStore(store,new JdbcTemplate(runtimeDs),JsonMapper.builder().build(),false);
  Actor asks=new Actor(ADMIN,CELL,FAC,Set.of("m20:configure")),agrees=new Actor(CLERK,CELL,FAC,Set.of("m20:configure"));
  UUID p=UUID.fromString((String)body(reg.proposeSetting(asks,key(),new InsuranceRegisterStore.SettingProposal(null,"Hospital choice","insurer_answer_recorder",null,"INSURANCE_OFFICER"))).get("proposalId"));
  reg.decideSetting(agrees,key(),p,new InsuranceRegisterStore.SettingDecision(true,null));
  assertEquals("answer_recorder_other_job",code(()->store.recordAuthorizationDecision(manager,key(),second,2,"DENIED","D",SHA,null,null,"NOT_COVERED",null)));
  store.recordAuthorizationDecision(officer,key(),second,2,"APPROVED","A",SHA,100L,null,null,Instant.now().plusSeconds(3600));
  assertEquals("FINANCE_MANAGER",admin.queryForObject("SELECT answered_as FROM medicuria_insurance.authorizations WHERE id=?",String.class,first));
  assertEquals("INSURANCE_OFFICER",admin.queryForObject("SELECT answered_as FROM medicuria_insurance.authorizations WHERE id=?",String.class,second));
  assertEquals("answer_recorder_other_job",code(()->store.closeAuthorization(manager,key(),second,3,"expire")));
  assertEquals("not_yet_expired",code(()->store.closeAuthorization(officer,key(),second,3,"expire")));
 }
 private UUID shared(int patientPercent){return coverage(activePayer(true,new InsuranceStore.PayerTerms(null,null,null,java.math.BigDecimal.valueOf(patientPercent),null,null)));}
 private UUID recorded(UUID claim,String outcome,long approved,UUID by){
  return id(store.recordAdjudication(who(by),key(),claim,3,outcome,approved,"PAID".equals(outcome)?List.of():List.of(Map.of("code","SCAN")),"REMIT-1",SHA));
 }
 /** An answer typed wrongly no longer blocks its claim: it is refused with a reason and kept, and the correct one takes its place (V1320). */
 @Test void aWronglyRecordedAnswerIsRefusedAndTheCorrectOneIsRecorded(){
  UUID enc=UUID.randomUUID(),cov=coverage(activePayer(true)),claim=submittedClaim(cov,enc,approvedAuth(eligible(cov),enc));
  UUID wrong=recorded(claim,"PARTIAL",500,CLERK);
  Actor otherRecorder=new Actor(PEER,CELL,FAC,Set.of("m20:read","m20:adjudicate")),reader=new Actor(PEER,CELL,FAC,Set.of("m20:read"));
  assertEquals("permission_denied",code(()->store.refuseAdjudication(reader,key(),wrong,claim,3,"Wrong amount")));
  assertEquals("permission_denied",code(()->store.refuseAdjudication(otherRecorder,key(),wrong,claim,3,"Wrong amount")));
  assertEquals("reason_required",code(()->store.refuseAdjudication(who(CHECKER),key(),wrong,claim,3," ")));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_insurance.adjudications SET status='REFUSED',refused_by=?,refused_at=clock_timestamp() WHERE id=?",CHECKER,wrong),"a refusal without a reason");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_insurance.adjudications SET status='REFUSED',refused_by=?,refused_at=clock_timestamp(),refusal_reason='x',approved_minor=5000 WHERE id=?",CHECKER,wrong),"the answer itself stays as written");
  UUID once=key();
  assertEquals("REFUSED",body(store.refuseAdjudication(who(CHECKER),once,wrong,claim,3,"Wrong amount")).get("status"));
  assertEquals("REFUSED",body(store.refuseAdjudication(who(CHECKER),once,wrong,claim,3,"Wrong amount")).get("status"));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.audit_events WHERE aggregate_id=? AND action='adjudication.refuse'",Integer.class,wrong));
  assertEquals("invalid_transition",code(()->store.confirmAdjudication(who(CHECKER),key(),wrong,claim,3)));
  assertEquals("SUBMITTED",store.claim(who(CLERK),claim).get("status"));
  // The person who recorded an answer takes their own mistake back without the right to confirm.
  UUID second=recorded(claim,"PARTIAL",600,PEER);
  store.refuseAdjudication(otherRecorder,key(),second,claim,3,"Typed twice");
  store.confirmAdjudication(who(CHECKER),key(),recorded(claim,"PARTIAL",5000,CLERK),claim,3);
  assertEquals(5000L,((Number)store.claim(who(CLERK),claim).get("approved_minor")).longValue());
  assertEquals(3,((List<?>)store.claim(who(CLERK),claim).get("adjudications")).size(),"nothing is deleted");
 }
 /** The patient pays 20 %: the insurer that pays its 16,000 of 20,000 has paid in full, and only that amount is settled. */
 @Test void theInsurersWholePartIsPaidInFull(){
  UUID enc=UUID.randomUUID(),cov=shared(20),claim=submittedClaim(cov,enc,approvedAuth(eligible(cov),enc));
  assertEquals("invalid_adjudication_amount",code(()->recorded(claim,"PAID",15000,CLERK)));
  store.confirmAdjudication(who(CHECKER),key(),recorded(claim,"PAID",16000,CLERK),claim,3);
  assertEquals("SETTLED",body(store.settleClaim(who(CLERK),key(),claim,4,"PAY-1",16000L)).get("status"));
  // The same after an appeal: the refusal is reversed when the insurer's whole part is granted.
  UUID enc2=UUID.randomUUID(),refused=submittedClaim(cov,enc2,approvedAuth(eligible(cov),enc2)),adj=recorded(refused,"DENIED",0,CLERK);
  store.confirmAdjudication(who(CHECKER),key(),adj,refused,3);
  UUID appeal=id(store.submitAppeal(who(CLERK),key(),refused,4,adj,"MEDICAL_NECESSITY",List.of(new Evidence("LETTER-1",SHA))));
  store.recordAppealDecision(who(PEER),key(),appeal,refused,5,"OVERTURNED",16000L,"DEC-1",SHA);
  assertEquals(16000L,((Number)store.claim(who(CLERK),refused).get("approved_minor")).longValue());
 }
 /** Care of December claimed in January: the agreement and the cover are judged on the day of the care. */
 @Test void aClaimMadeAfterTheAgreementAndTheCoverEndedIsJudgedOnTheDayOfTheCare(){
  UUID cov=coverage(activePayer(true)),enc=UUID.randomUUID(),au=approvedAuth(eligible(cov),enc);LocalDate served=LocalDate.now().minusDays(3);
  store.endCoverage(who(CLERK),key(),cov,1,LocalDate.now().minusDays(2));
  InsuranceStore later=new InsuranceStore(new JdbcTemplate(runtimeDs),JsonMapper.builder().build(),new DataSourceTransactionManager(runtimeDs),
   Clock.offset(Clock.systemUTC(),Duration.ofDays(20)),"medicuria_insurance_runtime",ledger,gateway);
  later.closeAuthorization(who(PEER),key(),au,3,"expire");
  List<Evidence> ev=List.of(new Evidence("EV-1",SHA));
  assertEquals("coverage_not_active",code(()->later.prepareClaim(who(CLERK),key(),enc,cov,List.of(au),ev)));
  assertEquals("invalid_service_date",code(()->later.prepareClaim(who(CLERK),key(),enc,cov,List.of(au),ev,LocalDate.now().minusDays(1))),"after the cover ended");
  UUID claim=id(later.prepareClaim(who(CLERK),key(),enc,cov,List.of(au),ev,served));
  assertEquals("PASS",body(later.validateClaim(who(CHECKER),key(),claim,1)).get("outcome"));
  // Without a date of service the agreement must still hold today.
  UUID cov2=coverage(activePayer(true)),enc2=UUID.randomUUID(),au2=approvedAuth(eligible(cov2),enc2);
  UUID undated=id(later.prepareClaim(who(CLERK),key(),enc2,cov2,List.of(au2),ev));
  assertEquals("FAIL",body(later.validateClaim(who(CHECKER),key(),undated,1)).get("outcome"));
 }
 private UUID sentAuth(UUID elig){
  UUID au=id(store.createAuthorization(who(CLERK),key(),elig,UUID.randomUUID(),LocalDate.now(),LocalDate.now().plusDays(1),List.of(new ServiceLine("LOCAL","SCAN",1,100)),"C",SHA,null));
  store.submitAuthorization(who(CLERK),key(),au,1);
  return au;
 }
 @Test void claimVersionsAreRetainedAndSubmittedHistoryIsImmutable(){
  UUID payer=activePayer(true),cov=coverage(payer),enc=UUID.randomUUID();
  UUID claim=id(store.prepareClaim(who(CLERK),key(),enc,cov,List.of(),List.of()));
  assertEquals("duplicate_entry",code(()->store.prepareClaim(who(CLERK),key(),enc,cov,List.of(),List.of())));
  var rev=store.reviseClaim(who(CLERK),key(),claim,1,List.of(),List.of(new Evidence("EV-2",SHA)));
  assertEquals(2L,ver(rev));
  assertEquals(2,((List<?>)store.claim(who(CLERK),claim).get("versions")).size());
  store.validateClaim(who(CHECKER),key(),claim,2); // FAIL (SCAN needs auth) keeps DRAFT
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_insurance.claim_versions SET total_minor=1 WHERE claim_id=?",claim));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_insurance.claim_versions WHERE claim_id=?",claim));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_insurance.claims SET status='SETTLED',version=3,approved_minor=1 WHERE id=?",claim));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_insurance.claims WHERE id=?",claim));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_insurance.audit_events SET action='x'"));
  // submitted claim can no longer be revised or changed
  UUID enc2=UUID.randomUUID();UUID auth=approvedAuth(eligible(cov),enc2);UUID c2=submittedClaim(cov,enc2,auth);
  assertEquals("invalid_transition",code(()->store.reviseClaim(who(CLERK),key(),c2,3,List.of(),List.of())));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_insurance.claims SET total_minor=1,version=4 WHERE id=?",c2));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_insurance.payer_rules SET code='X' WHERE true"));
 }

 @Test void idempotencyStaleVersionTenantIsolationAndRuntimePrivileges(){
  UUID payer=activePayer(true);
  UUID k=key();
  var first=store.createPayer(who(ADMIN),k,"Replay payer");var replay=store.createPayer(who(ADMIN),k,"Replay payer");
  assertEquals(id(first),id(replay));
  assertEquals("idempotency_collision",code(()->store.createPayer(who(ADMIN),k,"Different")));
  assertEquals("idempotency_key_required",code(()->store.createPayer(who(ADMIN),null,"x")));
  assertEquals("stale_version",code(()->store.setPayerStatus(who(CHECKER),key(),payer,1,"SUSPENDED")));
  Actor foreign=new Actor(ADMIN,CELL,UUID.randomUUID(),ALL);
  assertTrue(store.payers(foreign,50).isEmpty());
  UUID cov=coverage(payer),enc=UUID.randomUUID(),auth=approvedAuth(eligible(cov),enc),claim=submittedClaim(cov,enc,auth);
  assertFalse(store.claims(who(ADMIN),null,50).isEmpty());assertNotNull(store.claim(who(ADMIN),claim));assertNotNull(store.authorization(who(ADMIN),auth));
  assertTrue(store.claims(foreign,null,50).isEmpty());assertTrue(store.authorizations(foreign,null,50).isEmpty());
  assertEquals("not_found",code(()->store.claim(foreign,claim)),"a claim of this hospital does not exist for another one");
  assertEquals("not_found",code(()->store.authorization(foreign,auth)));
  assertEquals(0,new JdbcTemplate(runtimeDs).queryForObject("SELECT count(*) FROM medicuria_insurance.payers",Integer.class));
  // V138/V139 (transition reasons, payer term proposals) and V537-V540 (drawn register screens, transitions, cases, steps, setting
  // changes, reminders) added FORCE RLS tables; V1286 added the claim write-off requests, V1289 the insurer shares that wait, V1321 the payments of the register.
  assertEquals(28,admin.queryForObject("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_insurance' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity",Integer.class));
  assertFalse(admin.queryForObject("SELECT has_table_privilege('medicuria_insurance_runtime','medicuria_insurance.claim_versions','UPDATE')",Boolean.class));
  assertFalse(admin.queryForObject("SELECT has_table_privilege('medicuria_insurance_runtime','medicuria_insurance.audit_events','DELETE')",Boolean.class));
  assertFalse(admin.queryForObject("SELECT has_table_privilege('medicuria_insurance_runtime','medicuria_insurance.payers','DELETE')",Boolean.class));
  assertFalse(admin.queryForObject("SELECT has_table_privilege('medicuria_insurance_runtime','medicuria_insurance.claim_shares','DELETE')",Boolean.class));
  // a superuser-style or owner connection is refused by the store
  var owner=ds(System.getenv("MEDICURIA_M20_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M20_TEST_ADMIN_PASSWORD"));
  assertThrows(IllegalStateException.class,()->new InsuranceStore(new JdbcTemplate(owner),JsonMapper.builder().build(),new DataSourceTransactionManager(owner),Clock.systemUTC(),"postgres",ledger,gateway));
  InsuranceStore asOwner=new InsuranceStore(new JdbcTemplate(owner),JsonMapper.builder().build(),new DataSourceTransactionManager(owner),Clock.systemUTC(),"medicuria_insurance_runtime",ledger,gateway);
  assertEquals("db_role_denied",code(()->asOwner.payers(who(ADMIN),5)));
 }

 /** An agreement for SCAN with its own limits: the claim of these tests holds 2 scans, 15000. */
 private UUID agreed(UUID cov,UUID enc,Long amount,Integer units){
  UUID au=id(store.createAuthorization(who(CLERK),key(),eligible(cov),enc,LocalDate.now(),LocalDate.now().plusDays(5),List.of(new ServiceLine("LOCAL","SCAN",2,15000)),"CLIN-1",SHA,Instant.now().plusSeconds(86400)));
  store.submitAuthorization(who(CLERK),key(),au,1);
  store.recordAuthorizationDecision(who(PEER),key(),au,2,"APPROVED","AUTH-REF-1",SHA,amount,units,null,Instant.now().plusSeconds(86400));return au;
 }
 private void overRule(String choice){
  admin.update("INSERT INTO medicuria_insurance.register_setting_changes(id,cell_id,facility_id,setting_key,text_value,reason,proposed_by,command_id,status,decided_by,decided_at) VALUES(?,?,?,'claim_over_agreement',?,'Synthetic decision',?,?,'APPROVED',?,clock_timestamp())",
   UUID.randomUUID(),CELL,FAC,choice,ADMIN,UUID.randomUUID(),CHECKER);
 }
 private static List<?> kinds(Object found){return ((List<?>)found).stream().map(x->((Map<?,?>)x).get("kind")).toList();}
 @Test void aClaimAboveWhatTheInsurerAgreedToIsToldRefusedOrNotComparedAsTheHospitalChose(){
  UUID cov=coverage(activePayer(true)),enc=UUID.randomUUID();
  UUID low=id(store.prepareClaim(who(CLERK),key(),enc,cov,List.of(agreed(cov,enc,9000L,1)),List.of(new Evidence("EV-1",SHA))));
  overRule("REFUSE");
  var no=body(store.validateClaim(who(CHECKER),key(),low,1));
  assertEquals("FAIL",no.get("outcome"));assertEquals(List.of("OVER_AGREED_AMOUNT","OVER_AGREED_QUANTITY"),kinds(no.get("findings")));
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_insurance.claim_validations(id,cell_id,facility_id,claim_id,claim_version,outcome,findings,validator_id,over_agreement) VALUES(?,?,?,?,1,'PASS','[]',?,true)",
   UUID.randomUUID(),CELL,FAC,low,CHECKER),"the database follows the same choice");
  overRule("WARN");
  var told=body(store.validateClaim(who(CHECKER),key(),low,1));
  assertEquals("PASS",told.get("outcome"));assertEquals(List.of(),told.get("findings"));assertEquals(List.of("OVER_AGREED_AMOUNT","OVER_AGREED_QUANTITY"),kinds(told.get("warnings")));
  assertEquals(15000L,((Number)((Map<?,?>)((List<?>)told.get("warnings")).getFirst()).get("claimed")).longValue());
  overRule("OFF");UUID enc2=UUID.randomUUID();
  UUID other=id(store.prepareClaim(who(CLERK),key(),enc2,cov,List.of(agreed(cov,enc2,9000L,1)),List.of(new Evidence("EV-1",SHA))));
  assertEquals(List.of(),body(store.validateClaim(who(CHECKER),key(),other,1)).get("warnings"));
  // Exactly what was agreed is not above it.
  overRule("REFUSE");UUID enc3=UUID.randomUUID();
  UUID exact=id(store.prepareClaim(who(CLERK),key(),enc3,cov,List.of(agreed(cov,enc3,15000L,2)),List.of(new Evidence("EV-1",SHA))));
  assertEquals("PASS",body(store.validateClaim(who(CHECKER),key(),exact,1)).get("outcome"));
 }
 @Test void aRetryWithAnotherBankReferenceIsToldWhatHappened(){
  UUID cov=coverage(activePayer(true)),enc=UUID.randomUUID(),claim=submittedClaim(cov,enc,approvedAuth(eligible(cov),enc));
  adjudicatedClaim(claim,"PAID",20000);
  var knows=newStore(new BillingLedgerPort(){
   @Override public EncounterCharges chargesForEncounter(UUID c,UUID f,UUID e){return ledger.chargesForEncounter(c,f,e);}
   @Override public String postPayerSettlement(UUID c,UUID f,UUID x,long a,String cur,String ref,UUID cmd){if("FIRST".equals(ref))return "LEDGER-1";throw new Problem("billing_ledger_rejected:idempotency_collision");}
  },gateway);
  assertEquals("payment_already_in_billing",code(()->knows.settleClaim(who(CLERK),key(),claim,4,"SECOND",20000L)));
  assertEquals("SETTLED",body(knows.settleClaim(who(CLERK),key(),claim,4,"FIRST",20000L)).get("status"),"the first reference finishes it");
 }
 @Test void concurrentSettlementPostsToTheLedgerExactlyOnce()throws Exception{
  UUID payer=activePayer(true),cov=coverage(payer),enc=UUID.randomUUID();
  UUID claim=submittedClaim(cov,enc,approvedAuth(eligible(cov),enc));
  adjudicatedClaim(claim,"PAID",20000);
  ExecutorService pool=Executors.newFixedThreadPool(4);
  List<Future<String>> results=new ArrayList<>();
  for(int i=0;i<4;i++)results.add(pool.submit(()->{
   try{store.settleClaim(who(CLERK),key(),claim,4,"PAY-"+UUID.randomUUID(),20000L);return "ok";}
   catch(Problem p){return p.code;}
  }));
  int ok=0;for(var f:results)if("ok".equals(f.get(10,TimeUnit.SECONDS)))ok++;
  pool.shutdown();
  assertEquals(1,ok);assertEquals(1,postings.get());
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.settlements",Integer.class));
  assertEquals("SETTLED",admin.queryForObject("SELECT status FROM medicuria_insurance.claims WHERE id=?",String.class,claim));
 }

 @Test void authorizationExpiryIsDecidedByTheClockAndBlocksClaimValidation()throws Exception{
  UUID payer=activePayer(true),cov=coverage(payer),enc=UUID.randomUUID();
  UUID el=eligible(cov);
  UUID au=id(store.createAuthorization(who(CLERK),key(),el,enc,LocalDate.now(),LocalDate.now().plusDays(1),List.of(new ServiceLine("LOCAL","SCAN",2,15000)),"C",SHA,Instant.now().minusSeconds(60)));
  store.submitAuthorization(who(CLERK),key(),au,1);
  assertTrue((Boolean)store.authorizations(who(CLERK),"SUBMITTED",10).get(0).get("overdue"));
  store.recordAuthorizationDecision(who(PEER),key(),au,2,"APPROVED","A",SHA,15000L,null,null,Instant.now().plusMillis(2500));
  assertEquals("not_yet_expired",code(()->store.closeAuthorization(who(PEER),key(),au,3,"expire")));
  Thread.sleep(2800);
  UUID claim=id(store.prepareClaim(who(CLERK),key(),enc,cov,List.of(au),List.of()));
  var res=store.validateClaim(who(CHECKER),key(),claim,1);
  assertEquals("FAIL",body(res).get("outcome"));
  store.closeAuthorization(who(PEER),key(),au,3,"expire");
  assertEquals("EXPIRED",store.authorization(who(CLERK),au).get("status"));
  assertEquals("invalid_transition",code(()->store.closeAuthorization(who(CLERK),key(),au,4,"cancel")));
 }

 @Test void payerTermsAreKeptAndFrozenAndOnlyAnIndependentPersonRefusesAProposal(){
  UUID key=key();
  var terms=new PayerTerms("CNPS","Salaried","Consultation, laboratory",new java.math.BigDecimal("20.00"),90,"Cosmetic surgery");
  UUID payer=id(store.createPayer(who(ADMIN),key,"Terms Payer",terms));
  assertEquals(payer,id(store.createPayer(who(ADMIN),key,"Terms Payer",terms)),"a retry with the same key makes no duplicate");
  Map<String,Object> row=admin.queryForMap("SELECT payer_code,claim_days,patient_share_percent FROM medicuria_insurance.payers WHERE id=?",payer);
  assertEquals("CNPS",row.get("payer_code"));assertEquals(90,((Number)row.get("claim_days")).intValue());
  assertEquals(0,new java.math.BigDecimal("20.00").compareTo((java.math.BigDecimal)row.get("patient_share_percent")));
  assertEquals("invalid_percent",code(()->store.createPayer(who(ADMIN),key(),"Bad",new PayerTerms(null,null,null,new java.math.BigDecimal("101"),null,null))));
  assertEquals("invalid_days",code(()->store.createPayer(who(ADMIN),key(),"Bad",new PayerTerms(null,null,null,null,0,null))));
  assertEquals("independent_checker_required",code(()->store.refusePayer(who(ADMIN),key(),payer,1,"Not contracted")),"nobody refuses their own proposal");
  assertEquals("reason_required",code(()->store.refusePayer(who(CHECKER),key(),payer,1," ")));
  store.refusePayer(who(CHECKER),key(),payer,1,"Not contracted");
  assertEquals("REFUSED",admin.queryForObject("SELECT status FROM medicuria_insurance.payers WHERE id=?",String.class,payer));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.audit_events WHERE aggregate_id=? AND action='payer.refused'",Integer.class,payer));
  assertEquals("invalid_transition",code(()->store.setPayerStatus(who(CHECKER),key(),payer,2,"ACTIVE")),"refused is final");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_insurance.payers SET plan_name='x',version=version+1 WHERE id=?",payer),"terms are frozen");
 }

 @Test void proposedRulesNeedASecondPersonAndReasonsAndCardAreKept(){
  UUID payer=id(store.createPayer(who(ADMIN),key(),"Review Payer"));
  UUID rule=id(store.addRule(who(ADMIN),key(),payer,"CODE","LOCAL","CONSULT",null,null));
  assertEquals("PROPOSED",admin.queryForObject("SELECT review_status FROM medicuria_insurance.payer_rules WHERE id=?",String.class,rule));
  assertEquals("independent_checker_required",code(()->store.reviewRule(who(ADMIN),key(),rule,"APPROVED",null)),"nobody approves their own rule");
  assertEquals("reason_required",code(()->store.reviewRule(who(CHECKER),key(),rule,"REFUSED",null)));
  store.reviewRule(who(CHECKER),key(),rule,"APPROVED",null);
  assertEquals("invalid_transition",code(()->store.reviewRule(who(CHECKER),key(),rule,"REFUSED","late")));
  UUID scan=id(store.addRule(who(ADMIN),key(),payer,"CODE","LOCAL","SCAN",null,null));
  store.reviewRule(who(CHECKER),key(),scan,"REFUSED","Not in the contract");
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.transition_reasons WHERE aggregate_id=? AND reason='Not in the contract'",Integer.class,payer));
  store.addRule(who(ADMIN),key(),payer,"CODE","CURRENCY",CUR,null,null);
  store.setPayerStatus(who(CHECKER),key(),payer,1,"ACTIVE");
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.payer_rules WHERE payer_id=? AND review_status='PROPOSED'",Integer.class,payer),"activation approves what is still proposed");
  store.setPayerStatus(who(CHECKER),key(),payer,2,"SUSPENDED","Contract paused");
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.transition_reasons WHERE aggregate_id=? AND reason='Contract paused'",Integer.class,payer));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_insurance.transition_reasons SET reason='x'"),"reasons are append-only");
 }

 @Test void payerTermsChangeOnlyThroughAnApprovedProposalBySomeoneElse(){
  UUID payer=activePayer(true);
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_insurance.payers SET claim_days=30,version=version+1 WHERE id=?",payer),"no direct change of terms");
  UUID prop=id(store.proposeTerms(who(ADMIN),key(),payer,new java.math.BigDecimal("10"),60,"Scans","New contract"));
  assertEquals("duplicate_entry",code(()->store.proposeTerms(who(ADMIN),key(),payer,null,30,null,"Again")),"one open proposal per payer");
  assertEquals("independent_checker_required",code(()->store.decideTerms(who(ADMIN),key(),prop,"APPROVED",null)));
  store.decideTerms(who(CHECKER),key(),prop,"APPROVED",null);
  assertEquals(60,admin.queryForObject("SELECT claim_days FROM medicuria_insurance.payers WHERE id=?",Integer.class,payer));
  assertEquals("invalid_transition",code(()->store.decideTerms(who(CHECKER),key(),prop,"REFUSED","late")));
 }
 /** A register setting as two people decided it. */
 private void decided(String setting,boolean value){
  admin.update("INSERT INTO medicuria_insurance.register_setting_changes(id,cell_id,facility_id,setting_key,value,reason,proposed_by,command_id,status,decided_by,decided_at) VALUES(?,?,?,?,?,'Synthetic decision',?,?,'APPROVED',?,clock_timestamp())",
   UUID.randomUUID(),CELL,FAC,setting,value,ADMIN,UUID.randomUUID(),CHECKER);
 }
 /** One person may take both steps only when the hospital says so (V1301); each step has its own setting, and the database checks the same. */
 @Test void onePersonDoesBothStepsOnlyWhenTheHospitalSaysSo(){
  UUID payer=id(store.createPayer(who(ADMIN),key(),"One Officer"));
  store.addRule(who(ADMIN),key(),payer,"CODE","LOCAL","CONSULT",null,null);store.addRule(who(ADMIN),key(),payer,"CODE","CURRENCY",CUR,null,null);
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_insurance.payers SET status='ACTIVE',version=version+1,activated_by=created_by,single_person_allowed=true WHERE id=?",payer),"the stamp of the caller is not used");
  assertEquals("independent_checker_required",code(()->store.setPayerStatus(who(ADMIN),key(),payer,1,"ACTIVE")));
  decided("register_single_person_allowed",true);
  assertEquals("independent_checker_required",code(()->store.setPayerStatus(who(ADMIN),key(),payer,1,"ACTIVE")),"the setting of the drawn registers opens nothing here");
  decided("insurer_setup_second_person",false);
  store.setPayerStatus(who(ADMIN),key(),payer,1,"ACTIVE");
  assertEquals(Boolean.TRUE,admin.queryForObject("SELECT single_person_allowed FROM medicuria_insurance.payers WHERE id=?",Boolean.class,payer));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.payer_rules WHERE payer_id=? AND review_status='PROPOSED'",Integer.class,payer));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.audit_events WHERE aggregate_id=? AND action='payer.one_person_decided'",Integer.class,payer));
  store.decideTerms(who(ADMIN),key(),id(store.proposeTerms(who(ADMIN),key(),payer,new java.math.BigDecimal("10"),60,"Scans","New contract")),"APPROVED",null);
  decided("insurer_setup_second_person",true);
  store.setPayerStatus(who(ADMIN),key(),payer,3,"SUSPENDED");
  assertEquals("independent_checker_required",code(()->store.setPayerStatus(who(ADMIN),key(),payer,4,"ACTIVE")),"a new decision follows the setting of its own day");
 }
 /** The officer checks the claim they prepared only after the hospital decided so. */
 @Test void theOfficerChecksTheirOwnClaimOnlyWhenTheHospitalDecidedSo(){
  UUID cov=coverage(activePayer(true)),enc=UUID.randomUUID(),claim=id(store.prepareClaim(who(CLERK),key(),enc,cov,List.of(),List.of()));
  assertEquals("independent_checker_required",code(()->store.validateClaim(who(CLERK),key(),claim,1)),"as shipped another person checks");
  decided("claim_check_second_person",false);
  assertEquals("FAIL",body(store.validateClaim(who(CLERK),key(),claim,1)).get("outcome"),"checked, and refused only for the missing agreement");
 }
 /** What insurance answers before a patient record is closed by a merge: numbers only, for one narrow right. */
 @Test void aMergeCheckCountsCoversAndOpenClaims(){
  coverage(activePayer(true));
  var api=new MergeCheckApi(store,new JdbcTemplate(runtimeDs),Clock.systemUTC());
  assertEquals(Map.of("COVER",1L,"CLAIM",0L),api.counts(new Actor(CLERK,CELL,FAC,Set.of(MergeCheckApi.RIGHT)),PATIENT));
  assertEquals(Map.of("COVER",0L,"CLAIM",0L),api.counts(new Actor(CLERK,CELL,FAC,Set.of(MergeCheckApi.RIGHT)),UUID.randomUUID()));
  assertEquals("permission_denied",code(()->api.counts(new Actor(CLERK,CELL,FAC,Set.of("m20:read")),PATIENT)));
 }
 /** Finance audit F10: the claims list is read in parts, each claim once, in one order; the first rows are those of the call without a part. */
 @Test void claimsAreReadInPartsEachOnce(){
  UUID cov=coverage(activePayer(true));
  for(int i=0;i<3;i++)id(store.prepareClaim(who(CLERK),key(),UUID.randomUUID(),cov,List.of(),List.of()));
  var all=store.claims(who(CLERK),null,100);assertEquals(3,all.size());
  var first=store.claims(who(CLERK),null,2,0);var next=store.claims(who(CLERK),null,2,2);
  assertEquals(2,first.size());assertEquals(1,next.size());
  assertEquals(all.stream().map(c->c.get("id")).toList(),java.util.stream.Stream.concat(first.stream(),next.stream()).map(c->c.get("id")).toList());
  assertEquals(0,store.claims(who(CLERK),null,2,3).size(),"past the end there is nothing");
  assertEquals(2,store.claims(who(CLERK),"DRAFT",2,-5).size(),"a part before the first row is the first rows");
  assertEquals(3,store.claims(who(CLERK),PATIENT,null,100,0).size());assertEquals(3,store.claims(who(CLERK),PATIENT,"DRAFT",100,0).size());
  assertEquals(0,store.claims(who(CLERK),PATIENT,"SETTLED",100,0).size());
  assertEquals(0,store.claims(who(CLERK),UUID.randomUUID(),null,100,0).size(),"another patient's claims are not among them");
 }
}
