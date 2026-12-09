package org.medicuria.production;

import com.sun.net.httpserver.HttpServer;
import com.sun.net.httpserver.HttpsConfigurator;
import com.sun.net.httpserver.HttpsServer;
import java.io.FileInputStream;
import java.math.BigInteger;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.interfaces.RSAPublicKey;
import java.sql.*;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import javax.net.ssl.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.Assumptions;
import static org.junit.jupiter.api.Assertions.*;

/**
 * The production composition root over real HTTP, a real HTTPS JWKS endpoint and PostgreSQL 18.6 with the restricted non-owner runtime role and FORCE RLS.
 * Only the M32 and care-scope ports are test doubles, because no real provider exists; they are injected through the same catalogue a deployer would use.
 * Synthetic identities only. Tokens are signed locally with a generated key.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
final class ProductionCompositionRootPgIntegrationTest {
 private static boolean on(){return "1".equals(System.getenv("MEDICURIA_CC_PG_TEST"));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static DataSource source(String url,String user,String password){
  return (DataSource)java.lang.reflect.Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{
   if(m.getName().equals("getConnection")&&(a==null||a.length==0))return DriverManager.getConnection(url,user,password);
   throw new UnsupportedOperationException(m.getName());
  });
 }
 private static DataSource runtime(){return source(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}

 private static final String K=Base64.getEncoder().encodeToString(new byte[]{1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32});
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final UUID clin=UUID.randomUUID(),noCare=UUID.randomUUID(),revoked=UUID.randomUUID(),offShift=UUID.randomUUID(),stranger=UUID.randomUUID(),approver=UUID.randomUUID();
 private final UUID patient=UUID.randomUUID(),otherPatient=UUID.randomUUID();
 private final String rosterUser="prod_root_roster_"+UUID.randomUUID().toString().substring(0,8);
 private final Set<UUID> consented=ConcurrentHashMap.newKeySet();
 private static final String CAPS="patient:read,encounter.provision,encounter.write,encounter.read,encounter.audit.read,encounter.assign,bed:read";

 private KeyPair idpKey,unpinnedKey;private String kid="pinned-key-0001",thumb;
 private HttpsServer jwksServer;private String issuer;private SSLContext tls;
 private volatile String jwksBody;
 private final HttpClient client=HttpClient.newHttpClient();
 private Path dir;

 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.execute();}}

 private static String b64(byte[] b){return Base64.getUrlEncoder().withoutPadding().encodeToString(b);}
 private static byte[] unsigned(BigInteger v){byte[] a=v.toByteArray();return a.length>1&&a[0]==0?Arrays.copyOfRange(a,1,a.length):a;}
 private static String n(KeyPair k){return b64(unsigned(((RSAPublicKey)k.getPublic()).getModulus()));}
 private static String jwk(String kid,KeyPair k){return "{\"kty\":\"RSA\",\"use\":\"sig\",\"alg\":\"RS256\",\"kid\":\""+kid+"\",\"n\":\""+n(k)+"\",\"e\":\"AQAB\"}";}
 private static String thumbprint(KeyPair k)throws Exception{
  return b64(MessageDigest.getInstance("SHA-256").digest(("{\"e\":\"AQAB\",\"kty\":\"RSA\",\"n\":\""+n(k)+"\"}").getBytes(StandardCharsets.UTF_8)));
 }

 @BeforeAll void up()throws Exception{
  if(!on())return;
  var gen=KeyPairGenerator.getInstance("RSA");gen.initialize(2048);
  idpKey=gen.generateKeyPair();unpinnedKey=gen.generateKeyPair();thumb=thumbprint(idpKey);
  jwksBody="{\"keys\":["+jwk(kid,idpKey)+","+jwk("unpinned-key-0001",unpinnedKey)+"]}";
  dir=Files.createTempDirectory("prod-root-tls");
  Path p12=dir.resolve("tls.p12");
  String keytool=Path.of(System.getProperty("java.home"),"bin",System.getProperty("os.name").toLowerCase().contains("win")?"keytool.exe":"keytool").toString();
  var proc=new ProcessBuilder(keytool,"-genkeypair","-alias","tls","-keyalg","RSA","-keysize","2048","-dname","CN=localhost","-ext","san=dns:localhost,ip:127.0.0.1","-validity","2","-keystore",p12.toString(),"-storetype","PKCS12","-storepass","synthetic-pass").redirectErrorStream(true).start();
  proc.getInputStream().readAllBytes();assertEquals(0,proc.waitFor());
  KeyStore ks=KeyStore.getInstance("PKCS12");
  try(var in=new FileInputStream(p12.toFile())){ks.load(in,"synthetic-pass".toCharArray());}
  var kmf=KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());kmf.init(ks,"synthetic-pass".toCharArray());
  var tmf=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());tmf.init(ks);
  tls=SSLContext.getInstance("TLS");tls.init(kmf.getKeyManagers(),tmf.getTrustManagers(),null);
  jwksServer=HttpsServer.create(new InetSocketAddress("127.0.0.1",0),0);
  jwksServer.setHttpsConfigurator(new HttpsConfigurator(tls));
  jwksServer.createContext("/realm/jwks",x->{byte[] b=jwksBody.getBytes(StandardCharsets.UTF_8);x.sendResponseHeaders(200,b.length);x.getResponseBody().write(b);x.close();});
  jwksServer.start();
  issuer="https://localhost:"+jwksServer.getAddress().getPort()+"/realm";

  try(Connection c=admin()){
   exec(c,"CREATE SCHEMA IF NOT EXISTS medicuria_identity");
   for(String r:List.of("medicuria_identity_admin_runtime","medicuria_identity_grant_feed_reader"))
    exec(c,"DO $x$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+r+"') THEN CREATE ROLE "+r+" NOLOGIN NOSUPERUSER NOBYPASSRLS; END IF; END $x$");
   try(Statement s=c.createStatement()){
    s.execute(Files.readString(Path.of("../identity/db/workforce_grant_admin_v1.sql")));
    s.execute(Files.readString(Path.of("../identity/db/workforce_grant_feed_reader_v1.sql")));
    s.execute("CREATE ROLE "+rosterUser+" LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB PASSWORD 'synthetic-roster-only'");
    s.execute("GRANT medicuria_identity_grant_feed_reader TO "+rosterUser);
   }
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"PR1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"PR2-"+fac2);
   for(UUID p:List.of(patient,otherPatient))exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);
   grant(c,clin,fac,true,0);grant(c,noCare,fac,true,0);grant(c,revoked,fac,true,0);grant(c,offShift,fac,true,-8);
  }
  consented.add(patient);
 }
 private void grant(Connection c,UUID actor,UUID facility,boolean active,int shiftStartHoursOffset)throws SQLException{
  Instant now=Instant.now();
  Timestamp from=Timestamp.from(now.plus(Duration.ofHours(shiftStartHoursOffset-1))),until=Timestamp.from(now.plus(Duration.ofHours(shiftStartHoursOffset+1))),valid=Timestamp.from(now.plus(Duration.ofDays(1)));
  exec(c,"INSERT INTO medicuria_identity.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) VALUES(?,?,?,1,string_to_array(?,','),?,?,?,?,?,?)",
    cell,facility,actor,CAPS,active,from,until,valid,approver,"synthetic-roster");
 }
 @AfterAll void down()throws Exception{
  if(!on())return;
  if(jwksServer!=null)jwksServer.stop(0);
  try(Connection c=admin();Statement s=c.createStatement()){s.execute("DROP OWNED BY "+rosterUser+" CASCADE");s.execute("DROP ROLE "+rosterUser);}
 }

 private Map<String,String> config(int port){
  Map<String,String> e=new HashMap<>();
  e.put("MEDICURIA_DEPLOYMENT_PROFILE","nonproduction");
  e.put("MEDICURIA_CELL_ID",cell.toString());e.put("MEDICURIA_CELL_TENANT_ID",tenant.toString());
  e.put("MEDICURIA_CLINICAL_BIND","127.0.0.1");e.put("MEDICURIA_CLINICAL_PORT",Integer.toString(port));
  e.put("MEDICURIA_CLINICAL_DB_URL",env("MEDICURIA_CC_TEST_JDBC_URL"));e.put("MEDICURIA_CLINICAL_DB_USER",env("MEDICURIA_CC_TEST_DB_USER"));e.put("MEDICURIA_CLINICAL_DB_PASSWORD",env("MEDICURIA_CC_TEST_DB_PASSWORD"));
  e.put("MEDICURIA_ROSTER_DB_URL",env("MEDICURIA_CC_TEST_JDBC_URL"));e.put("MEDICURIA_ROSTER_DB_USER",rosterUser);e.put("MEDICURIA_ROSTER_DB_PASSWORD","synthetic-roster-only");
  e.put("MEDICURIA_OIDC_ISSUER",issuer);e.put("MEDICURIA_OIDC_AUDIENCE","medicuria-clinical");e.put("MEDICURIA_OIDC_JWKS_URI",issuer+"/jwks");e.put("MEDICURIA_OIDC_JWKS_PINS",kid+"="+thumb);e.put("MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS","3600");
  e.put("MEDICURIA_KMS_PROVIDER","file-nonprod");e.put(NonProductionFileKmsProvider.ACK_VARIABLE,NonProductionFileKmsProvider.ACK_PHRASE);
  e.put("MEDICURIA_NONPROD_KMS_KEYS","nonprod-long="+K+";nonprod-triage="+K+";nonprod-fp="+K+";nonprod-q="+K);
  e.put("MEDICURIA_KMS_LONGITUDINAL_KEY_ID","nonprod-long");e.put("MEDICURIA_KMS_TRIAGE_KEY_ID","nonprod-triage");e.put("MEDICURIA_KMS_FINGERPRINT_KEY_ID","nonprod-fp");e.put("MEDICURIA_KMS_QUARANTINE_KEY_ID","nonprod-q");
  e.put("MEDICURIA_M32_PROVIDER","test-consent");e.put("MEDICURIA_CARE_SCOPE_PROVIDER","test-care");
  return e;
 }
 private ProductionPorts ports(){
  var builtin=new NonProductionFileKmsProvider.Factory();
  ConsentEvidencePort.Factory consent=new ConsentEvidencePort.Factory(){
   public String name(){return "test-consent";}
   public ConsentEvidencePort create(Map<String,String> env){return (a,p,c,n)->consented.contains(p)?Optional.of(new ConsentEvidencePort.Decision(true,true,n.plusSeconds(300))):Optional.empty();}
  };
  PatientCareScopePort.Factory care=new PatientCareScopePort.Factory(){
   public String name(){return "test-care";}
   public PatientCareScopePort create(Map<String,String> env){return (id,n)->id.actor().equals(noCare)?Set.of():Set.of(patient,otherPatient);}
  };
  return new ProductionPorts(Map.of(builtin.name(),builtin),Map.of(consent.name(),consent),Map.of(care.name(),care));
 }
 /** A clock with a sub-microsecond part, as Linux on JDK 25 produces. The root must truncate it or the second command on an encounter fails. */
 private static final Clock NANO=new Clock(){
  public ZoneId getZone(){return ZoneOffset.UTC;}
  public Clock withZone(ZoneId z){return this;}
  public Instant instant(){return Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS).plusNanos(789);}
 };
 private HttpServer boot(Map<String,String> e)throws Exception{
  var cfg=ProductionConfig.fromEnvironment(e);
  return ProductionCompositionRoot.start(cfg,ports(),runtime(),source(env("MEDICURIA_CC_TEST_JDBC_URL"),rosterUser,"synthetic-roster-only"),PinnedJwksVerifier.https(tls),NANO);
 }
 private static int freePort()throws Exception{try(var s=new java.net.ServerSocket(0)){return s.getLocalPort();}}
 private String refuse(Map<String,String> e,DataSource clinical,DataSource rosterDb){
  return assertThrows(ProductionStartupRefused.class,()->ProductionCompositionRoot.assemble(ProductionConfig.fromEnvironment(e),ports(),clinical,rosterDb,PinnedJwksVerifier.https(tls),Clock.systemUTC())).code();
 }

 private String sign(KeyPair key,String keyId,Map<String,Object> claims)throws Exception{
  String header="{\"alg\":\"RS256\",\"typ\":\"at+jwt\",\"kid\":\""+keyId+"\"}";
  StringBuilder b=new StringBuilder("{");
  for(var c:claims.entrySet()){
   if(b.length()>1)b.append(',');
   b.append('"').append(c.getKey()).append("\":");
   b.append(c.getValue() instanceof String s?"\""+s+"\"":String.valueOf(c.getValue()));
  }
  String input=b64(header.getBytes(StandardCharsets.UTF_8))+"."+b64(b.append('}').toString().getBytes(StandardCharsets.UTF_8));
  var sig=Signature.getInstance("SHA256withRSA");sig.initSign(key.getPrivate());sig.update(input.getBytes(StandardCharsets.US_ASCII));
  return input+"."+b64(sig.sign());
 }
 private Map<String,Object> claims(UUID actor,UUID facility){
  long now=Instant.now().getEpochSecond();
  Map<String,Object> c=new LinkedHashMap<>();
  c.put("iss",issuer);c.put("aud","medicuria-clinical");c.put("sub",actor.toString());c.put("tenant_id",tenant.toString());c.put("facility_id",facility.toString());
  c.put("jti",UUID.randomUUID().toString().replace("-",""));c.put("iat",now);c.put("nbf",now);c.put("exp",now+600);c.put("auth_time",now);c.put("mfa",true);
  return c;
 }
 private String tok(UUID actor)throws Exception{return sign(idpKey,kid,claims(actor,fac));}
 private HttpResponse<String> call(int port,String method,String path,String token,String body)throws Exception{
  var b=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+path));
  if(token!=null)b.header("Authorization","Bearer "+token);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String enc(UUID p,UUID e,String r){return "/api/v1/clinical/patients/"+p+"/encounters/"+e+"/"+r;}
 private static String prov(UUID p,UUID e){return enc(p,e,"provision");}
 private static String cmd(long rev,String op){return "{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedRevision\":"+rev+",\"operation\":\""+op+"\",\"inputs\":{}}";}

 @Test void readinessReportsARunningBedProjectionWorker()throws Exception{
  Assumptions.assumeTrue(on());
  int port=freePort();var e=config(port);
  e.put("MEDICURIA_OUTBOX_DB_URL",env("MEDICURIA_CC_TEST_JDBC_URL"));
  e.put("MEDICURIA_OUTBOX_DB_USER",Optional.ofNullable(env("MEDICURIA_CC_TEST_DISPATCHER_USER")).orElse("medicuria_outbox_dispatcher"));
  e.put("MEDICURIA_OUTBOX_DB_PASSWORD",Optional.ofNullable(env("MEDICURIA_CC_TEST_DISPATCHER_PASSWORD")).orElse("cc-ci-only"));
  var server=boot(e);
  try{var r=call(port,"GET","/health/ready",null,null);assertEquals(200,r.statusCode());assertTrue(r.body().contains("\"worker\":\"RUNNING\""),r.body());}
  finally{server.stop(0);}
 }

 @Test void servesTheEncounterJourneyOverHttpAndRestrictedPostgres()throws Exception{
  Assumptions.assumeTrue(on());
  int port=freePort();var server=boot(config(port));
  try{
   assertEquals(200,call(port,"GET","/health/live",null,null).statusCode());
   var readiness=call(port,"GET","/health/ready",null,null);
   assertEquals(200,readiness.statusCode(),"a missing bed projection worker never makes clinical writes unavailable");
   assertTrue(readiness.body().contains("\"status\":\"ready\"")&&readiness.body().contains("\"state\":\"NOT_RUNNING\""),readiness.body());
   assertEquals(404,call(port,"GET","/api/v1/not/a/route",tok(clin),null).statusCode());
   UUID e=UUID.randomUUID();
   var p=call(port,"POST",prov(patient,e),tok(clin),null);assertEquals(201,p.statusCode(),p.body());
   assertEquals(409,call(port,"POST",prov(patient,e),tok(clin),null).statusCode(),"provisioning is once only");
   var first=call(port,"POST",enc(patient,e,"commands"),tok(clin),cmd(0,"encounter.checkin"));assertEquals(200,first.statusCode(),first.body());
   var second=call(port,"POST",enc(patient,e,"commands"),tok(clin),cmd(1,"encounter.activate"));
   assertEquals(200,second.statusCode(),"a nanosecond clock would break the audit chain here: "+second.body());
   var sum=call(port,"GET",enc(patient,e,"summary"),tok(clin),null);assertEquals(200,sum.statusCode(),sum.body());
   assertTrue(sum.body().contains("ACTIVE"),sum.body());
   try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT revision,key_id,encrypted_snapshot FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id=?")){
    s.setObject(1,e);
    try(ResultSet r=s.executeQuery()){
     assertTrue(r.next());assertEquals(2,r.getLong(1));assertEquals("nonprod-long",r.getString(2));
     assertFalse(new String(r.getBytes(3),StandardCharsets.ISO_8859_1).contains("ACTIVE"),"the aggregate stays encrypted");
    }
   }
   // consent and care scope
   UUID e2=UUID.randomUUID();
   assertEquals(404,call(port,"POST",prov(otherPatient,e2),tok(clin),null).statusCode(),"no consent evidence for this patient");
   assertEquals(404,call(port,"POST",prov(patient,e2),tok(noCare),null).statusCode(),"patient outside the actor's care scope");
   assertEquals(404,call(port,"GET",enc(patient,e,"summary"),tok(noCare),null).statusCode());
  }finally{server.stop(0);}
 }

 @Test void tokensFromTheWrongIssuerOrKeyAreRefused()throws Exception{
  Assumptions.assumeTrue(on());
  int port=freePort();var server=boot(config(port));
  try{
   String path="/api/v1/clinical/wards/occupancy";
   assertEquals(200,call(port,"GET",path,tok(clin),null).statusCode(),"control: a correct token is admitted");
   assertEquals(401,call(port,"GET",path,null,null).statusCode());
   var wrongIss=claims(clin,fac);wrongIss.put("iss","https://other.synthetic.invalid/realm");
   assertEquals(401,call(port,"GET",path,sign(idpKey,kid,wrongIss),null).statusCode(),"wrong issuer");
   var wrongAud=claims(clin,fac);wrongAud.put("aud","some-other-api");
   assertEquals(401,call(port,"GET",path,sign(idpKey,kid,wrongAud),null).statusCode(),"wrong audience");
   assertEquals(401,call(port,"GET",path,sign(unpinnedKey,"unpinned-key-0001",claims(clin,fac)),null).statusCode(),"key is in the JWKS but not pinned");
   assertEquals(401,call(port,"GET",path,sign(unpinnedKey,kid,claims(clin,fac)),null).statusCode(),"pinned kid signed by another key");
   var expired=claims(clin,fac);long t=Instant.now().getEpochSecond()-7200;expired.put("iat",t);expired.put("nbf",t);expired.put("auth_time",t);expired.put("exp",t+600);
   assertEquals(401,call(port,"GET",path,sign(idpKey,kid,expired),null).statusCode(),"expired");
   var agedLogin=claims(clin,fac);agedLogin.put("auth_time",Instant.now().getEpochSecond()-600);
   assertEquals(200,call(port,"GET",path,sign(idpKey,kid,agedLogin),null).statusCode(),"a fresh token from a ten-minute-old login inside the limit");
   var staleLogin=claims(clin,fac);staleLogin.put("auth_time",Instant.now().getEpochSecond()-3700);
   assertEquals(401,call(port,"GET",path,sign(idpKey,kid,staleLogin),null).statusCode(),"login older than the limit");
   var noMfa=claims(clin,fac);noMfa.put("mfa",false);
   assertEquals(401,call(port,"GET",path,sign(idpKey,kid,noMfa),null).statusCode(),"no mfa");
   var extra=claims(clin,fac);extra.put("role","admin");
   assertEquals(401,call(port,"GET",path,sign(idpKey,kid,extra),null).statusCode(),"unknown claim");
   String good=tok(clin);String[] parts=good.split("\\.");
   String none=b64("{\"alg\":\"none\",\"typ\":\"at+jwt\",\"kid\":\"pinned-key-0001\"}".getBytes(StandardCharsets.UTF_8))+"."+parts[1]+".";
   assertEquals(401,call(port,"GET",path,none,null).statusCode(),"alg none");
   var tampered=claims(noCare,fac);
   assertEquals(401,call(port,"GET",path,parts[0]+"."+b64("{\"sub\":\"x\"}".getBytes(StandardCharsets.UTF_8))+"."+parts[2],null).statusCode(),"tampered payload");
   assertNotNull(tampered);
  }finally{server.stop(0);}
 }

 @Test void theRosterDecidesAdmissionOnEveryRequest()throws Exception{
  Assumptions.assumeTrue(on());
  int port=freePort();var server=boot(config(port));
  try{
   String path="/api/v1/clinical/wards/occupancy",token=tok(revoked);
   assertEquals(200,call(port,"GET",path,token,null).statusCode(),"control: active grant");
   try(Connection c=admin()){exec(c,"UPDATE medicuria_identity.workforce_grants SET active=false,revoked_at=clock_timestamp(),revoked_by=? WHERE cell_id=? AND facility_id=? AND actor_id=?",approver,cell,fac,revoked);}
   assertEquals(401,call(port,"GET",path,token,null).statusCode(),"revocation applies to an already-issued token on the next request");
   assertEquals(401,call(port,"GET",path,tok(offShift),null).statusCode(),"outside the shift window");
   assertEquals(401,call(port,"GET",path,tok(stranger),null).statusCode(),"no grant row");
   assertEquals(401,call(port,"GET",path,sign(idpKey,kid,claims(clin,fac2)),null).statusCode(),"grant is for another facility");
   var otherTenant=claims(clin,fac);otherTenant.put("tenant_id",UUID.randomUUID().toString());
   assertEquals(401,call(port,"GET",path,sign(idpKey,kid,otherTenant),null).statusCode(),"token for another tenant");
  }finally{server.stop(0);}
 }

 private static String disclosure(UUID actor,UUID tenant,UUID fac,UUID patient,String resource){
  return "{\"actorId\":\""+actor+"\",\"tenantId\":\""+tenant+"\",\"facilityId\":\""+fac+"\",\"patientId\":\""+patient+"\",\"resource\":\""+resource+"\",\"purpose\":\"TREATMENT\"}";
 }
 @Test void staffCellReadsBindToTheVerifiedActorAndDisclosuresFollowM32()throws Exception{
  Assumptions.assumeTrue(on());
  int port=freePort();var server=boot(config(port));
  try{
   var session=call(port,"GET","/api/v1/security/session",tok(clin),null);
   assertEquals(200,session.statusCode());assertTrue(session.body().contains(clin.toString())&&session.body().contains("patient:read"),session.body());
   assertEquals(401,call(port,"GET","/api/v1/security/session","not-a-token-value",null).statusCode());
   var context=call(port,"GET","/api/v1/facility/context",tok(clin),null);
   assertEquals(200,context.statusCode());assertTrue(context.body().contains(fac.toString()),context.body());
   var read=call(port,"GET","/api/v1/patients/"+patient,tok(clin),null);
   assertEquals(200,read.statusCode());assertTrue(read.body().contains("\"identityStatus\":\"provisional\""),read.body());
   assertEquals(404,call(port,"GET","/api/v1/patients/"+UUID.randomUUID(),tok(clin),null).statusCode(),"unknown patient");
   String path="/api/v1/security/patient-disclosure";
   var allow=call(port,"POST",path,tok(clin),disclosure(clin,tenant,fac,patient,"patient.demographics"));
   assertEquals(200,allow.statusCode(),allow.body());assertTrue(allow.body().contains("\"decision\":\"ALLOW\""));
   assertEquals(404,call(port,"POST",path,tok(clin),disclosure(clin,tenant,fac,otherPatient,"patient.demographics")).statusCode(),"no M32 consent for this patient");
   assertEquals(404,call(port,"POST",path,tok(clin),disclosure(noCare,tenant,fac,patient,"patient.demographics")).statusCode(),"body actor must equal the verified actor");
   assertEquals(404,call(port,"POST",path,tok(clin),disclosure(clin,UUID.randomUUID(),fac,patient,"patient.demographics")).statusCode(),"tenant cannot be asserted");
   assertEquals(400,call(port,"POST",path,tok(clin),disclosure(clin,tenant,fac,patient,"billing.records")).statusCode(),"unknown resource");
   assertEquals(400,call(port,"POST",path,tok(clin),"{}").statusCode());
   assertEquals(401,call(port,"POST",path,"not-a-token-value",disclosure(clin,tenant,fac,patient,"patient.demographics")).statusCode());
  }finally{server.stop(0);}
  var e=config(freePort());e.remove("MEDICURIA_M32_PROVIDER");
  int unconfigured=Integer.parseInt(e.get("MEDICURIA_CLINICAL_PORT"));
  var bare=boot(e);
  try{
   assertEquals(404,call(unconfigured,"POST","/api/v1/security/patient-disclosure",tok(clin),disclosure(clin,tenant,fac,patient,"patient.demographics")).statusCode(),"refused when M32 is not configured");
   assertEquals(200,call(unconfigured,"GET","/api/v1/facility/context",tok(clin),null).statusCode());
  }finally{bare.stop(0);}
 }

 /** Runs one identical request from n threads released together, returning every answer. */
 private List<HttpResponse<String>> race(int n,java.util.concurrent.Callable<HttpResponse<String>> call)throws Exception{
  var pool=java.util.concurrent.Executors.newFixedThreadPool(n);
  try{
   var start=new java.util.concurrent.CountDownLatch(1);
   var tasks=new ArrayList<java.util.concurrent.Future<HttpResponse<String>>>();
   for(int i=0;i<n;i++)tasks.add(pool.submit(()->{start.await();return call.call();}));
   start.countDown();
   var out=new ArrayList<HttpResponse<String>>();
   for(var t:tasks)out.add(t.get(60,java.util.concurrent.TimeUnit.SECONDS));
   return out;
  }finally{pool.shutdownNow();}
 }
 private static long statusCount(List<HttpResponse<String>> rs,int status){return rs.stream().filter(r->r.statusCode()==status).count();}

 @Test void repeatedAndConcurrentFacilityAndPatientReadsStayBoundToTheVerifiedActor()throws Exception{
  Assumptions.assumeTrue(on());
  int port=freePort();var server=boot(config(port));
  try{
   String token=tok(clin);
   var first=call(port,"GET","/api/v1/facility/context",token,null);assertEquals(200,first.statusCode());
   assertEquals(first.body(),call(port,"GET","/api/v1/facility/context",token,null).body(),"a repeated read answers the same");
   var facility=race(12,()->call(port,"GET","/api/v1/facility/context",tok(clin),null));
   assertEquals(12,statusCount(facility,200));assertTrue(facility.stream().allMatch(r->r.body().equals(first.body())));
   var mixed=race(16,()->call(port,"GET","/api/v1/patients/"+patient,tok(clin),null));
   assertEquals(16,statusCount(mixed,200));
   var outside=race(8,()->call(port,"GET","/api/v1/patients/"+UUID.randomUUID(),tok(clin),null));
   assertEquals(8,statusCount(outside,404),"unknown patients stay not found under load");
   var refused=race(8,()->call(port,"GET","/api/v1/facility/context","not-a-token-value",null));
   assertEquals(8,statusCount(refused,401));
  }finally{server.stop(0);}
 }

 @Test void disclosureDecisionsAreReevaluatedOnEveryRequestAndNeverCrossActors()throws Exception{
  Assumptions.assumeTrue(on());
  int port=freePort();var server=boot(config(port));
  String path="/api/v1/security/patient-disclosure",body=disclosure(clin,tenant,fac,patient,"patient.demographics");
  try{
   var allowed=race(12,()->call(port,"POST",path,tok(clin),body));
   assertEquals(12,statusCount(allowed,200));
   assertTrue(allowed.stream().allMatch(r->r.body().contains("\"decision\":\"ALLOW\"")&&r.body().contains(clin.toString())));
   // a captured request replayed by a different actor is refused, and a concurrent mix never leaks one actor's decision to the other
   assertEquals(404,call(port,"POST",path,tok(noCare),body).statusCode(),"replay by another actor");
   var other=race(8,()->call(port,"POST",path,tok(noCare),disclosure(noCare,tenant,fac,patient,"patient.demographics")));
   assertEquals(8,statusCount(other,404),"no care scope: refused under concurrency");
   UUID e=UUID.randomUUID();
   assertEquals(201,call(port,"POST",prov(patient,e),tok(clin),null).statusCode(),"the disclosure below is about a real encounter of this patient");
   String foreignBody="{\"actorId\":\""+clin+"\",\"tenantId\":\""+tenant+"\",\"facilityId\":\""+fac+"\",\"patientId\":\""+patient+"\",\"encounterId\":\""+UUID.randomUUID()+"\",\"resource\":\"encounter.summary\",\"purpose\":\"TREATMENT\"}";
   assertEquals(404,call(port,"POST","/api/v1/security/encounter-disclosure",tok(clin),foreignBody).statusCode(),"an encounter that is not this patient's is refused even with consent");
   String encounterBody="{\"actorId\":\""+clin+"\",\"tenantId\":\""+tenant+"\",\"facilityId\":\""+fac+"\",\"patientId\":\""+patient+"\",\"encounterId\":\""+e+"\",\"resource\":\"encounter.summary\",\"purpose\":\"TREATMENT\"}";
   assertEquals(200,call(port,"POST","/api/v1/security/encounter-disclosure",tok(clin),encounterBody).statusCode());
   // consent withdrawn between two identical requests: the next identical request is refused, so no decision is cached or replayed
   consented.remove(patient);
   try{
    assertEquals(404,call(port,"POST",path,tok(clin),body).statusCode(),"withdrawn consent applies to the next identical request");
    assertEquals(404,call(port,"POST","/api/v1/security/encounter-disclosure",tok(clin),encounterBody).statusCode());
    assertEquals(4,statusCount(race(4,()->call(port,"POST",path,tok(clin),body)),404));
   }finally{consented.add(patient);}
   assertEquals(200,call(port,"POST",path,tok(clin),body).statusCode(),"restored consent is honoured");
  }finally{consented.add(patient);server.stop(0);}
 }

 @Test void provisioningIsOnceOnlyUnderReplayAndRace()throws Exception{
  Assumptions.assumeTrue(on());
  int port=freePort();var server=boot(config(port));
  try{
   UUID e=UUID.randomUUID();
   var all=race(12,()->call(port,"POST",prov(patient,e),tok(clin),null));
   assertEquals(1,statusCount(all,201),"exactly one provisioning wins");
   assertEquals(11,statusCount(all,409),"every other request is a conflict");
   assertEquals(409,call(port,"POST",prov(patient,e),tok(clin),null).statusCode(),"a later replay stays a conflict");
   try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT count(*),max(revision) FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id=?")){
    s.setObject(1,e);try(ResultSet r=s.executeQuery()){assertTrue(r.next());assertEquals(1,r.getLong(1));assertEquals(0,r.getLong(2));}
   }
  }finally{server.stop(0);}
 }

 @Test void encounterCommandsReplayByCommandIdAndAdmitOneWinnerPerRevision()throws Exception{
  Assumptions.assumeTrue(on());
  int port=freePort();var server=boot(config(port));
  try{
   UUID e=UUID.randomUUID();
   assertEquals(201,call(port,"POST",prov(patient,e),tok(clin),null).statusCode());
   String id=UUID.randomUUID().toString();
   String checkin="{\"commandId\":\""+id+"\",\"expectedRevision\":0,\"operation\":\"encounter.checkin\",\"inputs\":{}}";
   var first=call(port,"POST",enc(patient,e,"commands"),tok(clin),checkin);assertEquals(200,first.statusCode(),first.body());
   var replay=call(port,"POST",enc(patient,e,"commands"),tok(clin),checkin);assertEquals(200,replay.statusCode(),replay.body());
   assertTrue(replay.body().contains("\"replay\":true"),replay.body());
   String replayedDifferently="{\"commandId\":\""+id+"\",\"expectedRevision\":1,\"operation\":\"encounter.activate\",\"inputs\":{}}";
   assertEquals(404,call(port,"POST",enc(patient,e,"commands"),tok(clin),replayedDifferently).statusCode(),"a reused command id with another payload is refused like any other forbidden command");
   var sameId=race(8,()->call(port,"POST",enc(patient,e,"commands"),tok(clin),checkin));
   assertEquals(8,statusCount(sameId,200),"replays of a committed command all answer the original result");
   assertTrue(sameId.stream().allMatch(r->r.body().contains("\"replay\":true")));
   var distinct=race(10,()->call(port,"POST",enc(patient,e,"commands"),tok(clin),cmd(1,"encounter.activate")));
   assertEquals(1,statusCount(distinct,200),"optimistic revision: exactly one of the racing commands wins");
   assertEquals(9,statusCount(distinct,409),"the others are conflicts");
   try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT revision FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id=?")){
    s.setObject(1,e);try(ResultSet r=s.executeQuery()){assertTrue(r.next());assertEquals(2,r.getLong(1),"check-in and one activation only");}
   }
  }finally{server.stop(0);}
 }

 @Test void unconfiguredConsentRefusesPatientRoutesButTheProcessServes()throws Exception{
  Assumptions.assumeTrue(on());
  var e=config(freePort());e.remove("MEDICURIA_M32_PROVIDER");e.remove("MEDICURIA_CARE_SCOPE_PROVIDER");
  int port=Integer.parseInt(e.get("MEDICURIA_CLINICAL_PORT"));
  var server=boot(e);
  try{
   assertEquals(200,call(port,"GET","/api/v1/clinical/wards/occupancy",tok(clin),null).statusCode(),"facility-level work does not depend on the port");
   assertEquals(404,call(port,"POST",prov(patient,UUID.randomUUID()),tok(clin),null).statusCode(),"refused without M32");
   assertEquals(404,call(port,"GET",enc(patient,UUID.randomUUID(),"summary"),tok(clin),null).statusCode(),"refused without M32");
  }finally{server.stop(0);}
 }

 @Test void gatedModulesStayDarkWithoutBothFlagAndReference()throws Exception{
  Assumptions.assumeTrue(on());
  String allergies="/api/v1/clinical/patients/"+patient+"/allergies",imaging="/api/v1/imaging/worklists/requests",nursing="/api/v1/clinical/nursing/tasks",medication="/api/v1/medication/worklists/orders",mar="/api/v1/clinical/patients/"+patient+"/medication-administration-record",lab="/api/v1/clinical/lab/worklist";
  int port=freePort();var server=boot(config(port));
  try{
   for(String p:List.of(allergies,imaging,nursing,medication,mar,lab)){
    var r=call(port,"GET",p,tok(clin),null);
    assertEquals(503,r.statusCode(),p);assertTrue(r.body().contains("module_not_authorized"),r.body());
   }
  }finally{server.stop(0);}
  var flagOnly=config(freePort());flagOnly.put("MEDICURIA_M07_ENABLED","true");flagOnly.put("MEDICURIA_M12_ENABLED","true");flagOnly.put("MEDICURIA_M10_ENABLED","true");flagOnly.put("MEDICURIA_M08_ENABLED","true");flagOnly.put("MEDICURIA_M09_ENABLED","true");flagOnly.put("MEDICURIA_M11_ENABLED","true");
  int p2=Integer.parseInt(flagOnly.get("MEDICURIA_CLINICAL_PORT"));server=boot(flagOnly);
  try{
   assertEquals(503,call(p2,"GET",allergies,tok(clin),null).statusCode(),"a flag without an authorization reference stays dark");
   assertEquals(503,call(p2,"GET",imaging,tok(clin),null).statusCode());
   assertEquals(503,call(p2,"GET",nursing,tok(clin),null).statusCode());
   assertEquals(503,call(p2,"GET",medication,tok(clin),null).statusCode());
   assertEquals(503,call(p2,"GET",mar,tok(clin),null).statusCode());
   assertEquals(503,call(p2,"GET",lab,tok(clin),null).statusCode());
  }finally{server.stop(0);}
  var open=config(freePort());open.put("MEDICURIA_M07_ENABLED","true");open.put("MEDICURIA_M07_AUTHORIZATION_REF","synthetic-ref-0001");open.put("MEDICURIA_M12_ENABLED","true");open.put("MEDICURIA_M12_AUTHORIZATION_REF","synthetic-ref-0001");open.put("MEDICURIA_M10_ENABLED","true");open.put("MEDICURIA_M10_AUTHORIZATION_REF","synthetic-ref-0001");open.put("MEDICURIA_M08_ENABLED","true");open.put("MEDICURIA_M08_AUTHORIZATION_REF","synthetic-ref-0001");open.put("MEDICURIA_M09_ENABLED","true");open.put("MEDICURIA_M09_AUTHORIZATION_REF","synthetic-ref-0001");open.put("MEDICURIA_M11_ENABLED","true");open.put("MEDICURIA_M11_AUTHORIZATION_REF","synthetic-ref-0001");
  // An open M11 needs its scheduled critical-result sweep (synthetic identity and facility; the interval is a test value, not a hospital setting).
  open.put("MEDICURIA_M11_CRITICAL_SWEEP_ACTOR_ID",UUID.randomUUID().toString());open.put("MEDICURIA_M11_CRITICAL_SWEEP_FACILITIES",UUID.randomUUID().toString());open.put("MEDICURIA_M11_CRITICAL_SWEEP_SECONDS","900");
  int p3=Integer.parseInt(open.get("MEDICURIA_CLINICAL_PORT"));server=boot(open);
  try{
   for(String p:List.of(allergies,imaging,nursing,medication,mar,lab))assertNotEquals(503,call(p3,"GET",p,tok(clin),null).statusCode(),"the gate opens with both inputs: "+p);
  }finally{server.stop(0);}
 }

 @Test void everyMountedRouteHasExactlyOneOwner()throws Exception{
  Assumptions.assumeTrue(on());
  var a=ProductionCompositionRoot.assemble(ProductionConfig.fromEnvironment(config(18999)),ports(),runtime(),source(env("MEDICURIA_CC_TEST_JDBC_URL"),rosterUser,"synthetic-roster-only"),PinnedJwksVerifier.https(tls),Clock.systemUTC());
  var router=(ProductionRouter)a.router();
  UUID u=UUID.randomUUID();
  Map<String,String> samples=new LinkedHashMap<>();
  samples.put("/health/ready","health");
  samples.put("/api/v1/security/session","staff-cell");
  samples.put("/api/v1/facility/context","staff-cell");
  samples.put("/api/v1/patients/"+u,"staff-cell");
  samples.put("/api/v1/security/patient-disclosure","staff-cell");
  samples.put("/api/v1/security/encounter-disclosure","staff-cell");
  samples.put("/api/v1/clinical/adt/census","adt");
  samples.put("/api/v1/clinical/patients/"+u+"/allergies","allergies");
  samples.put("/api/v1/clinical/allergies/"+u,"allergies");
  samples.put(prov(u,u),"provisioning");
  samples.put(enc(u,u,"commands"),"longitudinal");
  samples.put(enc(u,u,"summary"),"longitudinal");
  samples.put("/api/v1/clinical/encounters/worklist","encounter-worklist");
  samples.put("/api/v1/clinical/patients","registry");
  samples.put("/api/v1/clinical/patients/"+u,"registry");
  samples.put("/api/v1/clinical/patients/"+u+"/demographics","registry");
  samples.put("/api/v1/clinical/wards","beds");
  samples.put("/api/v1/clinical/wards/occupancy","beds");
  samples.put("/api/v1/clinical/encounters/"+u+"/bed","beds");
  samples.put("/api/v1/clinical/encounters/"+u+"/diagnoses","diagnoses");
  samples.put("/api/v1/clinical/encounters/"+u+"/attachments","attachments");
  samples.put("/api/v1/clinical/observation-policies","observation-governance");
  samples.put("/api/v1/clinical/observation-quarantine","observation-governance");
  samples.put("/api/v1/triage/emergency-intake","triage-emergency");
  samples.put("/api/v1/triage/acuity-policy","triage-acuity");
  samples.put("/api/v1/triage/patients/"+u+"/cases/"+u+"/intake","triage-intake");
  samples.put("/api/v1/triage/patients/"+u+"/cases/"+u+"/commands","triage-commands");
  samples.put("/api/v1/triage/patients/"+u+"/cases/"+u,"triage-read");
  samples.put("/api/v1/triage/patients/"+u+"/views/FACILITY_QUEUE","triage-worklist");
  samples.put("/api/v1/triage/patients/"+u+"/queue-annotations","triage-annotations");
  samples.put("/api/v1/clinical/nursing/tasks","nursing");
  samples.put("/api/v1/imaging/worklists/requests","imaging");
  samples.put("/api/v1/medication/worklists/orders","medication");
  samples.put("/api/v1/clinical/patients/"+u+"/medication-administration-record","dose-administration");
  samples.put("/api/v1/clinical/medication-dose-checks","dose-administration");
  samples.put("/api/v1/clinical/medication-administration-policies","dose-administration");
  samples.put("/api/v1/clinical/medication-administration-policies/2/approve","dose-administration");
  samples.put("/api/v1/clinical/safety-config/SAFETY_INPUT_REGISTRY","allergies");
  samples.put("/api/v1/clinical/safety-config/SAFETY_INPUT_REGISTRY/2/approve","allergies");
  samples.put("/api/v1/clinical/lab/worklist","laboratory");
  samples.forEach((path,owner)->assertEquals(List.of(owner),router.owners(URI.create(path)),path));
 }

 @Test void refusesToStartOnADatabaseOrKeysetItCannotTrust()throws Exception{
  Assumptions.assumeTrue(on());
  var roster=source(env("MEDICURIA_CC_TEST_JDBC_URL"),rosterUser,"synthetic-roster-only");
  var superuser=source(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));
  assertEquals("clinical_database_role_unrestricted",refuse(config(18998),superuser,roster));
  assertEquals("roster_database_role_unrestricted",refuse(config(18998),runtime(),superuser));
  assertEquals("roster_unavailable",refuse(config(18998),runtime(),runtime()),"the clinical runtime role cannot assume the roster reader role");
  assertEquals("clinical_database_unavailable",refuse(config(18998),source("jdbc:postgresql://127.0.0.1:1/none","x","x"),roster));

  var unpublished=config(18998);unpublished.put("MEDICURIA_OIDC_JWKS_PINS","some-other-kid-1="+thumb);
  assertEquals("oidc_jwks_unavailable",refuse(unpublished,runtime(),roster),"no pinned key published");
  var wrongThumb=config(18998);wrongThumb.put("MEDICURIA_OIDC_JWKS_PINS",kid+"="+thumbprint(unpinnedKey));
  assertEquals("oidc_jwks_unavailable",refuse(wrongThumb,runtime(),roster),"a pinned kid whose key differs fails the whole document");
  var unreachable=config(18998);unreachable.put("MEDICURIA_OIDC_ISSUER","https://localhost:1/realm");unreachable.put("MEDICURIA_OIDC_JWKS_URI","https://localhost:1/realm/jwks");
  assertEquals("oidc_jwks_unavailable",refuse(unreachable,runtime(),roster));
  var badKey=config(18998);badKey.put("MEDICURIA_KMS_LONGITUDINAL_KEY_ID","nonprod-absent");
  assertEquals("kms_key_unavailable",refuse(badKey,runtime(),roster));
  var badM32=config(18998);badM32.put("MEDICURIA_M32_PROVIDER","not-installed");
  assertEquals("m32_provider_unavailable",refuse(badM32,runtime(),roster));

  int port=freePort();var bad=config(port);bad.put("MEDICURIA_KMS_TRIAGE_KEY_ID","nonprod-absent");
  var cfg=ProductionConfig.fromEnvironment(bad);
  assertThrows(ProductionStartupRefused.class,()->ProductionCompositionRoot.start(cfg,ports(),runtime(),roster,PinnedJwksVerifier.https(tls),Clock.systemUTC()));
  try(var s=new java.net.ServerSocket(port)){assertTrue(s.isBound(),"no port was left bound by the refused start");}
 }
}
