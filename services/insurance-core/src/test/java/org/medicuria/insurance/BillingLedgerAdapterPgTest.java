package org.medicuria.insurance;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.insurance.InsuranceApplication.*;
import static org.medicuria.insurance.InsuranceStore.*;

/**
 * M20 on real PostgreSQL wired to the HTTP ledger adapter (against a local fake M19), and the unconfigured default.
 * All payer rules/codes are SYNTHETIC rows inserted here.
 */
class BillingLedgerAdapterPgTest{
 private static final UUID CELL=UUID.fromString("20500000-0000-4000-8000-000000000001"),FAC=UUID.fromString("20500000-0000-4000-8000-000000000002"),
  ADMIN=UUID.fromString("20500000-0000-4000-8000-0000000000a1"),CHECKER=UUID.fromString("20500000-0000-4000-8000-0000000000a2"),
  CLERK=UUID.fromString("20500000-0000-4000-8000-0000000000a3"),PEER=UUID.fromString("20500000-0000-4000-8000-0000000000a4"),
  PATIENT=UUID.fromString("20500000-0000-4000-8000-0000000000b1");
 private static final String SHA="b".repeat(64);
 private DriverManagerDataSource runtimeDs;private JdbcTemplate admin;private FakeLedger ledger;
 private static UUID key(){return UUID.randomUUID();}
 private Actor who(UUID id){return new Actor(id,CELL,FAC,PERMISSIONS);}
 @SuppressWarnings("unchecked") private static Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 private static UUID id(Reply r){return UUID.fromString((String)body(r).get("id"));}
 private DriverManagerDataSource ds(String u,String p){return new DriverManagerDataSource(System.getenv("MEDICURIA_M20_TEST_JDBC_URL"),u,p);}
 private InsuranceStore store(BillingLedgerPort l){
  return new InsuranceStore(new JdbcTemplate(runtimeDs),JsonMapper.builder().build(),new DataSourceTransactionManager(runtimeDs),Clock.systemUTC(),"medicuria_insurance_runtime",l,(kind,payer,agg,sha,cmd)->"RECEIPT-"+cmd);
 }
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M20_PG_TEST")));
  var adminDb=ds(System.getenv("MEDICURIA_M20_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M20_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_insurance_runtime') THEN CREATE ROLE medicuria_insurance_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm20-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_insurance CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt((Path p)->Integer.parseInt(p.getFileName().toString().replaceAll("^V(\\d+)__.*$","$1")))).toList())s.execute(Files.readString(f));
  }
  runtimeDs=ds("medicuria_insurance_runtime","m20-ci-only");
  ledger=new FakeLedger();
 }
 @AfterEach void down(){if(ledger!=null)ledger.close();}
 private UUID payerAndCoverage(InsuranceStore st){
  UUID payer=id(st.createPayer(who(ADMIN),key(),"Synthetic Payer"));
  for(String c:List.of("CONSULT","SCAN"))st.addRule(who(ADMIN),key(),payer,"CODE","LOCAL",c,null,null);
  st.addRule(who(ADMIN),key(),payer,"CODE","CURRENCY","XTS",null,null);
  st.setPayerStatus(who(CHECKER),key(),payer,1,"ACTIVE");
  return id(st.createCoverage(who(CLERK),key(),PATIENT,payer,"POL","MEM",null,LocalDate.now().minusDays(30),null));
 }
 private static String code(Runnable r){return assertThrows(Problem.class,r::run).code;}
 @Test void claimIsPreparedFromTheHttpLedgerAndSettledThroughItOnce(){
  UUID enc=UUID.randomUUID();
  var st=store(new HttpBillingLedgerAdapter(ledger.url(),()->"svc",Duration.ofSeconds(3)));
  UUID cov=payerAndCoverage(st);
  ledger.body=FakeLedger.charges(enc);
  UUID claim=id(st.prepareClaim(who(CLERK),key(),enc,cov,List.of(),List.of(new Evidence("EV-1",SHA))));
  assertEquals(20000L,((Number)st.claim(who(CLERK),claim).get("total_minor")).longValue());
  st.validateClaim(who(CHECKER),key(),claim,1);st.submitClaim(who(PEER),key(),claim,2);
  UUID adj=id(st.recordAdjudication(who(CLERK),key(),claim,3,"PAID",20000L,List.of(),"REMIT",SHA));
  st.confirmAdjudication(who(CHECKER),key(),adj,claim,3);
  ledger.body=null;
  assertEquals("SETTLED",body(st.settleClaim(who(CLERK),key(),claim,4,"PAY-1",20000L)).get("status"));
  var posts=ledger.seen.stream().filter(s->s.method().equals("POST")).toList();
  assertEquals(1,posts.size());
  assertEquals("/api/v1/operations/M19/billing/ledger/claims/"+claim+"/settlements",posts.get(0).path());
  assertEquals("Bearer svc",posts.get(0).auth());
 }
 @Test void ledgerOutageAndRejectionLeaveNoClaim(){
  UUID enc=UUID.randomUUID();
  var st=store(new HttpBillingLedgerAdapter(ledger.url(),()->"svc",Duration.ofSeconds(3)));
  UUID cov=payerAndCoverage(st);
  ledger.status=503;
  assertEquals("billing_ledger_unavailable",code(()->st.prepareClaim(who(CLERK),key(),enc,cov,List.of(),List.of())));
  ledger.status=422;ledger.body="{\"error\":\"code_system_not_configured:CONSULT\"}";
  assertEquals("billing_ledger_rejected:code_system_not_configured:CONSULT",code(()->st.prepareClaim(who(CLERK),key(),enc,cov,List.of(),List.of())));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.claims",Integer.class));
 }
 @Test void unconfiguredDefaultRefusesAndNeverCallsOut(){
  UUID enc=UUID.randomUUID();
  BillingLedgerPort[] port=new BillingLedgerPort[1];
  new ApplicationContextRunner().withUserConfiguration(BillingLedgerConfig.class).run(c->port[0]=c.getBean(BillingLedgerPort.class));
  assertInstanceOf(BillingLedgerPort.Unavailable.class,port[0]);
  var st=store(port[0]);
  UUID cov=payerAndCoverage(st);
  assertEquals("billing_ledger_unavailable",code(()->st.prepareClaim(who(CLERK),key(),enc,cov,List.of(),List.of())));
  assertTrue(ledger.seen.isEmpty());
 }
}
