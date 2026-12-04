package org.medicuria.programmes;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.Statement;
import java.time.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.medicuria.programmes.Db.Reply;
import org.medicuria.programmes.Domain.*;
import org.medicuria.programmes.Indicators.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Indicator definitions (MAL-F-P01, UHC-F-P12, FIN-F-P13) and the M19 expenditure feed on real PostgreSQL 18.6 with the restricted runtime role and
 * forced RLS. Opt-in: MEDICURIA_PROGRAMMES_PG_TEST=1. Every definition, code and amount here is SYNTHETIC and approves nothing for a hospital.
 */
class IndicatorsPgIntegrationTest {
 static final String R="medicuria_programmes_runtime",PW="programmes-ci-only",T="medicuria_programmes.";
 static class MutableClock extends Clock{volatile Instant now=Instant.parse("2026-11-30T10:00:00Z");public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}public Instant instant(){return now;}}
 MutableClock clock;Db db;Care care;Indicators ind;JdbcTemplate admin;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 Actor maker,checker,coverageOnly,otherFacility;
 volatile LedgerReads.Ledger ledger;final AtomicInteger ledgerCalls=new AtomicInteger();

 @BeforeAll static void env(){assumeTrue("1".equals(System.getenv("MEDICURIA_PROGRAMMES_PG_TEST")),"set MEDICURIA_PROGRAMMES_PG_TEST=1 with disposable PostgreSQL 18");}
 @BeforeEach void setUp()throws Exception{
  String url=System.getenv("MEDICURIA_PROGRAMMES_TEST_JDBC_URL");
  var ads=new DriverManagerDataSource(url,System.getenv("MEDICURIA_PROGRAMMES_TEST_ADMIN_USER"),System.getenv("MEDICURIA_PROGRAMMES_TEST_ADMIN_PASSWORD"));admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+R+"') THEN CREATE ROLE "+R+" LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+PW+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_programmes_fence CASCADE");admin.execute("DROP SCHEMA IF EXISTS medicuria_programmes CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){for(Path f:files.sorted().toList())s.execute(Files.readString(f));}
  var rds=new DriverManagerDataSource(url,R,PW);
  clock=new MutableClock();db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),clock,R);
  care=new Care(db,null,null,null);
  ind=new Indicators(db,care,a->{ledgerCalls.incrementAndGet();return ledger;});
  maker=new Actor(UUID.randomUUID(),cell,facility,Perm.ALL);checker=new Actor(UUID.randomUUID(),cell,facility,Perm.ALL);
  coverageOnly=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.COVERAGE_READ,Perm.COVERAGE_COMMAND));
  otherFacility=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Perm.ALL);
 }
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> b(Reply r){return (Map<String,Object>)r.body();}
 @SuppressWarnings("unchecked") static List<Map<String,Object>> items(Map<String,Object> m){return (List<Map<String,Object>>)m.get("items");}
 static UUID id(Map<String,Object> m){return UUID.fromString(String.valueOf(m.get("id")));}
 static long v(Map<String,Object> m){return ((Number)m.get("version")).longValue();}
 static String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation e){return e.code();}}
 long count(String sql,Object...a){return admin.queryForObject(sql,Long.class,a);}
 static DefinitionRequest def(String page,String key,String unit,String num,String numFilter,String den,int minCell){
  return new DefinitionRequest(page,key,"Synthetic indicator "+key,"Indicateur synthetique "+key,unit,num,numFilter,den,null,minCell,"G2-SYN-1","Synthetic definition");
 }
 Map<String,Object> active(DefinitionRequest q){
  var d=b(ind.propose(maker,k(),q));
  return b(ind.decide(checker,k(),id(d),new DefinitionDecision(v(d),true,"Synthetic approval")));
 }
 void crosswalk(String... codes){
  var l=b(care.proposeCodeList(maker,k(),new Care.CodeListRequest("FIN","SHA_CROSSWALK",List.of(codes),"G4-SYN-1","Synthetic crosswalk")));
  care.decideCodeList(checker,k(),id(l),new Care.CodeListDecision(v(l),true,"Synthetic approval"));
 }

 @Test void nothingShipsAndEveryPageSaysWhyThereIsNoNumber(){
  for(String page:List.of("MAL-F-P01","UHC-F-P12","FIN-F-P13")){
   var d=ind.definitions(maker,page);
   assertEquals(List.of(),d.get("items"));assertEquals(false,d.get("configured"));assertEquals("G2",d.get("blockedBy"));
  }
  assertEquals(0L,count("SELECT count(*) FROM "+T+"indicator_definitions"));
  assertEquals("G2",care.overview(maker).get("indicatorsBlockedBy"));
 }
 @Test void aDefinitionNeedsASecondPersonAndOnlyOneIsInForce(){
  var d=b(ind.propose(maker,k(),def("MAL-F-P01","mal.cases","COUNT","CASES_RECORDED",null,null,5)));
  assertEquals("DRAFT",d.get("status"));assertEquals(64,String.valueOf(d.get("definitionHash")).trim().length());
  assertEquals("draft_exists",code(()->ind.propose(maker,k(),def("MAL-F-P01","mal.cases","COUNT","CASES_CONFIRMED",null,null,5))));
  assertEquals("second_person_required",code(()->ind.decide(maker,k(),id(d),new DefinitionDecision(v(d),true,"Synthetic approval"))));
  assertEquals("stale_version",code(()->ind.decide(checker,k(),id(d),new DefinitionDecision(v(d)+1,true,"Synthetic approval"))));
  var first=b(ind.decide(checker,k(),id(d),new DefinitionDecision(v(d),true,"Synthetic approval")));
  assertEquals("ACTIVE",first.get("status"));assertEquals(checker.id(),first.get("approvedBy"));
  assertNull(care.overview(maker).get("indicatorsBlockedBy"),"an ACTIVE definition unblocks the page");
  var second=active(def("MAL-F-P01","mal.cases","COUNT","CASES_CONFIRMED",null,null,10));
  assertEquals(2,((Number)second.get("revision")).intValue());
  assertEquals("RETIRED",admin.queryForObject("SELECT status FROM "+T+"indicator_definitions WHERE id=?",String.class,id(first)));
  assertEquals(1L,count("SELECT count(*) FROM "+T+"indicator_definitions WHERE status='ACTIVE'"));
  // audit and outbox in the same transaction as every state change
  assertEquals(5L,count("SELECT count(*) FROM "+T+"audit_events a JOIN "+T+"outbox o USING(event_id) WHERE a.aggregate_type='INDICATOR_DEFINITION'"));
  var retired=b(ind.retire(checker,k(),id(second),new DefinitionDecision(v(second),null,"Synthetic withdrawal")));
  assertEquals("RETIRED",retired.get("status"));
  assertEquals("G2",ind.definitions(maker,"MAL-F-P01").get("blockedBy"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+T+"indicator_definitions SET numerator_basis='CASES_NOTIFIED' WHERE id=?",id(second)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+T+"indicator_definitions SET status='ACTIVE',version=version+1 WHERE id=?",id(second)));
 }
 @Test void aRejectedDraftNeverCounts(){
  var d=b(ind.propose(maker,k(),def("UHC-F-P12","uhc.requests","COUNT","APPLICATIONS","ENROLMENT",null,5)));
  var r=b(ind.decide(checker,k(),id(d),new DefinitionDecision(v(d),false,"Synthetic rejection")));
  assertEquals("REJECTED",r.get("status"));assertNull(r.get("approvedBy"));
  assertEquals(false,ind.definitions(maker,"UHC-F-P12").get("configured"));
 }
 @Test void onlyTheVocabularyOfThePageIsAccepted(){
  assertEquals("invalid_field",code(()->ind.propose(maker,k(),def("UHC-F-P12","x.y","COUNT","CASES_RECORDED",null,null,5))),"a malaria basis on the coverage page");
  assertEquals("invalid_field",code(()->ind.propose(maker,k(),def("FIN-F-P13","x.y","COUNT","EXPENDITURE",null,null,1))),"an amount is not a count");
  assertEquals("invalid_field",code(()->ind.propose(maker,k(),def("MAL-F-P01","x.y","PERCENT","CASES_CONFIRMED",null,null,5))),"a percentage needs a denominator");
  assertEquals("invalid_field",code(()->ind.propose(maker,k(),def("MAL-F-P01","x.y","COUNT","CASES_CONFIRMED",null,"CASES_RECORDED",5))),"a count has no denominator");
  assertEquals("invalid_field",code(()->ind.propose(maker,k(),def("MAL-F-P01","x.y","COUNT","REPORTS_EXPECTED","SYN-COND",null,5))),"this basis takes no filter");
  assertEquals("invalid_field",code(()->ind.propose(maker,k(),def("UHC-F-P12","x.y","COUNT","APPLICATIONS","OTHER",null,5))),"not an application kind");
  assertEquals("invalid_field",code(()->ind.propose(maker,k(),def("MAL-F-P01","X.Y","COUNT","CASES_RECORDED",null,null,5))),"key shape");
  assertEquals("invalid_field",code(()->ind.propose(maker,k(),def("MAL-F-P01","x.y","COUNT","CASES_RECORDED",null,null,0))),"min cell");
  assertEquals("NO_ERROR",code(()->ind.propose(maker,k(),def("MAL-F-P01","mal.confirmed_share","PERCENT","CASES_CONFIRMED","SYN-COND","CASES_RECORDED",5))));
  assertEquals("NO_ERROR",code(()->ind.propose(maker,k(),def("FIN-F-P13","fin.paid_share","PERCENT","PAID_AMOUNT",null,"CLAIMED_AMOUNT",1))));
 }
 @Test void permissionsFollowThePageAndRlsKeepsFacilitiesApart(){
  assertEquals("permission_denied",code(()->ind.definitions(coverageOnly,"FIN-F-P13")));
  assertEquals("permission_denied",code(()->ind.propose(coverageOnly,k(),def("MAL-F-P01","mal.cases","COUNT","CASES_RECORDED",null,null,5))));
  var mine=b(ind.propose(coverageOnly,k(),def("UHC-F-P12","uhc.requests","COUNT","APPLICATIONS",null,null,5)));
  assertEquals("permission_denied",code(()->ind.decide(coverageOnly,k(),id(mine),new DefinitionDecision(v(mine),true,"Synthetic approval"))));
  active(def("UHC-F-P12","uhc.lines","COUNT","CLAIM_LINES",null,null,5));
  assertEquals(List.of(),items(ind.definitions(otherFacility,"UHC-F-P12")));
  assertEquals("not_found",code(()->ind.decide(otherFacility,k(),id(mine),new DefinitionDecision(v(mine),true,"Synthetic approval"))));
 }
 @Test void theProgrammeHashIsTheOneM28Recomputes(){
  // Golden value shared with ProgrammeIndicatorPgIntegrationTest in analytics-core: both services must hash the same canonical text.
  var d=Indicators.shape(new DefinitionRequest("MAL-F-P01","mal.confirmed_share","Confirmed share","Part confirmee","PERCENT","CASES_CONFIRMED","SYN-COND","CASES_RECORDED",null,5,"G2-SYN-1","Synthetic"));
  assertEquals(GOLDEN,Indicators.hash(d));
 }
 static final String GOLDEN="19f44438f32afa9a142a73223056a07c78055c00c5f2eb27f00190ccfb7a1729";

 // ---------------------------------------------------------------- FIN-F-P13 expenditure feed from the M19 read
 static LedgerReads.Ledger ledger(String... currencies){
  return new LedgerReads.Ledger(List.of(new LedgerReads.Account("6100","EXPENSE",50_000,1_000),new LedgerReads.Account("6200","EXPENSE",20_000,0),
   new LedgerReads.Account("4000","REVENUE",0,90_000),new LedgerReads.Account("1000","ASSET",90_000,0)),List.of(currencies));
 }
 @Test void theFeedNeedsAnApprovedCrosswalkAndAnAnsweringLedger(){
  ledger=ledger("XAF");
  assertEquals("code_list_not_approved",code(()->ind.recordFeed(maker,k(),new FeedRequest("Synthetic month end"))));
  assertEquals(0,ledgerCalls.get(),"M19 is not asked before the crosswalk is approved");
  crosswalk("6100|HC.1.1");
  ledger=null;
  assertEquals("owner_unavailable",code(()->ind.recordFeed(maker,k(),new FeedRequest("Synthetic month end"))));
  ledger=ledger("XAF","EUR");
  assertEquals("ledger_currency_ambiguous",code(()->ind.recordFeed(maker,k(),new FeedRequest("Synthetic month end"))));
  ledger=ledger();
  assertEquals("ledger_currency_ambiguous",code(()->ind.recordFeed(maker,k(),new FeedRequest("Synthetic month end"))));
  assertEquals("permission_denied",code(()->ind.recordFeed(coverageOnly,k(),new FeedRequest("Synthetic month end"))));
  assertEquals(0L,count("SELECT count(*) FROM "+T+"expenditure_feeds"));
 }
 @SuppressWarnings("unchecked")
 @Test void expenseAccountsAreCopiedMappedAndUnmappedOnesAreNamed(){
  crosswalk("6100|HC.1.1");ledger=ledger("XAF");
  UUID key=k();
  var f=b(ind.recordFeed(maker,key,new FeedRequest("Synthetic month end")));
  assertEquals("XAF",f.get("currency"));assertEquals(49_000L,((Number)f.get("mappedMinor")).longValue());assertEquals(20_000L,((Number)f.get("unmappedMinor")).longValue());
  assertEquals(List.of("6200"),f.get("unmappedAccounts"));assertEquals(2,((Number)f.get("lineCount")).intValue(),"revenue and asset accounts are not expenditure");
  var lines=(List<Map<String,Object>>)f.get("lines");
  assertEquals("HC.1.1",lines.get(0).get("shaFunction"));assertNull(lines.get(1).get("shaFunction"));
  assertEquals(String.valueOf(f.get("id")),String.valueOf(b(ind.recordFeed(maker,key,new FeedRequest("Synthetic month end"))).get("id")),"a replay returns the same feed");
  assertEquals(1L,count("SELECT count(*) FROM "+T+"expenditure_feeds"));
  assertEquals(1L,count("SELECT count(*) FROM "+T+"audit_events a JOIN "+T+"outbox o USING(event_id) WHERE a.aggregate_type='EXPENDITURE_FEED'"));
  assertEquals(1,items(ind.feeds(maker)).size());assertEquals(List.of(),items(ind.feeds(otherFacility)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+T+"expenditure_lines SET net_minor=0"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM "+T+"expenditure_feeds"));
 }
 @Test void theRuntimeRoleCannotRewriteHistory(){
  var d=active(def("FIN-F-P13","fin.spend","AMOUNT","EXPENDITURE",null,null,1));
  var rt=new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_PROGRAMMES_TEST_JDBC_URL"),R,PW));
  assertThrows(DataAccessException.class,()->rt.update("DELETE FROM "+T+"indicator_definitions WHERE id=?",id(d)));
 }
}
