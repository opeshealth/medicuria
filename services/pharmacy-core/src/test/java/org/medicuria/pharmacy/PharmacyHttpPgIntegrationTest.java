package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.*;
import java.net.URI;
import java.net.http.*;
import java.security.*;
import java.security.interfaces.RSAPublicKey;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.*;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.SecurityFilterChain;

/** Controller-level tests with REAL signed JWTs, the production validator, the real gate filter and PostgreSQL as the restricted role. The M08 port is the production refusal. */
@SpringBootTest(classes={Api.class,Platform.Errors.class,Db.class,SecondPersonService.class,ConfigService.class,StockService.class,DispenseService.class,ExceptionService.class,CountsCounsellingService.class,ReportsService.class,PharmacyHttpPgIntegrationTest.Cfg.class},
 webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={"medicuria.pharmacy.db-runtime-role=medicuria_pharmacy_runtime","medicuria.pharmacy.facility-zone=UTC"})
class PharmacyHttpPgIntegrationTest {
 static final String ISSUER="https://issuer.synthetic.test",AUDIENCE="medicuria-pharmacy";
 static final UUID CELL=UUID.fromString("01300000-0000-4000-8000-000000000001"),FAC=UUID.fromString("01300000-0000-4000-8000-000000000002"),USER=UUID.fromString("01300000-0000-4000-8000-000000000003");
 static final PgFixture.GateEnv ENV=new PgFixture.GateEnv();
 static final KeyPair KEYS,OTHER;
 static{
  try{KeyPairGenerator g=KeyPairGenerator.getInstance("RSA");g.initialize(2048);KEYS=g.generateKeyPair();OTHER=g.generateKeyPair();}
  catch(GeneralSecurityException e){throw new ExceptionInInitializerError(e);}
 }
 @Configuration(proxyBeanMethods=false) @EnableAutoConfiguration @EnableWebSecurity
 static class Cfg {
  @Bean Clock clock(){return Clock.systemUTC();}
  @Bean javax.sql.DataSource dataSource(){return PgFixture.runtime();}
  @Bean PharmacyModuleGate gate(){return new PharmacyModuleGate(ENV);}
  @Bean ReleaseAuthority authority(){return new ReleaseAuthority.Unavailable();}
  @Bean FilterRegistrationBean<PharmacyModuleGate.Filter> gateFilter(PharmacyModuleGate g){return Platform.gateRegistration(g);}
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
 @BeforeAll static void schema()throws Exception{assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));PgFixture.applySchema();}
 @BeforeEach void reset(){assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));ENV.values.clear();}

 String token(KeyPair key,List<String> grants,UUID facility)throws Exception{
  var claims=new JWTClaimsSet.Builder().issuer(ISSUER).audience(AUDIENCE).subject(USER.toString()).issueTime(Date.from(Instant.now().minusSeconds(5))).expirationTime(Date.from(Instant.now().plusSeconds(300)))
   .claim("medicuria_cell",CELL.toString()).claim("medicuria_facility",facility.toString()).claim("medicuria_permissions",grants).claim("medicuria_grant_expires",Instant.now().plusSeconds(300).getEpochSecond()).build();
  var jwt=new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).build(),claims);
  jwt.sign(new RSASSASigner(key.getPrivate()));
  return jwt.serialize();
 }
 HttpResponse<String> call(String method,String path,String bearer,String body,String idem)throws Exception{
  var b=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/v1/pharmacy"+path)).header("Content-Type","application/json");
  if(bearer!=null)b.header("Authorization","Bearer "+bearer);
  if(idem!=null)b.header("Idempotency-Key",idem);
  b.method(method,body==null?HttpRequest.BodyPublishers.noBody():HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 static void refusedDark(HttpResponse<String> r){assertEquals(503,r.statusCode(),r.body());assertTrue(r.body().contains("module_not_authorized"),r.body());}

 @Test void everyRouteIsDarkByDefaultAndEnablingNeedsBothSettings()throws Exception{
  String good=token(KEYS,List.of(Domain.Perm.READ),FAC);
  refusedDark(call("GET","/queue",null,null,null));
  refusedDark(call("GET","/queue",good,null,null));
  refusedDark(call("POST","/dispenses",good,"{}",UUID.randomUUID().toString()));
  refusedDark(call("GET","/config/PRODUCT_CONTROL",good,null,null));
  ENV.values.put(PharmacyModuleGate.ENABLED_ENV,"true");
  refusedDark(call("GET","/queue",good,null,null));
  ENV.values.clear();
  ENV.values.put(PharmacyModuleGate.AUTHORIZATION_REF_ENV,"SYNTHETIC-TEST-AUTH-0001");
  refusedDark(call("GET","/queue",good,null,null));
  ENV.enable();
  assertEquals(200,call("GET","/queue",good,null,null).statusCode());
  ENV.values.remove(PharmacyModuleGate.AUTHORIZATION_REF_ENV);
  refusedDark(call("GET","/queue",good,null,null));
 }

 @Test void enabledRoutesStillNeedAValidBearerGrantAndAClosedBody()throws Exception{
  ENV.enable();
  String read=token(KEYS,List.of(Domain.Perm.READ),FAC);
  assertEquals(401,call("GET","/queue",null,null,null).statusCode());
  assertEquals(401,call("GET","/queue",token(OTHER,List.of(Domain.Perm.READ),FAC),null,null).statusCode(),"forged signature");
  assertEquals(403,call("GET","/queue",token(KEYS,List.of("pharmacy.not_a_grant"),FAC),null,null).statusCode(),"unknown grant");
  var denied=call("POST","/dispenses",read,"{\"orderRef\":\""+UUID.randomUUID()+"\",\"productCode\":\"P\",\"quantity\":\"1\",\"unit\":\"U\",\"locationCode\":\"L\",\"substitutionId\":null}",UUID.randomUUID().toString());
  assertEquals(403,denied.statusCode(),denied.body());
  String reserve=token(KEYS,List.of(Domain.Perm.RESERVE),FAC);
  var extra=call("POST","/dispenses",reserve,"{\"orderRef\":\""+UUID.randomUUID()+"\",\"productCode\":\"P\",\"quantity\":\"1\",\"unit\":\"U\",\"locationCode\":\"L\",\"substitutionId\":null,\"facilityId\":\""+UUID.randomUUID()+"\"}",UUID.randomUUID().toString());
  assertEquals(400,extra.statusCode(),"scope can never come from the body: "+extra.body());
  var noKey=call("POST","/dispenses",reserve,"{\"orderRef\":\""+UUID.randomUUID()+"\",\"productCode\":\"P\",\"quantity\":\"1\",\"unit\":\"U\",\"locationCode\":\"L\",\"substitutionId\":null}",null);
  assertEquals(422,noKey.statusCode(),noKey.body());
  String stranger=token(KEYS,List.of(Domain.Perm.READ),UUID.randomUUID());
  assertEquals(404,call("GET","/dispenses/"+UUID.randomUUID(),stranger,null,null).statusCode());
 }

 @Test void withTheProductionPortNothingCanBeReleased()throws Exception{
  ENV.enable();
  String all=token(KEYS,List.of(Domain.Perm.RELEASE_REQUEST,Domain.Perm.RELEASE_CONSUME),FAC);
  assertEquals(404,call("POST","/dispenses/"+UUID.randomUUID()+"/release-request",all,null,UUID.randomUUID().toString()).statusCode(),"unknown dispense");
  assertEquals(503,Platform.Errors.status("release_authority_unavailable").value());
 }
}
