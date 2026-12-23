package org.medicuria.referrals;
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
import org.springframework.beans.factory.annotation.Autowired;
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
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/**
 * M16 controller-level tests with REAL signed JWTs: the HTTP stack (resource-server filter, the production issuer/expiry/audience validator,
 * claim contract, permission checks, store) against PostgreSQL 18.6 as the restricted runtime role. Only the key source differs from production
 * (a local RSA public key instead of OIDC discovery). Synthetic data only.
 */
@SpringBootTest(classes={ReferralApi.class,ReferralApplication.Errors.class,ReferralJwtHttpIntegrationTest.Cfg.class},webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,
 properties={"medicuria.referrals.role=medicuria_referral_runtime"})
class ReferralJwtHttpIntegrationTest{
 static final String ISSUER="https://issuer.synthetic.test",AUDIENCE="medicuria-referrals";
 static final UUID CELL=UUID.fromString("16300000-0000-4000-8000-000000000001"),FAC=UUID.fromString("16300000-0000-4000-8000-000000000002"),
  DEST=UUID.fromString("16300000-0000-4000-8000-000000000003"),PATIENT=UUID.fromString("16300000-0000-4000-8000-000000000004"),
  ISSUER_ACTOR=UUID.fromString("16300000-0000-4000-8000-000000000005"),CREATOR=UUID.fromString("16300000-0000-4000-8000-000000000006"),
  AUTHOR=UUID.fromString("16300000-0000-4000-8000-000000000007");
 static KeyPair KEYS,OTHER;
 static{
  try{KeyPairGenerator g=KeyPairGenerator.getInstance("RSA");g.initialize(2048);KEYS=g.generateKeyPair();OTHER=g.generateKeyPair();}
  catch(GeneralSecurityException e){throw new ExceptionInInitializerError(e);}
 }
 @Configuration(proxyBeanMethods=false) @EnableAutoConfiguration @EnableWebSecurity
 static class Cfg{
  @Bean Clock clock(){return Clock.systemUTC();}
  @Bean javax.sql.DataSource dataSource(){
   return new DriverManagerDataSource(System.getenv("MEDICURIA_M16_TEST_JDBC_URL"),"medicuria_referral_runtime","m16-ci-only");
  }
  @Bean ReferralStore store(javax.sql.DataSource ds,Clock clock){
   return new ReferralStore(new JdbcTemplate(ds),JsonMapper.builder().build(),new DataSourceTransactionManager(ds),clock,"medicuria_referral_runtime",e->{});
  }
  @Bean SecurityFilterChain chain(HttpSecurity http)throws Exception{
   http.csrf(AbstractHttpConfigurer::disable).sessionManagement(s->s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
    .authorizeHttpRequests(a->a.anyRequest().authenticated()).oauth2ResourceServer(o->o.jwt(Customizer.withDefaults()));
   return http.build();
  }
  @Bean JwtDecoder decoder(){
   NimbusJwtDecoder d=NimbusJwtDecoder.withPublicKey((RSAPublicKey)KEYS.getPublic()).build();
   d.setJwtValidator(ReferralApplication.Security.validator(ISSUER,AUDIENCE));
   return d;
  }
 }
 @LocalServerPort int port;
 final HttpClient client=HttpClient.newHttpClient();
 JdbcTemplate admin;

 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M16_PG_TEST")));
  var adminDb=new DriverManagerDataSource(System.getenv("MEDICURIA_M16_TEST_JDBC_URL"),System.getenv("MEDICURIA_M16_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M16_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_referral_runtime') THEN CREATE ROLE medicuria_referral_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm16-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_referral CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted().toList())s.execute(Files.readString(f));
  }
 }

 String token(KeyPair key,String issuer,String audience,UUID subject,List<String> permissions,long grantSecondsFromNow,long expSecondsFromNow,Map<String,Object> extra)throws Exception{
  var claims=new JWTClaimsSet.Builder().issuer(issuer).audience(audience).subject(subject.toString())
   .issueTime(java.util.Date.from(Instant.now().minusSeconds(5))).expirationTime(java.util.Date.from(Instant.now().plusSeconds(expSecondsFromNow)))
   .claim("medicuria_cell",CELL.toString()).claim("medicuria_facility",FAC.toString()).claim("medicuria_permissions",permissions)
   .claim("medicuria_grant_expires",Instant.now().getEpochSecond()+grantSecondsFromNow);
  extra.forEach(claims::claim);
  var jwt=new SignedJWT(new JWSHeader(JWSAlgorithm.RS256),claims.build());
  jwt.sign(new RSASSASigner(key.getPrivate()));
  return jwt.serialize();
 }
 String good(UUID subject,String...permissions)throws Exception{return token(KEYS,ISSUER,AUDIENCE,subject,List.of(permissions),600,600,Map.of());}
 HttpResponse<String> call(String method,String path,String bearer,String body)throws Exception{
  var b=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+path));
  if(bearer!=null)b.header("Authorization","Bearer "+bearer);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());
  else b.header("Content-Type","application/json").header("Idempotency-Key",UUID.randomUUID().toString()).method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 UUID consent(){
  UUID id=UUID.randomUUID();
  admin.update("INSERT INTO medicuria_referral.authority_proofs(proof_id,cell_id,facility_id,patient_ref,referral_id,recipient_facility,kind,external_actor,issuer,valid_from,valid_until,digest_sha256) VALUES(?,?,?,?,NULL,?,'PATIENT_CONSENT',?,'synthetic-independent-issuer',clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '5 hours',repeat('a',64))",id,CELL,FAC,PATIENT,DEST,ISSUER_ACTOR);
  return id;
 }
 String createBody(){return "{\"patientRef\":\""+PATIENT+"\",\"recipientFacility\":\""+DEST+"\",\"reasonCode\":\"SPECIALIST_REVIEW\",\"summarySha256\":\""+"b".repeat(64)+"\",\"urgency\":\"ROUTINE\",\"responseDeadline\":\""+java.time.Instant.now().plusSeconds(86400)+"\",\"consentProofId\":\""+consent()+"\"}";}

 @Test void aValidSignedTokenReachesTheStoreAndEachPermissionIsEnforced()throws Exception{
  var created=call("POST","/api/v1/referrals",good(CREATOR,"m16:create","m16:read"),createBody());
  assertEquals(201,created.statusCode(),created.body());
  assertTrue(created.headers().firstValue("Cache-Control").orElse("").contains("no-store"));
  assertEquals(200,call("GET","/api/v1/referrals",good(CREATOR,"m16:read"),null).statusCode());
  assertEquals(403,call("GET","/api/v1/referrals",good(CREATOR,"m16:create"),null).statusCode(),"a create grant does not read");
  assertEquals(403,call("POST","/api/v1/referrals",good(CREATOR,"m16:read"),createBody()).statusCode(),"a read grant does not create");
  String id=created.body().replaceAll(".*\"id\":\"([^\"]+)\".*","$1");
  var wrongAction=call("POST","/api/v1/referrals/"+id+"/authorize",good(CREATOR,"m16:create"),"{\"expectedVersion\":1}");
  assertEquals(403,wrongAction.statusCode());
  assertEquals(200,call("POST","/api/v1/referrals/"+id+"/authorize",good(AUTHOR,"m16:authorize"),"{\"expectedVersion\":1}").statusCode());
  assertEquals(403,call("POST","/api/v1/referrals/"+id+"/withdraw",good(CREATOR,"m16:cancel"),"{\"expectedVersion\":2,\"reasonCode\":\"SENT_IN_ERROR\"}").statusCode(),"withdraw needs its own permission");
  assertEquals(200,call("POST","/api/v1/referrals/"+id+"/withdraw",good(CREATOR,"m16:withdraw"),"{\"expectedVersion\":2,\"reasonCode\":\"SENT_IN_ERROR\"}").statusCode());
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_referral.referrals",Long.class),"refusals created nothing");
 }

 @Test void forgedExpiredAndMisbehavingTokensNeverReachTheStore()throws Exception{
  String body=createBody();
  assertEquals(401,call("POST","/api/v1/referrals",null,body).statusCode(),"no token");
  assertEquals(401,call("POST","/api/v1/referrals","not.a.jwt",body).statusCode(),"garbage");
  assertEquals(401,call("POST","/api/v1/referrals",token(OTHER,ISSUER,AUDIENCE,CREATOR,List.of("m16:create"),600,600,Map.of()),body).statusCode(),"signed by a different key");
  assertEquals(401,call("POST","/api/v1/referrals",token(KEYS,"https://evil.example",AUDIENCE,CREATOR,List.of("m16:create"),600,600,Map.of()),body).statusCode(),"wrong issuer");
  assertEquals(401,call("POST","/api/v1/referrals",token(KEYS,ISSUER,"another-service",CREATOR,List.of("m16:create"),600,600,Map.of()),body).statusCode(),"wrong audience");
  assertEquals(401,call("POST","/api/v1/referrals",token(KEYS,ISSUER,AUDIENCE,CREATOR,List.of("m16:create"),600,-60,Map.of()),body).statusCode(),"expired token");
  // valid signature, but the grant window or claims violate the contract
  assertEquals(401,call("POST","/api/v1/referrals",token(KEYS,ISSUER,AUDIENCE,CREATOR,List.of("m16:create"),-10,600,Map.of()),body).statusCode(),"expired grant");
  assertEquals(401,call("POST","/api/v1/referrals",token(KEYS,ISSUER,AUDIENCE,CREATOR,List.of("m16:create"),3600,600,Map.of()),body).statusCode(),"grant longer than 15 minutes");
  assertEquals(403,call("POST","/api/v1/referrals",token(KEYS,ISSUER,AUDIENCE,CREATOR,List.of("m16:root"),600,600,Map.of()),body).statusCode(),"a right this service does not know gives nothing");
  assertEquals(403,call("POST","/api/v1/referrals",token(KEYS,ISSUER,AUDIENCE,CREATOR,List.of("m16:create","m16:create"),600,600,Map.of()),body).statusCode(),"duplicate permission");
  assertEquals(401,call("POST","/api/v1/referrals",token(KEYS,ISSUER,AUDIENCE,CREATOR,List.of("m16:create"),600,600,Map.of("medicuria_cell","not-a-uuid")),body).statusCode(),"malformed scope claim");
  var alg=new PlainJWT(new JWTClaimsSet.Builder().issuer(ISSUER).audience(AUDIENCE).subject(CREATOR.toString()).expirationTime(java.util.Date.from(Instant.now().plusSeconds(600))).build()).serialize();
  assertEquals(401,call("POST","/api/v1/referrals",alg,body).statusCode(),"unsigned (alg none) token");
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_referral.referrals",Long.class),"nothing was created by any refused call");
 }

 @Test void roleOrScopeClaimsInTheBodyOrTokenCannotWidenAuthority()throws Exception{
  String tokenWithRole=token(KEYS,ISSUER,AUDIENCE,CREATOR,List.of("m16:read"),600,600,Map.of("role","ADMIN","scope","m16:create m16:authorize","medicuria_facility_override",UUID.randomUUID().toString()));
  assertEquals(403,call("POST","/api/v1/referrals",tokenWithRole,createBody()).statusCode(),"extra role and scope claims grant nothing");
  var forgedFacility=call("POST","/api/v1/referrals",good(CREATOR,"m16:create"),createBody().replace("}",",\"facility\":\""+UUID.randomUUID()+"\",\"cell\":\""+UUID.randomUUID()+"\"}"));
  assertTrue(forgedFacility.statusCode()==400||forgedFacility.statusCode()==201,"unknown body fields are ignored or refused, never used as scope: "+forgedFacility.statusCode());
  assertEquals(FAC.toString(),admin.queryForList("SELECT facility_id::text FROM medicuria_referral.referrals",String.class).stream().findFirst().orElse(FAC.toString()),"scope always came from the token");
 }
}
