package org.medicuria.nutrition;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.*;
import java.net.URI;
import java.net.http.*;
import java.nio.file.*;
import java.security.*;
import java.security.interfaces.RSAPublicKey;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.SecurityFilterChain;

/**
 * M26 controller-level tests with REAL signed JWTs: resource-server filter, the production issuer/expiry/audience validator, claim contract,
 * permissions and the services against PostgreSQL 18.x as the restricted runtime role. Only the key source differs from production.
 * Opt-in via MEDICURIA_NUTRITION_PG_TEST=1. SYNTHETIC data only.
 */
@SpringBootTest(classes={Api.class,Platform.Errors.class,Db.class,Safety.class,OrderService.class,ProductionService.class,DeliveryService.class,
 WorklistService.class,PrintService.class,NutritionJwtHttpIntegrationTest.Cfg.class},webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,
 properties={"medicuria.nutrition.db-runtime-role=medicuria_nutrition_runtime","medicuria.nutrition.allergy-max-age-hours=24","medicuria.nutrition.meal-window-minutes=120"})
class NutritionJwtHttpIntegrationTest {
 static final String ISSUER="https://issuer.synthetic.test",AUDIENCE="medicuria-nutrition";
 static final UUID CELL=UUID.fromString("02600000-0000-4000-8000-000000000001"),FAC=UUID.fromString("02600000-0000-4000-8000-000000000002"),
  USER=UUID.fromString("02600000-0000-4000-8000-000000000003");
 static KeyPair KEYS,OTHER;
 static{
  try{KeyPairGenerator g=KeyPairGenerator.getInstance("RSA");g.initialize(2048);KEYS=g.generateKeyPair();OTHER=g.generateKeyPair();}
  catch(GeneralSecurityException e){throw new ExceptionInInitializerError(e);}
 }
 static String env(String n){return System.getenv(n);}
 @Configuration(proxyBeanMethods=false) @EnableAutoConfiguration @EnableWebSecurity
 static class Cfg {
  @Bean Clock clock(){return Clock.systemUTC();}
  @Bean ConsentEnforcement consent(){return new ConsentEnforcement(e->{});}
  @Bean javax.sql.DataSource dataSource(){
   return new DriverManagerDataSource(env("MEDICURIA_NUTRITION_TEST_JDBC_URL"),"medicuria_nutrition_runtime",
    System.getenv().getOrDefault("MEDICURIA_NUTRITION_TEST_DB_PASSWORD","m26-ci-only"));
  }
  @Bean SecurityFilterChain chain(HttpSecurity http)throws Exception{
   http.csrf(AbstractHttpConfigurer::disable).sessionManagement(s->s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
    .authorizeHttpRequests(a->a.anyRequest().authenticated()).oauth2ResourceServer(o->o.jwt(Customizer.withDefaults()));
   return http.build();
  }
  @Bean JwtDecoder decoder(){
   NimbusJwtDecoder d=NimbusJwtDecoder.withPublicKey((RSAPublicKey)KEYS.getPublic()).build();
   d.setJwtValidator(Platform.Security.validator(ISSUER,AUDIENCE));
   return d;
  }
 }
 @LocalServerPort int port;
 final HttpClient client=HttpClient.newHttpClient();
 JdbcTemplate admin;

 @BeforeEach void setup()throws Exception{
  assumeTrue("1".equals(env("MEDICURIA_NUTRITION_PG_TEST")));
 }
 @BeforeAll static void schema()throws Exception{
  assumeTrue("1".equals(env("MEDICURIA_NUTRITION_PG_TEST")));
  var ads=new DriverManagerDataSource(env("MEDICURIA_NUTRITION_TEST_JDBC_URL"),env("MEDICURIA_NUTRITION_TEST_ADMIN_USER"),env("MEDICURIA_NUTRITION_TEST_ADMIN_PASSWORD"));
  var a=new JdbcTemplate(ads);
  a.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_nutrition_runtime') THEN "+
   "CREATE ROLE medicuria_nutrition_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD 'm26-ci-only'; END IF; END $$");
  a.execute("DROP SCHEMA IF EXISTS medicuria_nutrition CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted().toList())s.execute(Files.readString(f));
  }
 }

 String token(KeyPair key,String issuer,String audience,List<String> permissions,long grantSeconds,long expSeconds,Map<String,Object> extra,UUID cell,UUID facility)throws Exception{
  var claims=new JWTClaimsSet.Builder().issuer(issuer).audience(audience).subject(USER.toString())
   .issueTime(java.util.Date.from(Instant.now().minusSeconds(5))).expirationTime(java.util.Date.from(Instant.now().plusSeconds(expSeconds)))
   .claim("medicuria_cell",cell.toString()).claim("medicuria_facility",facility.toString()).claim("medicuria_permissions",permissions)
   .claim("medicuria_grant_expires",Instant.now().getEpochSecond()+grantSeconds);
  extra.forEach(claims::claim);
  var jwt=new SignedJWT(new JWSHeader(JWSAlgorithm.RS256),claims.build());
  jwt.sign(new RSASSASigner(key.getPrivate()));
  return jwt.serialize();
 }
 String good(String...permissions)throws Exception{return token(KEYS,ISSUER,AUDIENCE,List.of(permissions),600,600,Map.of(),CELL,FAC);}
 HttpResponse<String> call(String method,String path,String bearer,String body)throws Exception{
  var b=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+path));
  if(bearer!=null)b.header("Authorization","Bearer "+bearer);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());
  else b.header("Content-Type","application/json").header("Idempotency-Key",UUID.randomUUID().toString()).method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 JdbcTemplate admin(){
  if(admin==null)admin=new JdbcTemplate(new DriverManagerDataSource(env("MEDICURIA_NUTRITION_TEST_JDBC_URL"),env("MEDICURIA_NUTRITION_TEST_ADMIN_USER"),env("MEDICURIA_NUTRITION_TEST_ADMIN_PASSWORD")));
  return admin;
 }
 String context(int version,String ward){
  return "{\"sourceEventId\":\""+UUID.randomUUID()+"\",\"identityVersion\":"+version+",\"patientLabel\":\"SYNTHETIC-HTTP\",\"wardCode\":\""+ward+"\",\"bedCode\":\"B01\",\"admitted\":true,\"verifiedAt\":\""+Instant.now()+"\"}";
 }

 @Test void aValidSignedTokenReachesTheServiceAndEachPermissionIsEnforced()throws Exception{
  UUID patient=UUID.randomUUID();String feed="/api/v1/nutrition/feed/patients/"+patient+"/context";
  assertEquals(403,call("PUT",feed,good("m26:worklist_read"),context(1,"W1")).statusCode(),"a read grant cannot feed clinical context");
  var put=call("PUT",feed,good("m26:clinical_feed"),context(1,"W1"));assertEquals(200,put.statusCode(),put.body());
  assertTrue(put.headers().firstValue("Cache-Control").orElse("").contains("no-store"));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_nutrition.patient_context WHERE patient_ref=?",Long.class,patient));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_nutrition.audit_events WHERE aggregate_id=? AND action='FEED_APPLIED'",Long.class,patient));
  var list=call("GET","/api/v1/nutrition/worklist",good("m26:worklist_read"),null);
  assertEquals(200,list.statusCode(),list.body());assertTrue(list.body().contains(patient.toString()));
  assertEquals(403,call("GET","/api/v1/nutrition/worklist",good("m26:clinical_feed"),null).statusCode(),"feed grant does not read the worklist");
  var otherFacility=token(KEYS,ISSUER,AUDIENCE,List.of("m26:worklist_read"),600,600,Map.of(),CELL,UUID.randomUUID());
  var empty=call("GET","/api/v1/nutrition/worklist",otherFacility,null);
  assertEquals(200,empty.statusCode());assertFalse(empty.body().contains(patient.toString()),"another facility sees nothing");
  assertEquals(403,call("POST","/api/v1/nutrition/orders",good("m26:order_read"),
   "{\"patientRef\":\""+patient+"\"}").statusCode(),"read grant cannot prescribe");
 }

 @Test void forgedExpiredAndMisbehavingTokensNeverReachTheService()throws Exception{
  String path="/api/v1/nutrition/worklist";
  assertEquals(401,call("GET",path,null,null).statusCode(),"no token");
  assertEquals(401,call("GET",path,"not.a.jwt",null).statusCode(),"garbage");
  assertEquals(401,call("GET",path,token(OTHER,ISSUER,AUDIENCE,List.of("m26:worklist_read"),600,600,Map.of(),CELL,FAC),null).statusCode(),"signed by a different key");
  assertEquals(401,call("GET",path,token(KEYS,"https://evil.example",AUDIENCE,List.of("m26:worklist_read"),600,600,Map.of(),CELL,FAC),null).statusCode(),"wrong issuer");
  assertEquals(401,call("GET",path,token(KEYS,ISSUER,"another-service",List.of("m26:worklist_read"),600,600,Map.of(),CELL,FAC),null).statusCode(),"wrong audience");
  assertEquals(401,call("GET",path,token(KEYS,ISSUER,AUDIENCE,List.of("m26:worklist_read"),600,-60,Map.of(),CELL,FAC),null).statusCode(),"expired token");
  assertEquals(401,call("GET",path,token(KEYS,ISSUER,AUDIENCE,List.of("m26:worklist_read"),-10,600,Map.of(),CELL,FAC),null).statusCode(),"expired grant");
  assertEquals(401,call("GET",path,token(KEYS,ISSUER,AUDIENCE,List.of("m26:worklist_read"),3600,600,Map.of(),CELL,FAC),null).statusCode(),"grant longer than 15 minutes");
  assertEquals(403,call("GET",path,token(KEYS,ISSUER,AUDIENCE,List.of("m26:worklist_read","m26:root"),600,600,Map.of(),CELL,FAC),null).statusCode(),"unknown permission");
  assertEquals(401,call("GET",path,token(KEYS,ISSUER,AUDIENCE,List.of("m26:worklist_read"),600,600,Map.of("medicuria_facility","nope"),CELL,FAC),null).statusCode(),"malformed scope claim");
  var none=new PlainJWT(new JWTClaimsSet.Builder().issuer(ISSUER).audience(AUDIENCE).subject(USER.toString()).expirationTime(java.util.Date.from(Instant.now().plusSeconds(600))).build()).serialize();
  assertEquals(401,call("GET",path,none,null).statusCode(),"unsigned (alg none) token");
 }

 @Test void scopeCannotBeWidenedByClaimsHeadersOrBodyFields()throws Exception{
  UUID patient=UUID.randomUUID();String feed="/api/v1/nutrition/feed/patients/"+patient+"/context";
  String widened=token(KEYS,ISSUER,AUDIENCE,List.of("m26:worklist_read"),600,600,Map.of("role","ADMIN","scope","m26:clinical_feed"),CELL,FAC);
  assertEquals(403,call("PUT",feed,widened,context(1,"W1")).statusCode(),"extra role and scope claims grant nothing");
  var forged=call("PUT",feed,good("m26:clinical_feed"),context(1,"W1").replace("}",",\"facility\":\""+UUID.randomUUID()+"\",\"cell\":\""+UUID.randomUUID()+"\"}"));
  assertTrue(forged.statusCode()==400||forged.statusCode()==422,"unknown body fields are refused, never used as scope: "+forged.statusCode());
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM medicuria_nutrition.patient_context WHERE patient_ref=?",Long.class,patient));
  var req=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/v1/nutrition/worklist")).header("Authorization","Bearer "+good("m26:worklist_read"))
   .header("X-Medicuria-Facility",UUID.randomUUID().toString()).header("X-Facility-Id",UUID.randomUUID().toString()).GET().build();
  assertEquals(200,client.send(req,HttpResponse.BodyHandlers.ofString()).statusCode());
  var noKey=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+feed)).header("Authorization","Bearer "+good("m26:clinical_feed"))
   .header("Content-Type","application/json").PUT(HttpRequest.BodyPublishers.ofString(context(5,"W1"))).build();
  assertEquals(422,client.send(noKey,HttpResponse.BodyHandlers.ofString()).statusCode(),"commands without an idempotency key are refused");
 }
 @Test void expirySweepAndPrintRoutesEnforcePermissionsAndNeverIssue()throws Exception{
  var sweep="/api/v1/nutrition/orders/expiry-sweep";
  assertEquals(401,call("POST",sweep,null,"{}").statusCode(),"no token");
  assertEquals(403,call("POST",sweep,good("m26:order_cancel"),"{}").statusCode(),"a clinical cancel grant cannot sweep");
  assertEquals(403,call("POST",sweep,good("m26:order_approve"),"{}").statusCode(),"approval grant cannot sweep");
  var ok=call("POST",sweep,good("m26:order_expire"),"{\"limit\":10}");
  assertEquals(200,ok.statusCode(),ok.body());assertTrue(ok.body().contains("\"expired\":0"),ok.body());
  assertEquals(422,call("POST",sweep,good("m26:order_expire"),"{\"limit\":9999}").statusCode(),"limit is bounded");
  UUID id=UUID.randomUUID();
  assertEquals(403,call("GET","/api/v1/nutrition/print/orders/"+id,good("m26:worklist_read"),null).statusCode());
  assertEquals(404,call("GET","/api/v1/nutrition/print/orders/"+id,good("m26:order_read"),null).statusCode(),"unknown or foreign order is not disclosed");
  assertEquals(403,call("GET","/api/v1/nutrition/print/trays/"+id,good("m26:order_read"),null).statusCode());
  assertEquals(404,call("GET","/api/v1/nutrition/print/trays/"+id,good("m26:delivery_read"),null).statusCode());
 }
}
