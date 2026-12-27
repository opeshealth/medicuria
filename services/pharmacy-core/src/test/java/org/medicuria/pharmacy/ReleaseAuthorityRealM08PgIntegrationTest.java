package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.KeyUse;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jwt.*;
import com.sun.net.httpserver.*;
import java.io.*;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.interfaces.RSAPublicKey;
import java.sql.DriverManager;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import javax.net.ssl.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.transaction.PlatformTransactionManager;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;
import org.medicuria.pharmacy.ReleaseAuthority.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * The HTTP release adapter against the REAL clinical-core M08 (handler, services, production JWT verifier, its own PostgreSQL database and restricted role), running as a separate process.
 * Between them is a TLS proxy that can lose a response after M08 committed. The token endpoint is a clearly labelled TEST DOUBLE of the issuer; it signs real RS256 tokens. Synthetic data only.
 * Engineering evidence only: no clinical, security or operational acceptance is implied.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@SpringBootTest(classes={Db.class,SecondPersonService.class,ConfigService.class,StockService.class,DispenseService.class,ExceptionService.class,ReleaseAuthorityRealM08PgIntegrationTest.Cfg.class},
 webEnvironment=SpringBootTest.WebEnvironment.NONE,properties={"medicuria.pharmacy.db-runtime-role=medicuria_pharmacy_runtime","medicuria.pharmacy.facility-zone=UTC"})
class ReleaseAuthorityRealM08PgIntegrationTest {
 static final String ISSUER="https://issuer.synthetic.test",M08_AUD="medicuria-clinical-core",CLIENT="medicuria-pharmacy-exchange",SECRET="synthetic-exchange-secret-0001",KID="m13-release-test-key";
 static final String UNIT_SYSTEM="urn:synthetic:units",UNIT="U1",LOC="SYN-LOC",PROD="SYN-PROD-R";
 static final PgFixture.GateEnv ENV=new PgFixture.GateEnv();
 static final AtomicReference<Instant> NOW=new AtomicReference<>();
 static final KeyPair KEYS;
 static{
  try{KeyPairGenerator g=KeyPairGenerator.getInstance("RSA");g.initialize(2048);KEYS=g.generateKeyPair();}catch(GeneralSecurityException e){throw new ExceptionInInitializerError(e);}
 }
 static boolean live(){return "1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST"))&&System.getenv("MEDICURIA_M13_M08_HARNESS_CP")!=null;}

 // ---- shared rig, built once before the Spring context
 static SSLContext TLS;
 static Process harness;
 static int apiPort,controlPort;
 static HttpsServer proxy,issuer;
 static final AtomicInteger M08_CALLS=new AtomicInteger();
 static final AtomicReference<String> DROP_RESPONSE=new AtomicReference<>();
 static final AtomicBoolean WRONG_STOP_RECEIPT=new AtomicBoolean();
 static final HttpClient PLAIN=HttpClient.newHttpClient();
 /** What the issuer double says about each subject token. A tenant override models an issuer that maps the actor to another tenant. */
 record Issued(UUID actor,UUID tenant,UUID facility){}
 static final Map<String,Issued> SUBJECTS=new ConcurrentHashMap<>();
 static final AtomicReference<String> ISSUER_ERROR=new AtomicReference<>();
 static final List<Map<String,String>> EXCHANGES=new CopyOnWriteArrayList<>();

 static synchronized void rig()throws Exception{
  if(harness!=null)return;
  Path dir=Files.createTempDirectory("m13-release-rig");
  Path store=dir.resolve("tls.p12");
  run(Path.of(System.getProperty("java.home"),"bin","keytool").toString(),"-genkeypair","-alias","rig","-keyalg","RSA","-keysize","2048","-dname","CN=localhost","-ext","san=dns:localhost,ip:127.0.0.1","-validity","2","-storetype","PKCS12","-keystore",store.toString(),"-storepass","synthetic-only");
  KeyStore ks=KeyStore.getInstance("PKCS12");
  try(InputStream in=Files.newInputStream(store)){ks.load(in,"synthetic-only".toCharArray());}
  KeyManagerFactory kmf=KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());kmf.init(ks,"synthetic-only".toCharArray());
  TrustManagerFactory tmf=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());tmf.init(ks);
  TLS=SSLContext.getInstance("TLS");TLS.init(kmf.getKeyManagers(),tmf.getTrustManagers(),null);
  RSAKey jwk=new RSAKey.Builder((RSAPublicKey)KEYS.getPublic()).keyID(KID).algorithm(JWSAlgorithm.RS256).keyUse(KeyUse.SIGNATURE).build();
  Path jwks=dir.resolve("jwks.json");
  Files.writeString(jwks,"{\"keys\":["+jwk.toPublicJWK().toJSONString()+"]}");
  ProcessBuilder pb=new ProcessBuilder(Path.of(System.getProperty("java.home"),"bin","java").toString(),"-cp",System.getenv("MEDICURIA_M13_M08_HARNESS_CP"),"org.medicuria.medication.M08ReleaseHarness",jwks.toString(),KID,jwk.computeThumbprint().toString(),ISSUER,M08_AUD);
  pb.environment().put("MEDICURIA_CC_PG_TEST","1");
  pb.redirectError(dir.resolve("harness.err").toFile());
  harness=pb.start();
  Runtime.getRuntime().addShutdownHook(new Thread(harness::destroyForcibly));
  var out=new BufferedReader(new InputStreamReader(harness.getInputStream(),StandardCharsets.UTF_8));
  String line=out.readLine();
  assertNotNull(line,"harness died: "+(Files.exists(dir.resolve("harness.err"))?Files.readString(dir.resolve("harness.err")):""));
  String[] ready=line.split(" ");
  assertEquals("READY",ready[0],line);
  apiPort=Integer.parseInt(ready[1]);controlPort=Integer.parseInt(ready[2]);
  proxy=tlsServer();proxy.createContext("/",ReleaseAuthorityRealM08PgIntegrationTest::forward);proxy.start();
  issuer=tlsServer();issuer.createContext("/token",ReleaseAuthorityRealM08PgIntegrationTest::exchange);issuer.start();
 }
 static void run(String...cmd)throws Exception{
  Process p=new ProcessBuilder(cmd).redirectErrorStream(true).start();
  String out=new String(p.getInputStream().readAllBytes(),StandardCharsets.UTF_8);
  assertEquals(0,p.waitFor(),out);
 }
 static HttpsServer tlsServer()throws IOException{
  HttpsServer s=HttpsServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  s.setHttpsConfigurator(new HttpsConfigurator(TLS));
  s.setExecutor(Executors.newFixedThreadPool(8));
  return s;
 }
 /** Forwards to the real M08. When armed for this path, M08 still processes and commits but the response is dropped: a genuine lost response. */
 static void forward(HttpExchange x)throws IOException{
  M08_CALLS.incrementAndGet();
  byte[] body=x.getRequestBody().readAllBytes();
  var b=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+apiPort+x.getRequestURI())).version(HttpClient.Version.HTTP_1_1);
  for(String h:List.of("Authorization","Accept","Content-Type"))if(x.getRequestHeaders().containsKey(h))b.header(h,x.getRequestHeaders().getFirst(h));
  b.method(x.getRequestMethod(),body.length==0?HttpRequest.BodyPublishers.noBody():HttpRequest.BodyPublishers.ofByteArray(body));
  HttpResponse<byte[]> r;
  try{r=PLAIN.send(b.build(),HttpResponse.BodyHandlers.ofByteArray());}
  catch(InterruptedException e){throw new IOException(e);}
  String drop=DROP_RESPONSE.get();
  if(drop!=null&&x.getRequestURI().getPath().endsWith(drop)){DROP_RESPONSE.set(null);x.close();return;}
  if(x.getRequestURI().getPath().endsWith("/stop-resolution")&&WRONG_STOP_RECEIPT.getAndSet(false)){
   byte[] unrelated=("{\"ticketId\":\""+UUID.randomUUID()+"\",\"dispenseId\":\""+UUID.randomUUID()+"\",\"resolution\":\"HANDOVER_OCCURRED\"}").getBytes(StandardCharsets.UTF_8);
   x.sendResponseHeaders(200,unrelated.length);
   try(var os=x.getResponseBody()){os.write(unrelated);}
   x.close();return;
  }
  x.getResponseHeaders().set("Content-Type","application/json");
  x.sendResponseHeaders(r.statusCode(),r.body().length==0?-1:r.body().length);
  if(r.body().length>0)try(var os=x.getResponseBody()){os.write(r.body());}
  x.close();
 }
 /** TEST DOUBLE of the issuer's RFC 8693 endpoint. */
 static void exchange(HttpExchange x)throws IOException{
  String form=new String(x.getRequestBody().readAllBytes(),StandardCharsets.UTF_8);
  Map<String,String> f=new HashMap<>();
  for(String kv:form.split("&")){int i=kv.indexOf('=');f.put(URLDecoder.decode(kv.substring(0,i),StandardCharsets.UTF_8),URLDecoder.decode(kv.substring(i+1),StandardCharsets.UTF_8));}
  EXCHANGES.add(f);
  String body;int status=200;
  try{
   Issued who=SUBJECTS.get(f.get("subject_token"));
   String err=ISSUER_ERROR.get();
   if(err!=null){status=400;body="{\"error\":\""+err+"\"}";}
   else if(who==null||!CLIENT.equals(f.get("client_id"))||!SECRET.equals(f.get("client_secret"))||!M08_AUD.equals(f.get("audience"))||!"urn:ietf:params:oauth:grant-type:token-exchange".equals(f.get("grant_type"))){status=400;body="{\"error\":\"invalid_grant\"}";}
   else body="{\"access_token\":\""+sign(who)+"\",\"issued_token_type\":\"urn:ietf:params:oauth:token-type:access_token\",\"token_type\":\"Bearer\",\"expires_in\":300}";
  }catch(JOSEException e){status=500;body="{}";}
  byte[] out=body.getBytes(StandardCharsets.UTF_8);
  x.getResponseHeaders().set("Content-Type","application/json");
  x.sendResponseHeaders(status,out.length);
  try(var os=x.getResponseBody()){os.write(out);}
 }
 /** The token profile clinical-core's production verifier requires: exactly alg, typ and kid in the header and a flat claim set. */
 static String sign(Issued who)throws JOSEException{
  Instant t=Instant.now().minusSeconds(1);
  var claims=new JWTClaimsSet.Builder().issuer(ISSUER).audience(M08_AUD).subject(who.actor().toString()).jwtID("jti"+UUID.randomUUID().toString().replace("-","")).issueTime(Date.from(t)).notBeforeTime(Date.from(t)).expirationTime(Date.from(t.plusSeconds(600)))
   .claim("tenant_id",who.tenant().toString()).claim("facility_id",who.facility().toString()).claim("auth_time",t.getEpochSecond()).claim("mfa",true).build();
  var jwt=new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).type(new JOSEObjectType("at+jwt")).keyID(KID).build(),claims);
  jwt.sign(new RSASSASigner(KEYS.getPrivate()));
  return jwt.serialize();
 }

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
  @Bean JsonMapper mapper(){return JsonMapper.builder().build();}
  @Bean PharmacyModuleGate gate(){return new PharmacyModuleGate(ENV);}
  @Bean ReleaseAuthority authority(Clock clock,JsonMapper json,PharmacyModuleGate gate)throws Exception{
   if(!live())return new ReleaseAuthority.Unavailable();
   rig();
   Map<String,String> env=Map.of(HttpReleaseAuthority.BASE_URL_ENV,"https://localhost:"+proxy.getAddress().getPort(),HttpReleaseAuthority.AUDIENCE_ENV,M08_AUD,
    HttpReleaseAuthority.TOKEN_ENDPOINT_ENV,"https://localhost:"+issuer.getAddress().getPort()+"/token",HttpReleaseAuthority.CLIENT_ID_ENV,CLIENT,HttpReleaseAuthority.CLIENT_SECRET_ENV,SECRET,"MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS","3600"); // a test fixture, like PR #409's
   NimbusJwtDecoder decoder=NimbusJwtDecoder.withPublicKey((RSAPublicKey)KEYS.getPublic()).build();
   decoder.setJwtValidator(Platform.Security.exchangedTokenValidator(ISSUER,M08_AUD));
   return new HttpReleaseAuthority(HttpReleaseAuthority.config(env::get).orElseThrow(),TLS,decoder,gate,clock,json);
  }
 }

 @Autowired Db db;@Autowired ExceptionService exceptions;
 @Autowired ConfigService config;@Autowired StockService stock;@Autowired DispenseService dispense;@Autowired ReleaseAuthority authority;

 @BeforeAll void schema()throws Exception{assumeTrue(live());PgFixture.applySchema();}
 @AfterAll void stop(){if(proxy!=null)proxy.stop(0);if(issuer!=null)issuer.stop(0);if(harness!=null)harness.destroyForcibly();}

 UUID cell,tenant,fac,fac2;Actor maker,checker,pharm,second,feed;
 Actor actor(Set<String> grants,UUID tenantClaim){
  UUID id=UUID.randomUUID();String token="subject-"+id;
  SUBJECTS.put(token,new Issued(id,tenantClaim,fac));
  return new Actor(id,cell,fac,grants,tenant,token);
 }
 Map<String,String> control(String path)throws Exception{
  var r=PLAIN.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+controlPort+path)).POST(HttpRequest.BodyPublishers.noBody()).build(),HttpResponse.BodyHandlers.ofString());
  assertEquals(200,r.statusCode(),r.body());
  Map<String,String> out=new HashMap<>();
  JsonMapper.builder().build().readTree(r.body()).properties().forEach(e->out.put(e.getKey(),e.getValue().asString()));
  return out;
 }
 void tenantWithTtl(long ttl)throws Exception{
  var t=control("/tenant?ttl="+ttl);
  tenant=UUID.fromString(t.get("tenant"));fac=UUID.fromString(t.get("facility"));fac2=UUID.fromString(t.get("facility2"));cell=UUID.randomUUID();
  maker=actor(Perm.ALL,tenant);checker=actor(Perm.ALL,tenant);pharm=actor(Perm.ALL,tenant);second=actor(Perm.ALL,tenant);feed=actor(Set.of(Perm.FEED),tenant);
 }
 @BeforeEach void reset()throws Exception{
  assumeTrue(live());
  ENV.values.clear();ENV.enable();NOW.set(null);DROP_RESPONSE.set(null);WRONG_STOP_RECEIPT.set(false);ISSUER_ERROR.set(null);M08_CALLS.set(0);
  control("/gate?on=1");
  tenantWithTtl(600);
 }
 /** The harness serves the medication routes only, so the allergy record cannot be read here: the pharmacist says that they checked it. */
 static final DispenseService.ReleaseRequest CHECKED=new DispenseService.ReleaseRequest(true,null,null,null);
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 static UUID id(Reply r,String key){return UUID.fromString(body(r).get(key).toString());}
 static String refused(Runnable r){return assertThrows(Violation.class,r::run).code();}
 static <T> T admin(java.util.concurrent.Callable<T> c){try{return c.call();}catch(Exception e){throw new AssertionError(e);}}
 long clinicalCount(String sql,Object...args)throws Exception{
  try(var c=DriverManager.getConnection(System.getenv("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_CC_TEST_ADMIN_USER"),System.getenv("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));var p=c.prepareStatement(sql)){
   for(int i=0;i<args.length;i++)p.setObject(i+1,args[i]);
   try(var r=p.executeQuery()){r.next();return r.getLong(1);}
  }
 }
 String clinicalText(String sql,Object...args)throws Exception{
  try(var c=DriverManager.getConnection(System.getenv("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_CC_TEST_ADMIN_USER"),System.getenv("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));var p=c.prepareStatement(sql)){
   for(int i=0;i<args.length;i++)p.setObject(i+1,args[i]);
   try(var r=p.executeQuery()){return r.next()?r.getString(1):null;}
  }
 }
 String local(String sql,Object...args){return new JdbcTemplate(PgFixture.admin()).queryForObject(sql,String.class,args);}

 void active(String kind,String key,Map<String,Object> b){
  UUID c=id(config.propose(maker,k(),kind,new ConfigService.Propose(key,b,"synthetic test citation")),"configId");
  config.review(checker,k(),c,new ConfigService.Review(true,null));
 }
 /** Synthetic governed configuration and one received batch, through the real maker-checker path. */
 void stocked(){
  active("PRODUCT_CONTROL",PROD,Map.of("controlled",false,"witnessRequired",false,"maxDispenseQuantity","100","unit",UNIT));
  active("PREPARATION_CHECKS","DEFAULT",Map.of("codes",List.of("SYN_CHECK_A")));
  active("RECIPIENT_CHECKS","DEFAULT",Map.of("codes",List.of("SYN_ID_CHECK")));
  active("MOVEMENT_REASONS","RECEIPT",Map.of("codes",List.of("SYN_RECEIPT")));
  UUID b=id(stock.createBatch(pharm,k(),new StockService.NewBatch(PROD,"B-"+UUID.randomUUID(),LocalDate.now(ZoneOffset.UTC).plusDays(30).toString(),UNIT)),"batchId");
  UUID mv=id(stock.proposeMovement(pharm,k(),new StockService.NewMovement("RECEIPT",b,LOC,"50","SYN-SOURCE","SYN_RECEIPT")),"movementId");
  stock.decideMovement(second,k(),mv,new StockService.Decide(true,null));
 }
 record Order(UUID ref,long version,UUID patient){}
 /** A real authorized M08 order, projected into M13's feed with the unit M08 holds unless told otherwise. */
 Order feedOrder(String feedSystem)throws Exception{
  var o=control("/order?tenant="+tenant);
  Order order=new Order(UUID.fromString(o.get("order")),Long.parseLong(o.get("version")),UUID.fromString(o.get("patient")));
  dispense.feedOrder(feed,k(),order.ref(),new DispenseService.OrderFeed(order.patient(),"Synthetic Patient",order.version(),PROD,"3",UNIT,feedSystem,UNIT,"SYN_ROUTINE","ACTIVE",UUID.randomUUID()));
  return order;
 }
 UUID reserve(Order o){return id(dispense.reserve(pharm,k(),new DispenseService.Reserve(o.ref(),PROD,"3",UNIT,LOC,null)),"dispenseId");}
 UUID prepared(Order o){
  UUID d=reserve(o);
  dispense.requestRelease(pharm,k(),d,CHECKED);
  dispense.prepare(pharm,k(),d,new DispenseService.Prepare(List.of("SYN_CHECK_A")));
  return d;
 }
 DispenseService.Handover hand(){return new DispenseService.Handover("SYN-RECIPIENT","SYN_ID_CHECK","3",true,null,Instant.now().toString());}

 @Test void fullLifecycleOverHttpKeepsTheActingUserInM08Audit()throws Exception{
  stocked();Order o=feedOrder(UNIT_SYSTEM);UUID d=prepared(o);
  String ticket=local("SELECT ticket_id::text FROM medicuria_pharmacy.release_tickets WHERE dispense_id=?::uuid",d.toString());
  assertEquals(pharm.id().toString(),clinicalText("SELECT issued_by::text FROM medication_release_tickets WHERE ticket_id=?::uuid",ticket),"issued by the acting user, not a service account");
  assertEquals(UNIT_SYSTEM,local("SELECT unit_system FROM medicuria_pharmacy.dispenses WHERE dispense_id=?::uuid",d.toString()));
  assertEquals("AUTHORIZED",body(dispense.consume(pharm,k(),d)).get("outcome"));
  assertEquals(pharm.id().toString(),clinicalText("SELECT decided_by::text FROM medication_release_decisions WHERE ticket_id=?::uuid",ticket));
  assertEquals(clinicalText("SELECT decision_id::text FROM medication_release_decisions WHERE ticket_id=?::uuid",ticket),local("SELECT decision_id::text FROM medicuria_pharmacy.release_decisions WHERE dispense_id=?::uuid",d.toString()),"the durable local record names M08's decision");
  assertEquals(true,body(dispense.handover(pharm,k(),d,hand())).get("m08Confirmed"));
  assertEquals(1L,clinicalCount("SELECT count(*) FROM medication_release_handovers WHERE ticket_id=?::uuid AND recorded_by=?::uuid AND quantity_unit_system=?",ticket,pharm.id().toString(),UNIT_SYSTEM));
  assertEquals(3L,clinicalCount("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=?::uuid",ticket),"issued, decided, handed over");
 }

 private AnnotationConfigApplicationContext startPharmacy(){
  var app=new AnnotationConfigApplicationContext();
  org.springframework.test.context.support.TestPropertySourceUtils.addInlinedPropertiesToEnvironment(app,
   "medicuria.pharmacy.db-runtime-role=medicuria_pharmacy_runtime","medicuria.pharmacy.facility-zone=UTC");
  app.register(Cfg.class,Db.class,SecondPersonService.class,DispenseService.class,ExceptionService.class);
  app.refresh();
  return app;
 }

 @Test void aLostStopReceiptIsRecoveredUnderTheNextShiftWithoutRepeatingDispensing()throws Exception{
  stocked();Order order=feedOrder(UNIT_SYSTEM);UUID d=prepared(order);
  assertEquals("AUTHORIZED",body(dispense.consume(pharm,k(),d)).get("outcome"));
  String ticket=local("SELECT ticket_id::text FROM medicuria_pharmacy.release_tickets WHERE dispense_id=?::uuid",d.toString());
  var transition=Map.of("commandId",k().toString(),"ifVersion",order.version(),"action","HOLD","reasonCode","SYN_STOP","effectiveAt",Instant.now().toString());
  var request=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+apiPort+"/api/v1/medication/orders/"+order.ref()+"/transition"))
   .header("Authorization","Bearer "+sign(SUBJECTS.get(pharm.subjectToken()))).header("Content-Type","application/json")
   .POST(HttpRequest.BodyPublishers.ofString(db.encode(transition))).build();
  var held=PLAIN.send(request,HttpResponse.BodyHandlers.ofString());
  assertEquals(200,held.statusCode(),held.body());
  assertEquals(1,clinicalCount("SELECT count(*) FROM medication_release_stops WHERE ticket_id=?::uuid AND resolution IS NULL",ticket));
  dispense.stopRequested(feed,k(),new DispenseService.StopEvent(k(),d));
  UUID ex=UUID.fromString(local("SELECT exception_id::text FROM medicuria_pharmacy.dispense_exceptions WHERE dispense_id=?::uuid",d.toString()));
  exceptions.propose(pharm,k(),ex,new ExceptionService.Propose("NOT_HANDED_OVER","synthetic physical reconciliation"));
  DROP_RESPONSE.set("/stop-resolution");
  UUID resolveKey=k();
  try(var firstApp=startPharmacy()){
   assertEquals("PENDING",body(firstApp.getBean(ExceptionService.class).resolve(second,resolveKey,ex)).get("stopConfirmationStatus"));
  }
  assertEquals(second.id().toString(),clinicalText("SELECT resolved_by::text FROM medication_release_stops WHERE ticket_id=?::uuid",ticket));
  assertEquals("RESERVATION_RELEASED",local("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?::uuid",d.toString()));
  assertEquals("PENDING",exceptions.list(pharm).getFirst().get("stopConfirmationStatus"));
  // Restart the actual Spring wiring, including the database boundary, HTTP adapter and token cache.
  try(var nextApp=startPharmacy()){
   var recovered=nextApp.getBean(ExceptionService.class);
   Actor otherFacility=new Actor(checker.id(),cell,fac2,Perm.ALL,tenant,checker.subjectToken());
   assertEquals("not_found",refused(()->recovered.resolve(otherFacility,k(),ex)));
   control("/read-only?actor="+maker.id());
   assertEquals(false,body(recovered.resolve(maker,k(),ex)).get("m08StopResolved"));
   assertEquals("PENDING",recovered.list(checker).getFirst().get("stopConfirmationStatus"));
   WRONG_STOP_RECEIPT.set(true);
   assertEquals("PENDING",body(recovered.resolve(checker,k(),ex)).get("stopConfirmationStatus"),"an unrelated success response is never an acknowledgement");
   assertEquals(1,body(recovered.sweep(checker,k())).get("stopConfirmationsConfirmed"));
   assertEquals("CONFIRMED",recovered.list(checker).getFirst().get("stopConfirmationStatus"));
   int calls=M08_CALLS.get();
   assertEquals(true,body(recovered.resolve(second,resolveKey,ex)).get("m08StopResolved"));
   assertEquals(0,body(recovered.sweep(checker,k())).get("stopConfirmationsAttempted"));
   assertEquals(calls,M08_CALLS.get(),"receipt prevents redundant peer calls");
  }
  assertEquals("HANDOVER_DID_NOT_OCCUR",clinicalText("SELECT resolution FROM medication_release_stops WHERE ticket_id=?::uuid",ticket));
  assertEquals(1,clinicalCount("SELECT count(*) FROM medication_commands WHERE operation='medication.release.stop_resolution' AND command_id=?::uuid",ReleaseAuthority.commandId(d,"stop-resolution").toString()));
  assertEquals("0",local("SELECT count(*)::text FROM medicuria_pharmacy.handovers WHERE dispense_id=?::uuid",d.toString()));
  assertEquals("0",local("SELECT count(*)::text FROM medicuria_pharmacy.stock_ledger WHERE dispense_id=?::uuid AND entry_type='DISPENSE'",d.toString()));
  assertEquals("1",local("SELECT count(*)::text FROM medicuria_pharmacy.audit_events WHERE aggregate_id=?::uuid AND action='M08_STOP_CONFIRMED'",d.toString()));
 }

 /** Contract 4.6 against the real service: stock put back before the second check, then the same quantity is reserved, released and authorised at once. */
 @Test void stockPutBackBeforeTheDecisionCanBeSuppliedAgainAtOnce()throws Exception{
  stocked();Order o=feedOrder(UNIT_SYSTEM);UUID first=prepared(o);
  String ticket=local("SELECT ticket_id::text FROM medicuria_pharmacy.release_tickets WHERE dispense_id=?::uuid",first.toString());
  DROP_RESPONSE.set("/reservation-release"); // the answer is lost: the same call before the next release is a replay
  assertEquals("RESERVATION_RELEASED",body(dispense.releaseReservation(pharm,k(),first)).get("status"));
  UUID again=prepared(o); // the whole ordered quantity: refused as too much while the first ticket still counted
  assertEquals("reservation_released",clinicalText("SELECT denial_code FROM medication_release_decisions WHERE ticket_id=?::uuid",ticket));
  assertEquals(1L,clinicalCount("SELECT count(*) FROM medication_release_decisions WHERE ticket_id=?::uuid",ticket));
  assertEquals("AUTHORIZED",body(dispense.consume(pharm,k(),again)).get("outcome"));
 }

 @Test void lostConsumeResponseIsResolvedByLookupAndNeverRepeated()throws Exception{
  stocked();Order o=feedOrder(UNIT_SYSTEM);UUID d=prepared(o);
  String ticket=local("SELECT ticket_id::text FROM medicuria_pharmacy.release_tickets WHERE dispense_id=?::uuid",d.toString());
  DROP_RESPONSE.set("/consume");
  assertEquals("outcome_unknown_use_status_lookup",refused(()->dispense.consume(pharm,k(),d)));
  assertEquals("CONSUME_PENDING",local("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?::uuid",d.toString()));
  assertEquals(1L,clinicalCount("SELECT count(*) FROM medication_release_decisions WHERE ticket_id=?::uuid",ticket),"M08 committed although the response was lost");
  assertEquals("release_authorization_required",refused(()->dispense.handover(pharm,k(),d,hand())),"success is never inferred");
  assertEquals("outcome_unknown_use_status_lookup",refused(()->dispense.consume(pharm,k(),d)),"never consumed twice");
  assertEquals("AUTHORIZED",body(dispense.statusLookup(pharm,k(),d)).get("outcome"));
  assertEquals("AUTHORIZED",local("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?::uuid",d.toString()));
  assertEquals(1L,clinicalCount("SELECT count(*) FROM medication_release_decisions WHERE ticket_id=?::uuid",ticket),"one decision");
 }

 @Test void lostIssueResponseReplaysTheSameTicket()throws Exception{
  stocked();Order o=feedOrder(UNIT_SYSTEM);UUID d=reserve(o);
  DROP_RESPONSE.set("/release-tickets");
  assertEquals("release_outcome_unknown",refused(()->dispense.requestRelease(pharm,k(),d,CHECKED)));
  assertEquals(1L,clinicalCount("SELECT count(*) FROM medication_release_tickets WHERE dispense_id=?::uuid",d.toString()),"M08 issued it");
  String issued=clinicalText("SELECT ticket_id::text FROM medication_release_tickets WHERE dispense_id=?::uuid",d.toString());
  assertEquals("RESERVED",local("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?::uuid",d.toString()));
  assertEquals("RELEASE_REQUESTED",body(dispense.requestRelease(pharm,k(),d,CHECKED)).get("status"));
  assertEquals(1L,clinicalCount("SELECT count(*) FROM medication_release_tickets WHERE dispense_id=?::uuid",d.toString()),"the retry replayed, it did not issue");
  assertEquals(issued,local("SELECT ticket_id::text FROM medicuria_pharmacy.release_tickets WHERE dispense_id=?::uuid",d.toString()));
 }

 @Test void replayReturnsTheOriginalResultAndAConflictingBodyIsRefused()throws Exception{
  Order o=feedOrderForAdapter();
  UUID d=UUID.randomUUID(),cmd=ReleaseAuthority.commandId(d,"issue"),consumeCmd=ReleaseAuthority.commandId(d,"consume");
  assertEquals(cmd,ReleaseAuthority.commandId(d,"issue"),"stable per dispense and operation");
  assertNotEquals(cmd,consumeCmd);
  assertEquals(5,cmd.version());
  String digest="b".repeat(64);
  Quantity q=new Quantity(new java.math.BigDecimal("3"),UNIT_SYSTEM,UNIT);
  Ticket first=authority.requestTicket(pharm,new TicketRequest(cmd,d,o.ref(),o.version(),o.patient(),digest,q));
  assertEquals(digest,first.reservationDigest(),"contract 4.1 returns the digest");
  Ticket again=authority.requestTicket(pharm,new TicketRequest(cmd,d,o.ref(),o.version(),o.patient(),digest,q));
  assertEquals(first.ticketId(),again.ticketId());
  assertEquals("command_id_reused",refused(()->authority.requestTicket(pharm,new TicketRequest(cmd,d,o.ref(),o.version(),o.patient(),"c".repeat(64),q))));
  ConsumeRequest c=new ConsumeRequest(consumeCmd,first.ticketId(),d,first.safetyRevision(),o.version(),digest);
  Decision one=authority.consume(pharm,c),two=authority.consume(second,c);
  assertEquals(one.decisionId(),two.decisionId(),"contract 4.2 decisionId is stable across a replay, whoever repeats it");
  assertEquals(Outcome.AUTHORIZED,one.outcome());
  assertEquals("ticket_already_decided",refused(()->authority.consume(pharm,new ConsumeRequest(k(),first.ticketId(),d,first.safetyRevision(),o.version(),digest))));
  Lookup found=authority.lookup(pharm,d);
  assertEquals(LookupState.AUTHORIZED,found.state());
  assertEquals(one.decisionId(),found.decision().decisionId(),"contract 4.3 carries decisionId, ticketId and dispenseId");
  assertEquals(first.ticketId(),found.decision().ticketId());
  assertEquals(d,found.decision().dispenseId());
  assertEquals(LookupState.ABSENT,authority.lookup(pharm,k()).state(),"404 is absent");
 }
 Order feedOrderForAdapter()throws Exception{
  var o=control("/order?tenant="+tenant);
  return new Order(UUID.fromString(o.get("order")),Long.parseLong(o.get("version")),UUID.fromString(o.get("patient")));
 }

 @Test void wrongTenantIsRefusedBeforeM08AndCannotReachAnotherTenantsOrder()throws Exception{
  Order mine=feedOrderForAdapter();
  // The issuer maps this actor to a different tenant: refused here, the token is never sent.
  UUID otherTenant=UUID.randomUUID();
  Actor mapped=actor(Perm.ALL,otherTenant);
  UUID d=k();
  Quantity q=new Quantity(java.math.BigDecimal.ONE,UNIT_SYSTEM,UNIT);
  M08_CALLS.set(0);
  assertEquals("tenant_mapping_mismatch",refused(()->authority.requestTicket(mapped,new TicketRequest(ReleaseAuthority.commandId(d,"issue"),d,mine.ref(),mine.version(),mine.patient(),"b".repeat(64),q))));
  assertEquals(0,M08_CALLS.get(),"no M08 call was made");
  // A token with no tenant claim, from the actor's verified M13 token, is refused outright.
  Actor unmapped=new Actor(pharm.id(),cell,fac,Perm.ALL,null,pharm.subjectToken());
  assertEquals("tenant_not_mapped",refused(()->authority.preflight(unmapped)));
  // A correctly identified actor of another tenant asks for this tenant's order: M08 says not found.
  UUID firstTenant=tenant;
  tenantWithTtl(600);
  assertNotEquals(firstTenant,tenant);
  UUID d2=k();
  assertEquals("not_found",refused(()->authority.requestTicket(pharm,new TicketRequest(ReleaseAuthority.commandId(d2,"issue"),d2,mine.ref(),mine.version(),mine.patient(),"b".repeat(64),q))));
  assertEquals(0L,clinicalCount("SELECT count(*) FROM medication_release_tickets WHERE dispense_id=?::uuid",d2.toString()));
 }

 @Test void unitMismatchRefuses()throws Exception{
  stocked();
  // M08 holds the order in urn:synthetic:units. M13's feed names another system: M08 refuses at issue over real HTTP.
  Order o=feedOrder("urn:synthetic:other-units");
  UUID d=reserve(o);
  assertEquals("unit_mismatch",refused(()->dispense.requestRelease(pharm,k(),d,CHECKED)));
  assertEquals(0L,clinicalCount("SELECT count(*) FROM medication_release_tickets WHERE dispense_id=?::uuid",d.toString()));
  assertEquals("RESERVED",local("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?::uuid",d.toString()),"no ticket, no state change");
  // The feed must supply the unit, and a stock label that differs from the code refuses. Nothing is defaulted.
  Order m=new Order(k(),1,k());
  assertEquals("unit_system_required",refused(()->dispense.feedOrder(feed,k(),m.ref(),new DispenseService.OrderFeed(m.patient(),"Synthetic Patient",1,PROD,"1",UNIT,null,UNIT,"SYN_ROUTINE","ACTIVE",k()))));
  assertEquals("unit_mismatch",refused(()->dispense.feedOrder(feed,k(),m.ref(),new DispenseService.OrderFeed(m.patient(),"Synthetic Patient",1,PROD,"1","U2",UNIT_SYSTEM,UNIT,"SYN_ROUTINE","ACTIVE",k()))));
  // Reserving in a different unit from the order refuses locally.
  Order fed=feedOrder(UNIT_SYSTEM);
  assertEquals("unit_mismatch",refused(()->dispense.reserve(pharm,k(),new DispenseService.Reserve(fed.ref(),PROD,"3","U2",LOC,null))));
 }

 @Test void expiredTicketIsDeniedByM08WithoutTrustingM13sClock()throws Exception{
  tenantWithTtl(1);
  stocked();Order o=feedOrder(UNIT_SYSTEM);UUID d=prepared(o);
  // M13 still believes the ticket is live; M08 owns the decision and its clock has passed the expiry.
  Instant frozen=Instant.now();NOW.set(frozen);
  Thread.sleep(1500);
  assertEquals("DENIED",body(dispense.consume(pharm,k(),d)).get("outcome"));
  assertEquals("ticket_expired",local("SELECT denial_code FROM medicuria_pharmacy.release_decisions WHERE dispense_id=?::uuid",d.toString()));
  assertEquals("release_authorization_required",refused(()->dispense.handover(pharm,k(),d,hand())));
 }

 @Test void locallyExpiredTicketIsNotSentToM08()throws Exception{
  stocked();Order o=feedOrder(UNIT_SYSTEM);UUID d=prepared(o);
  NOW.set(Instant.now().plusSeconds(601));
  M08_CALLS.set(0);
  assertEquals("release_ticket_expired",refused(()->dispense.consume(pharm,k(),d)));
  assertEquals(0,M08_CALLS.get());
 }

 @Test void disabledM08IsUnknownAndAnIssuerRefusalNeverForwardsTheToken()throws Exception{
  stocked();Order o=feedOrder(UNIT_SYSTEM);UUID d=reserve(o);
  control("/gate?on=0");
  Violation v=assertThrows(Violation.class,()->dispense.requestRelease(pharm,k(),d,CHECKED));
  assertEquals("release_outcome_unknown",v.code());
  assertEquals(List.of("module_not_authorized"),v.details());
  control("/gate?on=1");
  ISSUER_ERROR.set("invalid_target");
  M08_CALLS.set(0);
  Actor fresh=actor(Perm.ALL,tenant);
  assertEquals("service_access_denied",refused(()->dispense.requestRelease(fresh,k(),d,CHECKED)));
  assertEquals(0,M08_CALLS.get(),"no fallback to the M13 token");
 }

 @Test void crossFacilityIsRefusedAtTheExchangeAndHiddenByM08()throws Exception{
  Order o=feedOrderForAdapter();
  UUID d=k();
  Ticket t=authority.requestTicket(pharm,new TicketRequest(ReleaseAuthority.commandId(d,"issue"),d,o.ref(),o.version(),o.patient(),"b".repeat(64),new Quantity(java.math.BigDecimal.ONE,UNIT_SYSTEM,UNIT)));
  assertNotNull(t.ticketId());
  // The issuer says one facility and M13's verified token another: refused before any call.
  UUID actorId=UUID.randomUUID();String token="subject-"+actorId;
  SUBJECTS.put(token,new Issued(actorId,tenant,fac2));
  Actor elsewhere=new Actor(actorId,cell,fac,Perm.ALL,tenant,token);
  M08_CALLS.set(0);
  assertEquals("tenant_mapping_mismatch",refused(()->authority.lookup(elsewhere,d)));
  assertEquals(0,M08_CALLS.get());
  // A correctly identified actor of the sister facility cannot see the ticket.
  UUID sisterId=UUID.randomUUID();String sisterToken="subject-"+sisterId;
  SUBJECTS.put(sisterToken,new Issued(sisterId,tenant,fac2));
  Actor sister=new Actor(sisterId,cell,fac2,Perm.ALL,tenant,sisterToken);
  assertEquals(LookupState.ABSENT,authority.lookup(sister,d).state());
 }

 @Test void m08RefusesAnActorWithoutTheReleaseCapability()throws Exception{
  Order o=feedOrderForAdapter();
  Actor readOnly=actor(Perm.ALL,tenant);
  control("/read-only?actor="+readOnly.id());
  UUID d=k();
  assertEquals("permission_denied",refused(()->authority.requestTicket(readOnly,new TicketRequest(ReleaseAuthority.commandId(d,"issue"),d,o.ref(),o.version(),o.patient(),"b".repeat(64),new Quantity(java.math.BigDecimal.ONE,UNIT_SYSTEM,UNIT)))),"M08 decides from its own grants, whatever M13's token claims");
  assertEquals(0L,clinicalCount("SELECT count(*) FROM medication_release_tickets WHERE dispense_id=?::uuid",d.toString()));
 }

 @Test void concurrentConsumeProducesOneDecision()throws Exception{
  stocked();Order o=feedOrder(UNIT_SYSTEM);UUID d=prepared(o);
  String ticket=local("SELECT ticket_id::text FROM medicuria_pharmacy.release_tickets WHERE dispense_id=?::uuid",d.toString());
  var pool=Executors.newFixedThreadPool(2);
  var go=new CountDownLatch(1);
  List<Future<String>> results=new ArrayList<>();
  for(Actor who:List.of(pharm,second))results.add(pool.submit(()->{go.await();try{return String.valueOf(body(dispense.consume(who,k(),d)).get("outcome"));}catch(Violation v){return v.code();}}));
  go.countDown();
  Set<String> outcomes=new HashSet<>();
  for(var f:results)outcomes.add(f.get(60,TimeUnit.SECONDS));
  pool.shutdown();
  assertEquals(1L,clinicalCount("SELECT count(*) FROM medication_release_decisions WHERE ticket_id=?::uuid",ticket),"one decision, whatever the interleaving");
  assertTrue(outcomes.contains("AUTHORIZED"),outcomes.toString());
 }

 @Test void exchangeIsRfc8693AndPerActor()throws Exception{
  Order o=feedOrderForAdapter();EXCHANGES.clear();
  authority.lookup(pharm,o.ref());authority.lookup(pharm,o.ref());authority.lookup(second,o.ref());
  assertEquals(2,EXCHANGES.size(),"one exchange per actor token while valid");
  var f=EXCHANGES.getFirst();
  assertEquals("urn:ietf:params:oauth:token-type:access_token",f.get("subject_token_type"));
  assertEquals(pharm.subjectToken(),f.get("subject_token"));
  assertEquals(second.subjectToken(),EXCHANGES.get(1).get("subject_token"));
 }
}
