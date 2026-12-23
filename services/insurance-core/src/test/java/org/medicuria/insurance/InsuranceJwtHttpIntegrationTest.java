package org.medicuria.insurance;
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
 * M20 controller-level tests with REAL signed JWTs: the HTTP stack (resource-server filter, the production issuer/expiry/audience validator,
 * claim contract, permission checks, store) against PostgreSQL as the restricted runtime role. Only the key source differs from production
 * (a local RSA public key instead of OIDC discovery). Synthetic data only.
 */
@SpringBootTest(classes={InsuranceApi.class,InsuranceApplication.Errors.class,InsuranceJwtHttpIntegrationTest.Cfg.class},webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,
 properties={"medicuria.insurance.role=medicuria_insurance_runtime"})
class InsuranceJwtHttpIntegrationTest{
 static final String ISSUER="https://issuer.synthetic.test",AUDIENCE="medicuria-insurance";
 static final UUID CELL=UUID.fromString("20300000-0000-4000-8000-000000000001"),FAC=UUID.fromString("20300000-0000-4000-8000-000000000002"),
  CREATOR=UUID.fromString("20300000-0000-4000-8000-000000000006"),CHECKER=UUID.fromString("20300000-0000-4000-8000-000000000007");
 static KeyPair KEYS,OTHER;
 static{
  try{KeyPairGenerator g=KeyPairGenerator.getInstance("RSA");g.initialize(2048);KEYS=g.generateKeyPair();OTHER=g.generateKeyPair();}
  catch(GeneralSecurityException e){throw new ExceptionInInitializerError(e);}
 }
 @Configuration(proxyBeanMethods=false) @EnableAutoConfiguration @EnableWebSecurity
 static class Cfg{
  @Bean Clock clock(){return Clock.systemUTC();}
  @Bean javax.sql.DataSource dataSource(){
   return new DriverManagerDataSource(System.getenv("MEDICURIA_M20_TEST_JDBC_URL"),"medicuria_insurance_runtime","m20-ci-only");
  }
  @Bean InsuranceStore store(javax.sql.DataSource ds,Clock clock){
   return new InsuranceStore(new JdbcTemplate(ds),JsonMapper.builder().build(),new DataSourceTransactionManager(ds),clock,"medicuria_insurance_runtime",new BillingLedgerPort.Unavailable(),new PayerGateway.Unconfigured());
  }
  @Bean InsuranceRegisterStore register(InsuranceStore s,javax.sql.DataSource ds){
   return new InsuranceRegisterStore(s,new JdbcTemplate(ds),JsonMapper.builder().build(),false);
  }
  @Bean SecurityFilterChain chain(HttpSecurity http)throws Exception{
   http.csrf(AbstractHttpConfigurer::disable).sessionManagement(s->s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
    .authorizeHttpRequests(a->a.anyRequest().authenticated()).oauth2ResourceServer(o->o.jwt(Customizer.withDefaults()));
   return http.build();
  }
  @Bean JwtDecoder decoder(){
   NimbusJwtDecoder d=NimbusJwtDecoder.withPublicKey((RSAPublicKey)KEYS.getPublic()).build();
   d.setJwtValidator(InsuranceApplication.Security.validator(ISSUER,AUDIENCE));
   return d;
  }
 }
 @LocalServerPort int port;
 final HttpClient client=HttpClient.newHttpClient();
 JdbcTemplate admin;

 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M20_PG_TEST")));
  var adminDb=new DriverManagerDataSource(System.getenv("MEDICURIA_M20_TEST_JDBC_URL"),System.getenv("MEDICURIA_M20_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M20_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_insurance_runtime') THEN CREATE ROLE medicuria_insurance_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm20-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_insurance CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt((Path p)->Integer.parseInt(p.getFileName().toString().replaceAll("^V(\\d+)__.*$","$1")))).toList())s.execute(Files.readString(f));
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

 String payerBody(){return "{\"name\":\"Synthetic Payer\"}";}

 @Test void aValidSignedTokenReachesTheStoreAndEachPermissionIsEnforced()throws Exception{
  var created=call("POST","/api/v1/insurance/payers",good(CREATOR,"m20:configure","m20:read"),payerBody());
  assertEquals(201,created.statusCode(),created.body());
  assertTrue(created.headers().firstValue("Cache-Control").orElse("").contains("no-store"));
  assertEquals(200,call("GET","/api/v1/insurance/payers",good(CREATOR,"m20:read"),null).statusCode());
  assertEquals(403,call("GET","/api/v1/insurance/payers",good(CREATOR,"m20:configure"),null).statusCode(),"configure does not read");
  assertEquals(403,call("POST","/api/v1/insurance/payers",good(CREATOR,"m20:read"),payerBody()).statusCode(),"read does not configure");
  String id=created.body().replaceAll(".*\"id\":\"([^\"]+)\".*","$1");
  assertEquals(403,call("POST","/api/v1/insurance/payers/"+id+"/status",good(CHECKER,"m20:configure"),"{\"expectedVersion\":1,\"target\":\"ACTIVE\"}").statusCode(),"activation needs its own permission");
  assertEquals(422,call("POST","/api/v1/insurance/payers/"+id+"/status",good(CHECKER,"m20:payer_activate"),"{\"expectedVersion\":1,\"target\":\"ACTIVE\"}").statusCode(),"no configured codes: fail closed");
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.payers",Long.class),"refusals created nothing");
  var noKey=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/v1/insurance/payers")).header("Authorization","Bearer "+good(CREATOR,"m20:configure")).header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(payerBody())).build();
  assertEquals(422,client.send(noKey,HttpResponse.BodyHandlers.ofString()).statusCode(),"idempotency key is mandatory");
  var claim=call("POST","/api/v1/insurance/claims",good(CREATOR,"m20:claim_prepare"),"{\"encounterRef\":\""+UUID.randomUUID()+"\",\"coverageId\":\""+UUID.randomUUID()+"\"}");
  assertEquals(404,claim.statusCode(),"unknown coverage is not found (nothing invented)");
 }

 @Test void forgedExpiredAndMisbehavingTokensNeverReachTheStore()throws Exception{
  String body=payerBody();String url="/api/v1/insurance/payers";
  assertEquals(401,call("POST",url,null,body).statusCode(),"no token");
  assertEquals(401,call("POST",url,"not.a.jwt",body).statusCode(),"garbage");
  assertEquals(401,call("POST",url,token(OTHER,ISSUER,AUDIENCE,CREATOR,List.of("m20:configure"),600,600,Map.of()),body).statusCode(),"other key");
  assertEquals(401,call("POST",url,token(KEYS,"https://evil.example",AUDIENCE,CREATOR,List.of("m20:configure"),600,600,Map.of()),body).statusCode(),"wrong issuer");
  assertEquals(401,call("POST",url,token(KEYS,ISSUER,"another-service",CREATOR,List.of("m20:configure"),600,600,Map.of()),body).statusCode(),"wrong audience");
  assertEquals(401,call("POST",url,token(KEYS,ISSUER,AUDIENCE,CREATOR,List.of("m20:configure"),600,-60,Map.of()),body).statusCode(),"expired token");
  assertEquals(401,call("POST",url,token(KEYS,ISSUER,AUDIENCE,CREATOR,List.of("m20:configure"),-10,600,Map.of()),body).statusCode(),"expired grant");
  assertEquals(401,call("POST",url,token(KEYS,ISSUER,AUDIENCE,CREATOR,List.of("m20:configure"),3600,600,Map.of()),body).statusCode(),"grant over 15 minutes");
  assertEquals(403,call("POST",url,token(KEYS,ISSUER,AUDIENCE,CREATOR,List.of("m20:root"),600,600,Map.of()),body).statusCode(),"a right this service does not know gives nothing");
  assertEquals(401,call("POST",url,token(KEYS,ISSUER,AUDIENCE,CREATOR,List.of("m20:configure"),600,600,Map.of("medicuria_cell","not-a-uuid")),body).statusCode(),"malformed scope");
  var alg=new PlainJWT(new JWTClaimsSet.Builder().issuer(ISSUER).audience(AUDIENCE).subject(CREATOR.toString()).expirationTime(java.util.Date.from(Instant.now().plusSeconds(600))).build()).serialize();
  assertEquals(401,call("POST",url,alg,body).statusCode(),"alg none");
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.payers",Long.class));
 }

 @Test void roleOrScopeClaimsCannotWidenAuthority()throws Exception{
  String t=token(KEYS,ISSUER,AUDIENCE,CREATOR,List.of("m20:read"),600,600,Map.of("role","ADMIN","scope","m20:configure m20:settle"));
  assertEquals(403,call("POST","/api/v1/insurance/payers",t,payerBody()).statusCode());
  var r=call("POST","/api/v1/insurance/payers",good(CREATOR,"m20:configure"),"{\"name\":\"Scoped\",\"facility\":\""+UUID.randomUUID()+"\"}");
  assertTrue(r.statusCode()==400||r.statusCode()==201);
  assertEquals(FAC.toString(),admin.queryForList("SELECT facility_id::text FROM medicuria_insurance.payers",String.class).stream().findFirst().orElse(FAC.toString()),"scope came from the token");
 }
}
