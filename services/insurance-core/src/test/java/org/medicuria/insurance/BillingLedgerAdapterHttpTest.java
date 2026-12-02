package org.medicuria.insurance;

import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import static org.junit.jupiter.api.Assertions.*;

/** The M19 HTTP adapter against a local fake ledger, and the configured / unconfigured bean selection. No database needed. */
class BillingLedgerAdapterHttpTest{
 private static final UUID CELL=UUID.randomUUID(),FAC=UUID.randomUUID(),ENC=UUID.randomUUID(),CLAIM=UUID.randomUUID(),CMD=UUID.randomUUID();
 private FakeLedger ledger;
 @BeforeEach void up()throws Exception{ledger=new FakeLedger();}
 @AfterEach void down(){ledger.close();}
 private HttpBillingLedgerAdapter adapter(String token){return new HttpBillingLedgerAdapter(ledger.url(),()->token,Duration.ofSeconds(3));}
 private static String code(Runnable r){return assertThrows(InsuranceApplication.Problem.class,r::run).code;}

 @Test void chargesAreReadWithTheBearerAndNothingFromThePortScope(){
  ledger.body=FakeLedger.charges(ENC);
  var out=adapter("tok-1").chargesForEncounter(CELL,FAC,ENC);
  assertEquals("XTS",out.currency());assertEquals("SNAP-"+ENC,out.snapshotRef());
  assertEquals(2,out.charges().size());assertEquals(15000,out.charges().get(1).totalMinor());
  var s=ledger.seen.get(0);
  assertEquals("GET",s.method());assertEquals("/api/v1/operations/M19/billing/ledger/encounters/"+ENC+"/charges",s.path());
  assertEquals("Bearer tok-1",s.auth());
  assertFalse(s.path().contains(CELL.toString())||s.path().contains(FAC.toString()));
 }
 @Test void settlementIsIdempotentOnCommandIdAndReturnsThePostingRef(){
  String a=adapter("t").postPayerSettlement(CELL,FAC,CLAIM,20000,"XTS","PAY-1",CMD);
  String b=adapter("t").postPayerSettlement(CELL,FAC,CLAIM,20000,"XTS","PAY-1",CMD);
  assertEquals(a,b);assertEquals("POST-"+CMD,a);
  var s=ledger.seen.get(0);
  assertEquals("/api/v1/operations/M19/billing/ledger/claims/"+CLAIM+"/settlements",s.path());
  assertEquals(CMD.toString(),s.idem());
  assertTrue(s.body().contains("\"amountMinor\":20000")&&s.body().contains("\"paymentRef\":\"PAY-1\""));
 }
 @Test void refusalsAndOutagesFailClosed(){
  var ad=adapter("t");
  for(int st:new int[]{401,403,500,502,503}){ledger.status=st;ledger.body="{\"error\":\"x\"}";
   assertEquals("billing_ledger_unavailable",code(()->ad.chargesForEncounter(CELL,FAC,ENC)),"status "+st);
   assertEquals("billing_ledger_unavailable",code(()->ad.postPayerSettlement(CELL,FAC,CLAIM,1,"XTS","P",CMD)));}
  ledger.status=409;ledger.body="{\"error\":\"settlement_amount_mismatch\"}";
  assertEquals("billing_ledger_rejected:settlement_amount_mismatch",code(()->ad.postPayerSettlement(CELL,FAC,CLAIM,1,"XTS","P",CMD)));
  ledger.status=422;ledger.body="{\"error\":\"code_system_not_configured:CONSULT\"}";
  assertEquals("billing_ledger_rejected:code_system_not_configured:CONSULT",code(()->ad.chargesForEncounter(CELL,FAC,ENC)));
  ledger.status=200;ledger.body="{\"currency\":\"XTS\"}";
  assertEquals("billing_ledger_invalid_charge",code(()->ad.chargesForEncounter(CELL,FAC,ENC)));
  ledger.body="{\"currency\":\"XTS\",\"snapshotRef\":\"S\",\"charges\":[{\"chargeId\":\""+UUID.randomUUID()+"\",\"codeSystem\":\"L\",\"code\":\"C\",\"description\":\"d\",\"quantity\":2,\"unitMinor\":5,\"totalMinor\":11}]}";
  assertEquals("billing_ledger_invalid_charge",code(()->ad.chargesForEncounter(CELL,FAC,ENC)));
 }
 @Test void missingConfigurationBlankTokenAndUnreachableLedgerFailClosedWithoutCallingOut()throws Exception{
  int before=ledger.seen.size();
  for(var ad:new HttpBillingLedgerAdapter[]{adapter(null),adapter("  "),new HttpBillingLedgerAdapter(null,()->"t",null),new HttpBillingLedgerAdapter(ledger.url(),null,null),
    new HttpBillingLedgerAdapter(ledger.url(),()->{throw new IllegalStateException();},null)})
   assertEquals("billing_ledger_unavailable",code(()->ad.chargesForEncounter(CELL,FAC,ENC)));
  assertEquals(before,ledger.seen.size());
  String url=ledger.url();ledger.close();
  assertEquals("billing_ledger_unavailable",code(()->new HttpBillingLedgerAdapter(url,()->"t",Duration.ofSeconds(1)).chargesForEncounter(CELL,FAC,ENC)));
  ledger=new FakeLedger();
 }
 @Test void redirectsAreNotFollowed(){
  ledger.status=302;
  assertEquals("billing_ledger_rejected:unspecified",code(()->adapter("t").chargesForEncounter(CELL,FAC,ENC)));
 }

 // ---- bean selection
 private final ApplicationContextRunner runner=new ApplicationContextRunner().withUserConfiguration(BillingLedgerConfig.class);
 @Test void noBaseUrlKeepsTheRefusingDefault(){
  runner.run(c->assertInstanceOf(BillingLedgerPort.Unavailable.class,c.getBean(BillingLedgerPort.class)));
  runner.withPropertyValues("medicuria.insurance.billing-ledger.base-url=  ")
   .run(c->assertInstanceOf(BillingLedgerPort.Unavailable.class,c.getBean(BillingLedgerPort.class)));
 }
 @Test void baseUrlRegistersTheHttpAdapterAndUsesTheDeploymentBearerWhenSupplied(){
  runner.withPropertyValues("medicuria.insurance.billing-ledger.base-url="+ledger.url())
   .withBean(BillingLedgerConfig.BillingLedgerBearer.class,()->()->"svc-token").run(c->{
    var port=c.getBean(BillingLedgerPort.class);
    assertInstanceOf(HttpBillingLedgerAdapter.class,port);
    ledger.body=FakeLedger.charges(ENC);
    port.chargesForEncounter(CELL,FAC,ENC);
    assertEquals("Bearer svc-token",ledger.seen.get(ledger.seen.size()-1).auth());
   });
 }
 @Test void withoutABearerBeanAndWithoutAVerifiedSessionTheConfiguredAdapterStillRefuses(){
  runner.withPropertyValues("medicuria.insurance.billing-ledger.base-url="+ledger.url()).run(c->{
   int before=ledger.seen.size();
   assertEquals("billing_ledger_unavailable",code(()->c.getBean(BillingLedgerPort.class).chargesForEncounter(CELL,FAC,ENC)));
   assertEquals(before,ledger.seen.size());
  });
 }
 @Test void theVerifiedSessionJwtIsForwardedWhenThereIsNoBearerBean(){
  Jwt jwt=Jwt.withTokenValue("session-jwt").header("alg","none").subject("x").build();
  var ctx=SecurityContextHolder.createEmptyContext();
  ctx.setAuthentication(new JwtAuthenticationToken(jwt,java.util.List.of()));
  SecurityContextHolder.setContext(ctx);
  try{
   ledger.body=FakeLedger.charges(ENC);
   runner.withPropertyValues("medicuria.insurance.billing-ledger.base-url="+ledger.url()).run(c->{
    c.getBean(BillingLedgerPort.class).chargesForEncounter(CELL,FAC,ENC);
    assertEquals("Bearer session-jwt",ledger.seen.get(ledger.seen.size()-1).auth());
   });
  }finally{SecurityContextHolder.clearContext();}
 }
 @Test void insecureOrMalformedUrlsRefuseToStart(){
  for(String u:new String[]{"http://ledger.example.org","ftp://x","https://user:pw@x.example.org","not a url","https:///x"})
   runner.withPropertyValues("medicuria.insurance.billing-ledger.base-url="+u).run(c->assertNotNull(c.getStartupFailure(),u));
  runner.withPropertyValues("medicuria.insurance.billing-ledger.base-url=https://ledger.example.org").run(c->assertNull(c.getStartupFailure()));
 }
}
