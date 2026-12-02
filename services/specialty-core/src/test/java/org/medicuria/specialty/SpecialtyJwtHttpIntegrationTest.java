package org.medicuria.specialty;
import java.net.URI;
import java.net.http.*;
import java.nio.file.*;
import java.security.*;
import java.security.interfaces.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.*;
import org.junit.jupiter.api.*;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.SecurityFilterChain;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/** Controller-level tests with REAL signed JWTs against PostgreSQL as the restricted runtime role. Synthetic data only. */
@SpringBootTest(classes={SpecialtyApi.class,SpecialtyApplication.Errors.class,SpecialtyJwtHttpIntegrationTest.Cfg.class},
 webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={"medicuria.specialty.role=medicuria_specialty_runtime"})
class SpecialtyJwtHttpIntegrationTest{
 static final String ISSUER="https://issuer.synthetic.test",AUDIENCE="medicuria-specialty";
 static final UUID CELL=UUID.fromString("17300000-0000-4000-8000-000000000001"),FAC=UUID.fromString("17300000-0000-4000-8000-000000000002"),
  MAKER=UUID.fromString("17300000-0000-4000-8000-000000000003"),CHECKER=UUID.fromString("17300000-0000-4000-8000-000000000004");
 static KeyPair KEYS,OTHER;
 static{
  try{KeyPairGenerator g=KeyPairGenerator.getInstance("RSA");g.initialize(2048);KEYS=g.generateKeyPair();OTHER=g.generateKeyPair();}
  catch(GeneralSecurityException e){throw new ExceptionInInitializerError(e);}
 }
 @Configuration(proxyBeanMethods=false) @EnableAutoConfiguration @EnableWebSecurity
 static class Cfg{
  @Bean Clock clock(){return Clock.systemUTC();}
  @Bean javax.sql.DataSource dataSource(){
   return new DriverManagerDataSource(System.getenv("MEDICURIA_M17_TEST_JDBC_URL"),"medicuria_specialty_runtime","m17-ci-only");
  }
  @Bean SpecialtyStore store(javax.sql.DataSource ds){
   return new SpecialtyStore(new JdbcTemplate(ds),JsonMapper.builder().build(),new DataSourceTransactionManager(ds),
    new SpecialtyApplication.PatientVerifier.FailClosed(),"medicuria_specialty_runtime");
  }
  @Bean SecurityFilterChain chain(HttpSecurity http)throws Exception{
   http.csrf(AbstractHttpConfigurer::disable).sessionManagement(s->s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
    .authorizeHttpRequests(a->a.anyRequest().authenticated()).oauth2ResourceServer(o->o.jwt(Customizer.withDefaults()));
   return http.build();
  }
  @Bean JwtDecoder decoder(){
   NimbusJwtDecoder d=NimbusJwtDecoder.withPublicKey((RSAPublicKey)KEYS.getPublic()).build();
   d.setJwtValidator(SpecialtyApplication.Security.validator(ISSUER,AUDIENCE));
   return d;
  }
 }
 @LocalServerPort int port;
 final HttpClient client=HttpClient.newHttpClient();
 JdbcTemplate admin;
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M17_PG_TEST")));
  var adminDb=new DriverManagerDataSource(System.getenv("MEDICURIA_M17_TEST_JDBC_URL"),System.getenv("MEDICURIA_M17_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M17_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_specialty_runtime') THEN CREATE ROLE medicuria_specialty_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm17-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_specialty CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted().toList())s.execute(Files.readString(f));
  }
 }
 String token(KeyPair key,String issuer,String audience,UUID subject,List<String> permissions,long grant,long exp)throws Exception{
  var claims=new JWTClaimsSet.Builder().issuer(issuer).audience(audience).subject(subject.toString())
   .issueTime(java.util.Date.from(Instant.now().minusSeconds(5))).expirationTime(java.util.Date.from(Instant.now().plusSeconds(exp)))
   .claim("medicuria_cell",CELL.toString()).claim("medicuria_facility",FAC.toString()).claim("medicuria_permissions",permissions)
   .claim("medicuria_grant_expires",Instant.now().getEpochSecond()+grant);
  var jwt=new SignedJWT(new JWSHeader(JWSAlgorithm.RS256),claims.build());
  jwt.sign(new RSASSASigner(key.getPrivate()));
  return jwt.serialize();
 }
 String good(UUID subject,String...p)throws Exception{return token(KEYS,ISSUER,AUDIENCE,subject,List.of(p),600,600);}
 HttpResponse<String> call(String method,String path,String bearer,String body)throws Exception{
  var b=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+path));
  if(bearer!=null)b.header("Authorization","Bearer "+bearer);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());
  else b.header("Content-Type","application/json").header("Idempotency-Key",UUID.randomUUID().toString()).method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 @Test void configurationFlowEnforcesEachPermissionAndIndependentApproval()throws Exception{
  String body="{\"packageCode\":\"CARDIOLOGY\",\"protocolRef\":\"SYNTHETIC-PROTOCOL\"}";
  assertEquals(403,call("POST","/api/v1/specialty/config/packages",good(MAKER,"m17:read"),body).statusCode());
  var created=call("POST","/api/v1/specialty/config/packages",good(MAKER,"m17:configure","m17:approve_config"),body);
  assertEquals(201,created.statusCode(),created.body());
  assertTrue(created.headers().firstValue("Cache-Control").orElse("").contains("no-store"));
  String id=created.body().replaceAll(".*\"id\":\"([^\"]+)\".*","$1");
  assertEquals(403,call("POST","/api/v1/specialty/config/packages/"+id+"/approve",good(MAKER,"m17:approve_config"),"{\"expectedVersion\":1}").statusCode(),"proposer cannot approve");
  assertEquals(403,call("POST","/api/v1/specialty/config/packages/"+id+"/approve",good(CHECKER,"m17:configure"),"{\"expectedVersion\":1}").statusCode(),"configure is not approve");
  assertEquals(200,call("POST","/api/v1/specialty/config/packages/"+id+"/approve",good(CHECKER,"m17:approve_config"),"{\"expectedVersion\":1}").statusCode());
  assertEquals(200,call("GET","/api/v1/specialty/config",good(CHECKER,"m17:read"),null).statusCode());
  assertEquals(403,call("GET","/api/v1/specialty/config",good(CHECKER,"m17:enrol"),null).statusCode());
  var enrol=call("POST","/api/v1/specialty/episodes",good(CHECKER,"m17:enrol"),"{\"patientRef\":\""+UUID.randomUUID()+"\",\"packageCode\":\"CARDIOLOGY\",\"pathwayId\":\""+UUID.randomUUID()+"\",\"responsibleClinician\":\""+UUID.randomUUID()+"\",\"episodeStart\":\"2026-11-08\"}");
  assertEquals(422,enrol.statusCode(),"production verifier is fail-closed: "+enrol.body());
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.episodes",Long.class));
 }
 @Test void forgedExpiredAndMisbehavingTokensNeverReachTheStore()throws Exception{
  String body="{\"packageCode\":\"CARDIOLOGY\",\"protocolRef\":\"SYNTHETIC-PROTOCOL\"}";
  String p="/api/v1/specialty/config/packages";
  assertEquals(401,call("POST",p,null,body).statusCode());
  assertEquals(401,call("POST",p,"not.a.jwt",body).statusCode());
  assertEquals(401,call("POST",p,token(OTHER,ISSUER,AUDIENCE,MAKER,List.of("m17:configure"),600,600),body).statusCode(),"other key");
  assertEquals(401,call("POST",p,token(KEYS,"https://evil.example",AUDIENCE,MAKER,List.of("m17:configure"),600,600),body).statusCode(),"issuer");
  assertEquals(401,call("POST",p,token(KEYS,ISSUER,"other",MAKER,List.of("m17:configure"),600,600),body).statusCode(),"audience");
  assertEquals(401,call("POST",p,token(KEYS,ISSUER,AUDIENCE,MAKER,List.of("m17:configure"),600,-60),body).statusCode(),"expired");
  assertEquals(401,call("POST",p,token(KEYS,ISSUER,AUDIENCE,MAKER,List.of("m17:configure"),-10,600),body).statusCode(),"expired grant");
  assertEquals(401,call("POST",p,token(KEYS,ISSUER,AUDIENCE,MAKER,List.of("m17:configure"),3600,600),body).statusCode(),"grant too long");
  assertEquals(403,call("POST",p,token(KEYS,ISSUER,AUDIENCE,MAKER,List.of("m17:configure","m17:root"),600,600),body).statusCode(),"unknown permission");
  var alg=new PlainJWT(new JWTClaimsSet.Builder().issuer(ISSUER).audience(AUDIENCE).subject(MAKER.toString()).expirationTime(java.util.Date.from(Instant.now().plusSeconds(600))).build()).serialize();
  assertEquals(401,call("POST",p,alg,body).statusCode(),"alg none");
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.package_activations",Long.class));
 }
}
