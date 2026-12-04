package org.medicuria.programmes;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.Statement;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.medicuria.programmes.Db.Reply;
import org.medicuria.programmes.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Contract tests of the UHC adapters against a local stub server (loopback only) on a disposable PostgreSQL 18.6 with the restricted runtime role and forced
 * row level security. Each adapter: success, refusal, timeout and malformed answer, plus off-by-default, two-person activation and idempotent replay.
 * Opt-in: MEDICURIA_PROGRAMMES_PG_TEST=1. All records are SYNTHETIC and no real payer, registry or authority is called.
 */
class UhcAdaptersPgTest {
 static final String R="medicuria_programmes_runtime",PW="programmes-ci-only",T="medicuria_programmes.";
 @TempDir Path secretsDir;
 JdbcTemplate admin;Db db;SecretStore secrets;OhnClient http;UhcAdapters uhc;FacilitySettings settings;Coverage cov;Stub stub;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 Actor maker,checker,reader;
 final Clock clock=Clock.systemUTC();

 /** The far side: answers by mode, counts calls, keeps the headers it saw. */
 static final class Stub implements AutoCloseable{
  final HttpServer server;final JsonMapper json=JsonMapper.builder().build();
  volatile String mode="ok";volatile Object answer;final List<String> keys=new CopyOnWriteArrayList<>(),auth=new CopyOnWriteArrayList<>(),bodies=new CopyOnWriteArrayList<>();
  final java.util.concurrent.atomic.AtomicInteger tokenCalls=new java.util.concurrent.atomic.AtomicInteger();
  Stub()throws IOException{server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);server.createContext("/",this::handle);server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());server.start();}
  String base(){return "http://127.0.0.1:"+server.getAddress().getPort();}
  public void close(){server.stop(0);}
  void send(HttpExchange x,int status,byte[] b)throws IOException{x.getResponseHeaders().add("Content-Type","application/json");x.sendResponseHeaders(status,b.length);x.getResponseBody().write(b);x.close();}
  void handle(HttpExchange x)throws IOException{
   String path=x.getRequestURI().getPath(),body=new String(x.getRequestBody().readAllBytes(),StandardCharsets.UTF_8),a=x.getRequestHeaders().getFirst("Authorization");
   if(path.equals("/token")){
    tokenCalls.incrementAndGet();
    String basic=a==null||!a.startsWith("Basic ")?"":new String(Base64.getDecoder().decode(a.substring(6)),StandardCharsets.UTF_8);
    if(!basic.equals("uhc-client:synthetic-uhc-secret")||!body.startsWith("grant_type=client_credentials")){send(x,401,"{\"error\":\"invalid_client\"}".getBytes());return;}
    send(x,200,json.writeValueAsBytes(Map.of("access_token","uhc-token","expires_in",300)));return;
   }
   if(!"Bearer uhc-token".equals(a)){send(x,401,"{\"error\":\"invalid_token\"}".getBytes());return;}
   keys.add(String.valueOf(x.getRequestHeaders().getFirst("Idempotency-Key")));auth.add(a);bodies.add(body);
   switch(mode){
    case "refuse"->send(x,403,"{\"code\":\"provider_not_contracted\"}".getBytes());
    case "slow"->{try{Thread.sleep(5000);}catch(InterruptedException e){Thread.currentThread().interrupt();}send(x,200,"{}".getBytes());}
    case "garbage"->send(x,200,"<html>not json".getBytes());
    default->send(x,200,json.writeValueAsBytes(answer));
   }
  }
 }

 @BeforeAll static void env(){assumeTrue("1".equals(System.getenv("MEDICURIA_PROGRAMMES_PG_TEST")),"set MEDICURIA_PROGRAMMES_PG_TEST=1 with disposable PostgreSQL 18");}
 @BeforeEach void setUp()throws Exception{
  String url=System.getenv("MEDICURIA_PROGRAMMES_TEST_JDBC_URL");
  var ads=new DriverManagerDataSource(url,System.getenv("MEDICURIA_PROGRAMMES_TEST_ADMIN_USER"),System.getenv("MEDICURIA_PROGRAMMES_TEST_ADMIN_PASSWORD"));admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+R+"') THEN CREATE ROLE "+R+" LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+PW+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_programmes_fence CASCADE");admin.execute("DROP SCHEMA IF EXISTS medicuria_programmes CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){for(Path f:files.sorted().toList())s.execute(Files.readString(f));}
  var rds=new DriverManagerDataSource(url,R,PW);
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),clock,R);
  secrets=new SecretStore(secretsDir.toString());
  Files.writeString(secretsDir.resolve(facility+".uhc-secret"),"synthetic-uhc-secret");
  http=new OhnClient(secrets,JsonMapper.builder().build(),clock,true);
  uhc=new UhcAdapters(db,http,secrets,"");settings=new FacilitySettings(db);
  cov=new Coverage(db,(a,kind,ref,patient)->OwnerRecords.Answer.FOUND);
  maker=new Actor(UUID.randomUUID(),cell,facility,Perm.ALL);checker=new Actor(UUID.randomUUID(),cell,facility,Perm.ALL);
  reader=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.COVERAGE_READ));
  stub=new Stub();
 }
 @AfterEach void tearDown(){if(stub!=null)stub.close();}

 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> b(Reply r){return (Map<String,Object>)r.body();}
 static UUID id(Map<String,Object> m){return UUID.fromString(String.valueOf(m.get("id")));}
 static long v(Map<String,Object> m){return ((Number)m.get("version")).longValue();}
 interface Run{void run()throws Exception;}
 static String code(Run r){try{r.run();return "NO_ERROR";}catch(Violation e){return e.code();}catch(Exception e){throw new AssertionError(e);}}
 @SuppressWarnings("unchecked") static Map<String,Object> result(Map<String,Object> call){return (Map<String,Object>)call.get("result");}

 UhcAdapters.AdapterRequest request(String kind,String source,int timeout){
  return new UhcAdapters.AdapterRequest(kind,source,"SYNTHETIC",null,stub.base(),"OAUTH_CLIENT_CREDENTIALS",stub.base()+"/token","uhc-client","uhc-secret","coverage.read",null,false,timeout,30,"Synthetic adapter");
 }
 Map<String,Object> activate(String kind,String source,int timeout){
  var d=b(uhc.draftAdapter(maker,k(),request(kind,source,timeout)));
  return b(uhc.decideAdapter(checker,k(),id(d),new UhcAdapters.Decision(v(d),true,"Synthetic approval")));
 }
 void on(String kind){
  String key=UhcAdapters.SWITCH.get(kind);
  long version=((List<Map<String,Object>>)settings.view(maker).get("settings")).stream().filter(s->key.equals(s.get("key"))).mapToLong(s->((Number)s.get("version")).longValue()).findFirst().orElseThrow();
  settings.change(maker,k(),key,new FacilitySettings.Change(1L,version,"Synthetic switch on"));
 }
 UhcAdapters.EligibilityCheck eligibility(){
  return new UhcAdapters.EligibilityCheck("PAYER-SYN",k(),"ENC-SYN-1","CSU-SYN","MEMBER-SYN-1","PROV-SYN",List.of("SVC-CONSULT","SVC-LAB"),LocalDate.now(ZoneOffset.UTC),null);
 }

 // ---- off by default and two-person activation
 @Test void everyAdapterIsOffUntilTheSettingAndASecondPersonTurnItOn(){
  var cfg=uhc.adapters(maker);
  for(var x:(List<Map<String,Object>>)cfg.get("kinds")){assertEquals(false,x.get("on"));assertEquals(0L,((Number)x.get("active")).longValue());}
  var off=b(uhc.checkEligibility(maker,k(),eligibility()));
  assertEquals("UNCONFIGURED",off.get("outcome"));assertEquals("adapter_off",off.get("resultCode"));assertEquals(false,off.get("binding"));
  assertTrue(stub.keys.isEmpty(),"no call while off");
  on("ELIGIBILITY");
  assertEquals("UNCONFIGURED",b(uhc.checkEligibility(maker,k(),eligibility())).get("outcome"),"the setting alone does not turn an adapter on");
  var d=b(uhc.draftAdapter(maker,k(),request("ELIGIBILITY","PAYER-SYN",5000)));
  assertEquals("UNCONFIGURED",b(uhc.checkEligibility(maker,k(),eligibility())).get("outcome"),"a draft is not active");
  assertEquals("second_person_required",code(()->uhc.decideAdapter(maker,k(),id(d),new UhcAdapters.Decision(v(d),true,"Synthetic approval"))));
  assertEquals("permission_denied",code(()->uhc.decideAdapter(reader,k(),id(d),new UhcAdapters.Decision(v(d),true,"Synthetic approval"))));
  var act=b(uhc.decideAdapter(checker,k(),id(d),new UhcAdapters.Decision(v(d),true,"Synthetic approval")));
  assertEquals("ACTIVE",act.get("status"));assertFalse(String.valueOf(act).contains("synthetic-uhc-secret"));
  assertEquals(true,((Map<?,?>)act.get("secretsSet")).get("secretRef"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+T+"uhc_adapters SET base_url='https://other.example.org',version=version+1 WHERE id=?",id(act)));
  var next=activate("ELIGIBILITY","PAYER-SYN",5000);
  assertEquals("RETIRED",admin.queryForObject("SELECT status FROM "+T+"uhc_adapters WHERE id=?",String.class,id(act)));
  b(uhc.stopAdapter(maker,k(),id(next),new UhcAdapters.Decision(v(next),null,"Synthetic stop")));
  assertEquals("UNCONFIGURED",b(uhc.checkEligibility(maker,k(),eligibility())).get("outcome"),"one person can stop it");
 }
 @Test void configurationIsCheckedAndRealModeStaysClosed(){
  var base=request("ELIGIBILITY","PAYER-SYN",5000);
  assertEquals("invalid_endpoint",code(()->uhc.draftAdapter(maker,k(),new UhcAdapters.AdapterRequest("ELIGIBILITY","PAYER-SYN","SYNTHETIC",null,"ftp://x","OAUTH_CLIENT_CREDENTIALS",base.tokenUrl(),"uhc-client","uhc-secret",null,null,false,5000,30,"Synthetic adapter"))));
  assertEquals("invalid_field",code(()->uhc.draftAdapter(maker,k(),new UhcAdapters.AdapterRequest("ELIGIBILITY","PAYER-SYN","SYNTHETIC",null,base.baseUrl(),"MTLS",null,null,null,null,null,false,5000,30,"Synthetic adapter"))));
  assertEquals("invalid_field",code(()->uhc.draftAdapter(maker,k(),new UhcAdapters.AdapterRequest("ELIGIBILITY","PAYER-SYN","SYNTHETIC",null,base.baseUrl(),"OAUTH_CLIENT_CREDENTIALS",base.tokenUrl(),"uhc-client","uhc-secret",null,null,false,500,30,"Synthetic adapter"))));
  assertEquals("gate_evidence_required",code(()->uhc.draftAdapter(maker,k(),new UhcAdapters.AdapterRequest("ELIGIBILITY","PAYER-SYN","REAL",null,base.baseUrl(),"OAUTH_CLIENT_CREDENTIALS",base.tokenUrl(),"uhc-client","uhc-secret",null,null,false,5000,30,"Synthetic adapter"))));
  var real=b(uhc.draftAdapter(maker,k(),new UhcAdapters.AdapterRequest("ELIGIBILITY","PAYER-SYN","REAL","G1-SYN",base.baseUrl(),"OAUTH_CLIENT_CREDENTIALS",base.tokenUrl(),"uhc-client","uhc-secret",null,null,false,5000,30,"Synthetic adapter")));
  assertEquals("real_data_not_authorized",code(()->uhc.decideAdapter(checker,k(),id(real),new UhcAdapters.Decision(v(real),true,"Synthetic approval"))));
  // mTLS: a certificate reference that is not in the secret store cannot be activated.
  var mtls=b(uhc.draftAdapter(maker,k(),new UhcAdapters.AdapterRequest("REGISTRY","CSU-REG","SYNTHETIC",null,base.baseUrl(),"MTLS",null,null,null,null,"uhc-cert",false,5000,30,"Synthetic adapter")));
  assertEquals("secret_not_set",code(()->uhc.decideAdapter(checker,k(),id(mtls),new UhcAdapters.Decision(v(mtls),true,"Synthetic approval"))));
 }
 @Test void aBrokenClientCertificateIsUnknownNotAnAnswer()throws Exception{
  Files.writeString(secretsDir.resolve(facility+".uhc-cert"),"not a pkcs12 file");Files.writeString(secretsDir.resolve(facility+".uhc-cert-pass"),"x");
  on("REGISTRY");
  var d=b(uhc.draftAdapter(maker,k(),new UhcAdapters.AdapterRequest("REGISTRY","CSU-REG","SYNTHETIC",null,stub.base(),"MTLS",null,null,null,null,"uhc-cert",false,5000,30,"Synthetic adapter")));
  uhc.decideAdapter(checker,k(),id(d),new UhcAdapters.Decision(v(d),true,"Synthetic approval"));
  var r=b(uhc.searchRegistry(maker,k(),new UhcAdapters.RegistrySearch("CSU-REG",k(),"CSU-SYN","CSU","ID-SYN-123",LocalDate.now(ZoneOffset.UTC))));
  assertEquals("UNKNOWN",r.get("outcome"));assertEquals("certificate_invalid",r.get("resultCode"));assertTrue(stub.keys.isEmpty());
 }

 // ---- UHC-F-P04 eligibility
 @Test void eligibilitySuccessIsAReferenceAndARepeatIsNotSentAgain(){
  on("ELIGIBILITY");activate("ELIGIBILITY","PAYER-SYN",5000);
  UUID cmd=k();var q=eligibility();
  stub.answer=Map.of("inquiry_ref",cmd.toString(),"member_ref","MEMBER-SYN-1","decision","partial","expiry",LocalDate.now(ZoneOffset.UTC).plusDays(2).toString(),"package_version","PKG-SYN-2026",
   "service_line_restrictions",List.of("SVC-LAB"),"reason_codes",List.of("CAP-REACHED"),"decision_ref","ELIG-SYN-77");
  var r=b(uhc.checkEligibility(maker,cmd,q));
  assertEquals("PARTIAL",r.get("outcome"));assertEquals(false,r.get("binding"));assertEquals(true,r.get("current"));assertEquals("ELIG-SYN-77",r.get("externalRef"));
  assertEquals(List.of("SVC-LAB"),result(r).get("serviceLineRestrictions"));
  assertEquals(List.of(cmd.toString()),stub.keys,"the command id is the Idempotency-Key");
  assertFalse(stub.bodies.getFirst().contains(q.patientRef().toString()),"the local patient id never leaves");
  var again=b(uhc.checkEligibility(maker,cmd,q));
  assertEquals(String.valueOf(r.get("id")),String.valueOf(again.get("id")));assertEquals(1,stub.keys.size(),"a replay is answered from the record");
  assertEquals("idempotency_collision",code(()->uhc.checkEligibility(maker,cmd,eligibility())));
  assertEquals(1,stub.tokenCalls.get());
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM "+T+"audit_events WHERE aggregate_type='UHC_ELIGIBILITY' AND to_status='PARTIAL'",Long.class));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM "+T+"outbox WHERE event_type='programmes.uhc_eligibility.asked'",Long.class));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+T+"uhc_adapter_calls SET outcome='COVERED'"));
  assertEquals(1,((List<?>)uhc.calls(reader,"ELIGIBILITY",q.patientRef()).get("items")).size());
  var other=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Perm.ALL);
  assertEquals(0,((List<?>)uhc.calls(other,"ELIGIBILITY",null).get("items")).size(),"row level security keeps another facility out");
 }
 @Test void eligibilityRefusalTimeoutAndMalformedAnswersAreUnknown(){
  on("ELIGIBILITY");activate("ELIGIBILITY","PAYER-SYN",2500);
  stub.mode="refuse";var refused=b(uhc.checkEligibility(maker,k(),eligibility()));
  assertEquals("UNKNOWN",refused.get("outcome"));assertEquals("refused:provider_not_contracted",refused.get("resultCode"));assertEquals(false,refused.get("current"));
  stub.mode="slow";long t0=System.nanoTime();var slow=b(uhc.checkEligibility(maker,k(),eligibility()));
  assertEquals("UNKNOWN",slow.get("outcome"));assertTrue(String.valueOf(slow.get("resultCode")).startsWith("timeout")||String.valueOf(slow.get("resultCode")).startsWith("unavailable"),String.valueOf(slow.get("resultCode")));
  assertTrue(Duration.ofNanos(System.nanoTime()-t0).toMillis()<4500,"the configured time limit applies");
  stub.mode="garbage";assertEquals("malformed_response",b(uhc.checkEligibility(maker,k(),eligibility())).get("resultCode"));
  stub.mode="ok";UUID cmd=k();
  stub.answer=Map.of("inquiry_ref",cmd.toString(),"member_ref","MEMBER-SYN-1","decision","uninsured","expiry",LocalDate.now(ZoneOffset.UTC).plusDays(2).toString(),"package_version","PKG");
  var bad=b(uhc.checkEligibility(maker,cmd,eligibility()));assertEquals("UNKNOWN",bad.get("outcome"));assertEquals("malformed_response",bad.get("resultCode"));
  UUID cmd2=k();
  stub.answer=Map.of("inquiry_ref",UUID.randomUUID().toString(),"member_ref","MEMBER-SYN-1","decision","covered","expiry",LocalDate.now(ZoneOffset.UTC).plusDays(2).toString(),"package_version","PKG");
  assertEquals("UNKNOWN",b(uhc.checkEligibility(maker,cmd2,eligibility())).get("outcome"),"an answer to another inquiry is not used");
  UUID cmd3=k();
  stub.answer=Map.of("inquiry_ref",cmd3.toString(),"member_ref","MEMBER-SYN-1","decision","covered","expiry","2001-01-01","package_version","PKG");
  assertEquals("UNKNOWN",b(uhc.checkEligibility(maker,cmd3,eligibility())).get("outcome"),"an expired answer is not current");
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM "+T+"uhc_adapter_calls WHERE outcome='NOT_COVERED'",Long.class),"nothing became not covered");
 }

 // ---- UHC-F-P02 registry
 @Test void registryFindsOneExactMatchAndSendsEverythingElseToReview(){
  on("REGISTRY");activate("REGISTRY","CSU-REG",2500);
  String today=LocalDate.now(ZoneOffset.UTC).toString();
  var q=new UhcAdapters.RegistrySearch("CSU-REG",k(),"CSU-SYN","CSU","ID-SYN-123",LocalDate.now(ZoneOffset.UTC));
  stub.answer=Map.of("matches",List.of(Map.of("member_ref","CSU-M-1","scheme_ref","CSU-SYN","status","active","assurance","exact","valid_from","2026-01-01")));
  var one=b(uhc.searchRegistry(maker,k(),q));assertEquals("FOUND",one.get("outcome"));assertEquals("CSU-M-1",one.get("externalRef"));
  assertEquals(true,((Map<?,?>)((List<?>)result(one).get("matches")).getFirst()).get("activeOnServiceDate"));
  assertFalse(String.valueOf(one.get("result")).contains("ID-SYN-123"),"the identifier is not kept");
  stub.answer=Map.of("matches",List.of(Map.of("member_ref","CSU-M-1","scheme_ref","CSU-SYN","status","active","assurance","probable","valid_from",today)));
  assertEquals("UNCERTAIN",b(uhc.searchRegistry(maker,k(),q)).get("outcome"));
  stub.answer=Map.of("matches",List.of());assertEquals("NOT_FOUND",b(uhc.searchRegistry(maker,k(),q)).get("outcome"));
  stub.answer=Map.of("matches","none");assertEquals("malformed_response",b(uhc.searchRegistry(maker,k(),q)).get("resultCode"));
  stub.mode="refuse";assertEquals("UNKNOWN",b(uhc.searchRegistry(maker,k(),q)).get("outcome"));
  stub.mode="slow";assertEquals("UNKNOWN",b(uhc.searchRegistry(maker,k(),q)).get("outcome"));
  assertEquals("invalid_field",code(()->uhc.searchRegistry(maker,k(),new UhcAdapters.RegistrySearch("CSU-REG",k(),"CSU-SYN","CSU","<script>",LocalDate.now(ZoneOffset.UTC)))));
 }

 // ---- UHC-F-P03 authority decision
 @Test void authorityAnswerIsShownAndADeclinedRequestCannotBeApprovedHere(){
  on("AUTHORITY");activate("AUTHORITY","CSU-AUTH",2500);
  UUID patient=k();
  var e=b(cov.submit(maker,k(),new Coverage.ApplicationRequest("ENROLMENT",patient,"CSU-SYN","Enrolment of a synthetic patient",List.of("DOC-1"),null,null,"Synthetic enrolment")));
  String ref=id(e).toString();
  stub.answer=Map.of("application_ref",ref,"status","declined","decision_ref","AUTH-DEC-9","reason_codes",List.of("NOT_RESIDENT"));
  var ans=b(uhc.checkAuthority(maker,k(),new UhcAdapters.AuthorityCheck("CSU-AUTH",id(e))));
  assertEquals("DECLINED",ans.get("outcome"));assertEquals("AUTH-DEC-9",ans.get("externalRef"));
  assertEquals("DECLINED",((List<Map<String,Object>>)cov.applications(maker,"ENROLMENT",patient,null).get("items")).getFirst().get("authorityAnswer"));
  var r=b(cov.review(checker,k(),id(e),new Coverage.ApplicationStep(v(e),"Synthetic review")));
  assertEquals("authority_answer_conflict",code(()->cov.decide(checker,k(),id(e),new Coverage.ApplicationDecision(v(r),true,"AUTH-DEC-9","Synthetic decision"))));
  assertEquals("REJECTED",b(cov.decide(checker,k(),id(e),new Coverage.ApplicationDecision(v(r),false,"AUTH-DEC-9","Synthetic decision"))).get("status"));
  assertEquals("invalid_transition",code(()->uhc.checkAuthority(maker,k(),new UhcAdapters.AuthorityCheck("CSU-AUTH",id(e)))));
  var e2=b(cov.submit(maker,k(),new Coverage.ApplicationRequest("ENROLMENT",k(),"CSU-SYN","Enrolment of a synthetic patient",List.of("DOC-1"),null,null,"Synthetic enrolment")));
  stub.answer=Map.of("application_ref",id(e2).toString(),"status","approved");
  assertEquals("malformed_response",b(uhc.checkAuthority(maker,k(),new UhcAdapters.AuthorityCheck("CSU-AUTH",id(e2)))).get("resultCode"),"an approval needs the authority's decision reference");
  stub.answer=Map.of("application_ref",id(e2).toString(),"status","approved","decision_ref","AUTH-DEC-10","membership_ref","CSU-M-55");
  var ok=b(uhc.checkAuthority(maker,k(),new UhcAdapters.AuthorityCheck("CSU-AUTH",id(e2))));
  assertEquals("APPROVED",ok.get("outcome"));assertEquals("CSU-M-55",result(ok).get("membershipRef"));
  assertEquals("SUBMITTED",admin.queryForObject("SELECT status FROM "+T+"applications WHERE id=?",String.class,id(e2)),"the answer does not decide the request");
  stub.mode="refuse";assertEquals("UNKNOWN",b(uhc.checkAuthority(maker,k(),new UhcAdapters.AuthorityCheck("CSU-AUTH",id(e2)))).get("outcome"));
  stub.mode="slow";assertEquals("UNKNOWN",b(uhc.checkAuthority(maker,k(),new UhcAdapters.AuthorityCheck("CSU-AUTH",id(e2)))).get("outcome"));
 }

 // ---- UHC-F-P05 tariffs
 @Test void withoutAdapterOrApprovedTariffThereIsNoPrice(){
  var none=b(uhc.lookupTariff(maker,k(),new UhcAdapters.TariffLookup("PAYER-SYN",List.of("SVC-CONSULT"),LocalDate.now(ZoneOffset.UTC),null)));
  assertEquals("UNCONFIGURED",none.get("outcome"));assertEquals(0L,admin.queryForObject("SELECT count(*) FROM "+T+"uhc_tariffs",Long.class),"shipped empty");
  var d=b(uhc.draftTariff(maker,k(),new UhcAdapters.TariffRequest("PAYER-SYN","PKG-BASIC","SVC-CONSULT","Consultation","Consultation","XAF",5000L,true,LocalDate.now(ZoneOffset.UTC).minusDays(1),null,"GAZETTE-SYN-1","Synthetic tariff")));
  assertEquals("UNCONFIGURED",b(uhc.lookupTariff(maker,k(),new UhcAdapters.TariffLookup("PAYER-SYN",List.of("SVC-CONSULT"),LocalDate.now(ZoneOffset.UTC),null))).get("outcome"),"a draft tariff is not used");
  assertEquals("second_person_required",code(()->uhc.decideTariff(maker,k(),id(d),new UhcAdapters.Decision(v(d),true,"Synthetic approval"))));
  uhc.decideTariff(checker,k(),id(d),new UhcAdapters.Decision(v(d),true,"Synthetic approval"));
  var local=b(uhc.lookupTariff(maker,k(),new UhcAdapters.TariffLookup("PAYER-SYN",List.of("SVC-CONSULT","SVC-XRAY"),LocalDate.now(ZoneOffset.UTC),null)));
  assertEquals("PRICED",local.get("outcome"));assertEquals("FACILITY_APPROVED",result(local).get("source"));assertEquals(List.of("SVC-XRAY"),result(local).get("missing"));
 }
 @Test void payerTariffContract(){
  on("TARIFF");activate("TARIFF","PAYER-SYN",2500);
  var q=new UhcAdapters.TariffLookup("PAYER-SYN",List.of("SVC-CONSULT","SVC-LAB"),LocalDate.now(ZoneOffset.UTC),null);
  stub.answer=Map.of("tariff_version","TAR-2026-1","currency","XAF","lines",List.of(Map.of("service_code","SVC-CONSULT","package_code","PKG-BASIC","amount_minor",5000,"covered",true)));
  var r=b(uhc.lookupTariff(maker,k(),q));
  assertEquals("PRICED",r.get("outcome"));assertEquals("PAYER",result(r).get("source"));assertEquals(List.of("SVC-LAB"),result(r).get("missing"));
  stub.answer=Map.of("tariff_version","TAR-2026-1","currency","XAF","lines",List.of(Map.of("service_code","SVC-OTHER","package_code","PKG","amount_minor",1,"covered",true)));
  assertEquals("malformed_response",b(uhc.lookupTariff(maker,k(),q)).get("resultCode"),"a line that was not asked for is refused");
  stub.answer=Map.of("tariff_version","TAR-2026-1","currency","XAF","lines",List.of(Map.of("service_code","SVC-LAB","package_code","PKG","amount_minor","12.5","covered",true)));
  assertEquals("malformed_response",b(uhc.lookupTariff(maker,k(),q)).get("resultCode"));
  stub.mode="refuse";assertEquals("UNKNOWN",b(uhc.lookupTariff(maker,k(),q)).get("outcome"));
  stub.mode="slow";assertEquals("UNKNOWN",b(uhc.lookupTariff(maker,k(),q)).get("outcome"));
 }

 // ---- UHC-F-P08
 @Test void consumptionStaysClosedBecauseNoDatasetIsDefined(){
  assertEquals("dataset_not_defined",uhc.consumption(reader).get("code"));
  assertTrue(Domain.DATASETS.keySet().stream().noneMatch(x->x.contains("consum")));
 }
}
