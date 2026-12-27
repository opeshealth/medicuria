package org.medicuria.operations.billing;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.medicuria.insurance.BillingLedgerPort;
import org.medicuria.insurance.HttpBillingLedgerAdapter;
import org.medicuria.insurance.InsuranceApplication;
import org.medicuria.operations.OperationsErrors;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

/**
 * The M19 ledger interface used by M20 end to end: the documented HTTP adapter (copied from M20's own port) -> a real HTTP socket ->
 * the real BillingApi controller with real admission -> PostgreSQL (restricted runtime role, FORCE RLS). Synthetic fixtures only.
 */
final class BillingLedgerAdapterPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private final UUID approverOfRoster=UUID.randomUUID();
 private final DataSource ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 @AfterEach void clear(){SecurityContextHolder.clearContext();}

 private record Token(UUID actor,UUID cell,UUID facility,List<String> perms){}
 private MockMvc mvc(){
  var jdbc=new JdbcTemplate(ds);var tm=new DataSourceTransactionManager(ds);
  var core=new BillingCore(jdbc,JsonMapper.builder().build(),tm,"medicuria_operations_runtime");
  var billing=new BillingService(core);
  var api=new BillingApi(new BillingAdmission(jdbc,tm),new BillingConfigService(core),billing,
   new CashierService(core,billing,new StaticListableBeanFactory().getBeanProvider(PaymentGateway.class)),new BillingPrintService(core,billing),billing.clearance,new ServicePayments(core,billing.clearance));
  return MockMvcBuilders.standaloneSetup(api).setControllerAdvice(new BillingErrors(),new OperationsErrors())
   .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();
 }
 private void roster(Token t){
  host.admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,?,true,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour',clock_timestamp()+interval '2 hours',?,'TEST-ROSTER-M19')",
   t.cell(),t.facility(),t.actor(),t.perms().toArray(new String[0]),approverOfRoster);
 }
 /** Real HTTP socket in front of the real controller; the bearer value is a test handle for an already-verified JWT (signature verification is the resource-server filter, not under test). */
 private HttpServer serve(MockMvc mvc,Map<String,Token> tokens)throws java.io.IOException{
  HttpServer srv=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  srv.createContext("/",ex->{
   try{
    String auth=ex.getRequestHeaders().getFirst("Authorization");
    SecurityContextHolder.clearContext();
    if(auth!=null&&auth.startsWith("Bearer ")){
     Token t=tokens.get(auth.substring(7));
     if(t!=null){
      Instant now=Instant.now();
      Jwt jwt=Jwt.withTokenValue("verified-upstream").header("alg","RS256").subject(t.actor().toString()).issuedAt(now.minusSeconds(30)).expiresAt(now.plusSeconds(600))
       .claim("medicuria_cell",t.cell().toString()).claim("medicuria_facility",t.facility().toString()).claim("medicuria_permissions",t.perms())
       .claim("medicuria_grant_expires",now.getEpochSecond()+600).claim("medicuria_grant_revision",1L).build();
      SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt));
     }
    }
    byte[] in=ex.getRequestBody().readAllBytes();
    var req=request(org.springframework.http.HttpMethod.valueOf(ex.getRequestMethod()),ex.getRequestURI().getPath()).contentType("application/json").content(in);
    String key=ex.getRequestHeaders().getFirst("Idempotency-Key");if(key!=null)req.header("Idempotency-Key",key);
    MvcResult r=mvc.perform(req).andReturn();
    byte[] out=r.getResponse().getContentAsByteArray();
    ex.getResponseHeaders().add("Content-Type","application/json");
    ex.sendResponseHeaders(r.getResponse().getStatus(),out.length==0?-1:out.length);
    if(out.length>0)ex.getResponseBody().write(out);
    ex.close();
   }catch(Exception e){byte[] m=("{\"error\":\"bridge\"}").getBytes(StandardCharsets.UTF_8);ex.sendResponseHeaders(500,m.length);ex.getResponseBody().write(m);ex.close();}
  });
  srv.start();return srv;
 }
 private static InsuranceApplication.Problem problem(org.junit.jupiter.api.function.Executable e){return assertThrows(InsuranceApplication.Problem.class,e);}

 @Test void encounterChargesAndClaimSettlementWorkThroughTheDocumentedAdapterAndFailClosed()throws Exception{
  ready();var f=host.new Fx(false).configured();
  f.cfg("charge-codes",f.m("code","CC3","description","Test service three","currency","XTS","revenueAccountCode","A_REV","codeSystem","TESTSYS"));
  f.cfg("tariff-prices",f.m("chargeCode","CC3","currency","XTS","unitPriceMinor",700,"effectiveFrom",Instant.now().minusSeconds(86400).toString(),"basisRef","TEST-TARIFF"));
  var reader=new Token(UUID.randomUUID(),f.cell,f.fac,List.of("m19:read"));
  var payer=new Token(UUID.randomUUID(),f.cell,f.fac,List.of("m19:payer","m19:read"));
  roster(reader);roster(payer);
  var srv=serve(mvc(),Map.of("reader",reader,"payer",payer));
  try{
   String base="http://127.0.0.1:"+srv.getAddress().getPort();
   var asReader=new HttpBillingLedgerAdapter(base,()->"reader",Duration.ofSeconds(10));
   var asPayer=new HttpBillingLedgerAdapter(base,()->"payer",Duration.ofSeconds(10));

   // ---- charge feed
   UUID enc=UUID.randomUUID();
   UUID acct=f.id(f.billing.openAccount(f.c(f.clerk),f.m("patientRef",UUID.randomUUID().toString(),"encounterRef",enc.toString(),"currency","XTS")),"accountId");
   UUID ch=f.postedCharge(acct,"CC3",3);
   var feed=asReader.chargesForEncounter(f.cell,f.fac,enc);
   assertEquals("XTS",feed.currency());assertEquals(1,feed.charges().size());
   var c=feed.charges().getFirst();
   assertEquals(ch,c.chargeId());assertEquals("TESTSYS",c.codeSystem());assertEquals("CC3",c.code());assertEquals(3,c.quantity());assertEquals(700,c.unitMinor());assertEquals(2100,c.totalMinor());
   assertEquals(feed.snapshotRef(),asReader.chargesForEncounter(f.cell,f.fac,enc).snapshotRef(),"stable snapshot");
   assertEquals(64,feed.snapshotRef().length());
   // unknown encounter
   assertTrue(problem(()->asReader.chargesForEncounter(f.cell,f.fac,UUID.randomUUID())).code().equals("billing_ledger_rejected:encounter_not_found"));
   // a charge whose code has no configured code system stops the whole feed (nothing is invented)
   f.postedCharge(acct,"CC1",1);
   assertEquals("billing_ledger_rejected:code_system_not_configured:CC1",problem(()->asReader.chargesForEncounter(f.cell,f.fac,enc)).code());
   // a discount that leaves no exact unit price is refused
   UUID enc2=UUID.randomUUID();
   UUID acct2=f.id(f.billing.openAccount(f.c(f.clerk),f.m("patientRef",UUID.randomUUID().toString(),"encounterRef",enc2.toString(),"currency","XTS")),"accountId");
   UUID ch2=f.id(f.billing.capture(f.c(f.clerk),f.m("accountId",acct2.toString(),"chargeCode","CC3","quantity",3,"sourceKind","ORDER","sourceRef","r-"+UUID.randomUUID())),"chargeId");
   f.billing.requestDiscount(f.c(f.clerk),ch2,f.m("discountMinor",1,"basisRef","TEST-DISCOUNT-BASIS"));
   f.billing.decideDiscount(f.c(f.discounter),ch2,f.m("decision","APPROVE"));
   f.billing.post(f.c(f.clerk),ch2,f.m());
   assertEquals("billing_ledger_rejected:charge_not_representable",problem(()->asReader.chargesForEncounter(f.cell,f.fac,enc2)).code());

   // ---- settlement by claim
   UUID inv=f.issuedInvoice();                       // 2200
   UUID claim=UUID.randomUUID();
   f.billing.allocatePayerShare(f.c(f.payer),inv,"PAYER-X",claim.toString(),2200,"BK-"+claim);
   UUID cmd=UUID.randomUUID();
   // reader token has no m19:payer -> refused by M19 -> adapter reports unavailable (403 is never turned into a business answer)
   assertEquals("billing_ledger_unavailable",problem(()->asReader.postPayerSettlement(f.cell,f.fac,claim,2200,"XTS","PAY-1",cmd)).code());
   long journalsBefore=f.count("m19_journals");
   // more than the shares cover, without an admission to complete them on, never settles
   assertEquals("billing_ledger_rejected:settlement_amount_mismatch",problem(()->asPayer.postPayerSettlement(f.cell,f.fac,claim,2201,"XTS","PAY-1",UUID.randomUUID())).code());
   assertEquals(journalsBefore,f.count("m19_journals"));
   String posting=asPayer.postPayerSettlement(f.cell,f.fac,claim,2200,"XTS","PAY-1",cmd);
   assertEquals(journalsBefore+1,f.count("m19_journals"));
   assertEquals(1,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_journals WHERE journal_id=? AND kind='PAYER_SETTLEMENT'",Long.class,UUID.fromString(posting)));
   assertEquals("SETTLED",f.invoice(inv).get("status"));
   // replay with the same command id returns the same posting and posts nothing again
   assertEquals(posting,asPayer.postPayerSettlement(f.cell,f.fac,claim,2200,"XTS","PAY-1",cmd));
   assertEquals(journalsBefore+1,f.count("m19_journals"));
   // a new command for an already settled claim finds no live allocation
   assertEquals("billing_ledger_rejected:claim_allocation_not_found",problem(()->asPayer.postPayerSettlement(f.cell,f.fac,claim,2200,"XTS","PAY-1",UUID.randomUUID())).code());
   // same command id, different request: collision
   assertEquals("billing_ledger_rejected:idempotency_collision",problem(()->asPayer.postPayerSettlement(f.cell,f.fac,claim,2200,"XTS","PAY-OTHER",cmd)).code());
   f.balancedLedger();
   // two shares of one claim are settled together; the part the insurer refused goes back to what the patient owes
   UUID inv2=f.issuedInvoice();UUID amb=UUID.randomUUID();
   f.billing.allocatePayerShare(f.c(f.payer),inv2,"PAYER-X",amb.toString(),500,"BK-A-"+amb);
   f.billing.allocatePayerShare(f.c(f.payer),inv2,"PAYER-X",amb.toString(),500,"BK-B-"+amb);
   assertNotNull(asPayer.postPayerSettlement(f.cell,f.fac,amb,700,"XTS","PAY-2",UUID.randomUUID()));
   assertEquals("ISSUED",f.invoice(inv2).get("status"));
   assertEquals(1500L,((Number)f.invoice(inv2).get("patientDueMinor")).longValue());   // 2200 less the 700 the insurer paid
   f.balancedLedger();
   // a claim nobody had typed a share for: billed on the admission's invoice when it is sent, completed to the amount paid
   UUID enc3=UUID.randomUUID(),claim3=UUID.randomUUID();
   UUID acct3=f.id(f.billing.openAccount(f.c(f.clerk),f.m("patientRef",UUID.randomUUID().toString(),"encounterRef",enc3.toString(),"currency","XTS")),"accountId");
   f.postedCharge(acct3,"CC1",2);
   UUID inv3=f.id(f.billing.draftInvoice(f.c(f.clerk),acct3),"invoiceId");f.billing.issueInvoice(f.c(f.issuer),inv3,f.m());   // 2200
   assertEquals(1000L,asPayer.shareClaim(f.cell,f.fac,claim3,enc3,"PAYER-X",1000,"XTS",UUID.randomUUID()));
   assertEquals(1200L,((Number)f.invoice(inv3).get("patientDueMinor")).longValue());
   assertNotNull(asPayer.settleClaim(f.cell,f.fac,claim3,enc3,"PAYER-X",1500,"XTS","PAY-3",UUID.randomUUID()));
   assertEquals(700L,((Number)f.invoice(inv3).get("patientDueMinor")).longValue());
   f.balancedLedger();
  }finally{srv.stop(0);}
 }

 @Test void adapterIsUnavailableUntilConfiguredAndOnEveryTransportOrAuthFailure()throws Exception{
  ready();
  UUID any=UUID.randomUUID();
  // unconfigured: no URL / no token supplier / blank token -> fail closed without any network call
  for(var a:List.of(new HttpBillingLedgerAdapter(null,()->"t",null),new HttpBillingLedgerAdapter("  ",()->"t",null),new HttpBillingLedgerAdapter("http://127.0.0.1:1",null,null),
    new HttpBillingLedgerAdapter("http://127.0.0.1:1",()->" ",null),new HttpBillingLedgerAdapter("http://127.0.0.1:1",()->{throw new IllegalStateException("no token");},null))){
   assertEquals("billing_ledger_unavailable",problem(()->a.chargesForEncounter(any,any,any)).code());
   assertEquals("billing_ledger_unavailable",problem(()->a.postPayerSettlement(any,any,any,1,"XTS","P",any)).code());
  }
  // unreachable endpoint
  var down=new HttpBillingLedgerAdapter("http://127.0.0.1:1",()->"t",Duration.ofSeconds(2));
  assertEquals("billing_ledger_unavailable",problem(()->down.chargesForEncounter(any,any,any)).code());
  // an unknown / unauthenticated token is rejected by M19 admission: unavailable, never a business answer
  var f=host.new Fx(false).configured();
  var srv=serve(mvc(),Map.of());
  try{
   var anon=new HttpBillingLedgerAdapter("http://127.0.0.1:"+srv.getAddress().getPort(),()->"nobody",Duration.ofSeconds(5));
   assertEquals("billing_ledger_unavailable",problem(()->anon.chargesForEncounter(f.cell,f.fac,any)).code());
   assertEquals("billing_ledger_unavailable",problem(()->anon.postPayerSettlement(f.cell,f.fac,any,1,"XTS","P",any)).code());
  }finally{srv.stop(0);}
  // M19 itself fails closed when its posting accounts are not configured
  var bare=host.new Fx(false);
  var payer=bare.actor("m19:payer","m19:read");
  assertThrows(BillingException.class,()->bare.billing.settleClaim(bare.c(payer),"CLAIM-NONE",1,"XTS","P"));
  assertEquals("claim_allocation_not_found",assertThrows(BillingException.class,()->bare.billing.settleClaim(bare.c(payer),"CLAIM-NONE",1,"XTS","P")).getMessage());
 }

 @Test void theFeedAndSettlementAreScopedToTheCallersFacility()throws Exception{
  ready();var f=host.new Fx(false).configured();var other=host.new Fx(false).configured();
  f.cfg("charge-codes",f.m("code","CC3","description","Test service three","currency","XTS","revenueAccountCode","A_REV","codeSystem","TESTSYS"));
  f.cfg("tariff-prices",f.m("chargeCode","CC3","currency","XTS","unitPriceMinor",700,"effectiveFrom",Instant.now().minusSeconds(86400).toString(),"basisRef","TEST-TARIFF"));
  UUID enc=UUID.randomUUID();
  UUID acct=f.id(f.billing.openAccount(f.c(f.clerk),f.m("patientRef",UUID.randomUUID().toString(),"encounterRef",enc.toString(),"currency","XTS")),"accountId");
  f.postedCharge(acct,"CC3",1);
  var intruder=other.actor("m19:read","m19:payer");
  assertEquals("encounter_not_found",assertThrows(BillingException.class,()->other.billing.chargesForEncounter(intruder,enc)).getMessage());
  UUID inv=f.issuedInvoice();UUID claim=UUID.randomUUID();
  f.billing.allocatePayerShare(f.c(f.payer),inv,"PAYER-X",claim.toString(),100,"BK-"+claim);
  assertEquals("claim_allocation_not_found",assertThrows(BillingException.class,()->other.billing.settleClaim(other.c(intruder),claim.toString(),100,"XTS","P")).getMessage());
  assertEquals(1,f.billing.chargesForEncounter(f.clerk,enc).charges().size());
 }
}
