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

/** The statistics routes over HTTP with REAL signed JWTs, the production validator, the real gate filter and PostgreSQL as the restricted role. SYNTHETIC data only. */
@SpringBootTest(classes={StatisticsApi.class,StatisticsService.class,Platform.Errors.class,Db.class,StatisticsHttpPgIntegrationTest.Cfg.class},
 webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={"medicuria.pharmacy.db-runtime-role=medicuria_pharmacy_runtime","medicuria.pharmacy.facility-zone=UTC"})
class StatisticsHttpPgIntegrationTest {
 static final String ISSUER="https://issuer.synthetic.test",AUDIENCE="medicuria-pharmacy";
 static final UUID CELL=UUID.fromString("01310000-0000-4000-8000-000000000001"),FAC=UUID.fromString("01310000-0000-4000-8000-000000000002"),USER=UUID.fromString("01310000-0000-4000-8000-000000000003");
 static final PgFixture.GateEnv ENV=new PgFixture.GateEnv();
 static final KeyPair KEYS;
 static{
  try{KeyPairGenerator g=KeyPairGenerator.getInstance("RSA");g.initialize(2048);KEYS=g.generateKeyPair();}
  catch(GeneralSecurityException e){throw new ExceptionInInitializerError(e);}
 }
 @Configuration(proxyBeanMethods=false) @EnableAutoConfiguration @EnableWebSecurity
 static class Cfg {
  @Bean Clock clock(){return Clock.systemUTC();}
  @Bean javax.sql.DataSource dataSource(){return PgFixture.runtime();}
  @Bean PharmacyModuleGate gate(){return new PharmacyModuleGate(ENV);}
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

 String token(List<String> grants)throws Exception{
  var claims=new JWTClaimsSet.Builder().issuer(ISSUER).audience(AUDIENCE).subject(USER.toString()).issueTime(Date.from(Instant.now().minusSeconds(5))).expirationTime(Date.from(Instant.now().plusSeconds(300)))
   .claim("medicuria_cell",CELL.toString()).claim("medicuria_facility",FAC.toString()).claim("medicuria_permissions",grants).claim("medicuria_grant_expires",Instant.now().plusSeconds(300).getEpochSecond()).build();
  var jwt=new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).build(),claims);
  jwt.sign(new RSASSASigner(KEYS.getPrivate()));
  return jwt.serialize();
 }
 HttpResponse<String> get(String path,String bearer)throws Exception{
  var b=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/v1/pharmacy/statistics"+path)).GET();
  if(bearer!=null)b.header("Authorization","Bearer "+bearer);
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 static void refusedDark(HttpResponse<String> r){assertEquals(503,r.statusCode(),r.body());assertTrue(r.body().contains("module_not_authorized"),r.body());}

 @Test void theStatisticsRoutesAreDarkUntilTheModuleIsAuthorised()throws Exception{
  String good=token(List.of(Domain.Perm.STATISTICS_READ));
  refusedDark(get("",null));
  refusedDark(get("",good));
  refusedDark(get("/pharmacy?from=2026-12-01&to=2026-12-08",good));
  ENV.values.put(PharmacyModuleGate.ENABLED_ENV,"true");
  refusedDark(get("/pharmacy?from=2026-12-01&to=2026-12-08",good));
  ENV.enable();
  assertEquals(200,get("/pharmacy?from=2026-12-01&to=2026-12-08",good).statusCode());
 }

 @Test void enabledRoutesNeedTheStatisticsGrantAndAValidPeriod()throws Exception{
  ENV.enable();
  String good=token(List.of(Domain.Perm.STATISTICS_READ));
  assertEquals(401,get("/pharmacy?from=2026-12-01&to=2026-12-08",null).statusCode());
  var denied=get("/pharmacy?from=2026-12-01&to=2026-12-08",token(List.of(Domain.Perm.READ,Domain.Perm.DISPENSE)));
  assertEquals(403,denied.statusCode(),denied.body());assertTrue(denied.body().contains("permission_denied"),denied.body());
  assertEquals(403,get("",token(List.of(Domain.Perm.READ))).statusCode());
  var areas=get("",good);
  assertEquals(200,areas.statusCode(),areas.body());assertEquals("{\"areas\":[\"pharmacy\"]}",areas.body());

  var ok=get("/pharmacy?from=2026-12-01&to=2026-12-08&zone=Africa/Douala",good);
  assertEquals(200,ok.statusCode(),ok.body());
  assertEquals("no-store",ok.headers().firstValue("Cache-Control").orElse(""));
  for(String part:new String[]{"\"area\":\"pharmacy\"","\"from\":\"2026-12-01\"","\"to\":\"2026-12-08\"","\"zone\":\"Africa/Douala\"","\"cutoff\":\"","\"indicators\":[","\"notCaptured\":[","\"quality\":[",
    "{\"indicator\":\"pharmacy.prescriptions_received\",\"breakdown\":{},\"value\":\"0\",\"numerator\":null,\"denominator\":null,\"status\":\"OBSERVED\"}",
    "\"key\":\"pharmacy.tracer_medicines\"","\"reason\":\"NEEDS_HOSPITAL_DEFINITION\"","Quantité délivrée"})
   assertTrue(ok.body().contains(part),part+" in "+ok.body());
  assertTrue(get("/pharmacy?from=2026-12-01&to=2026-12-08",good).body().contains("\"zone\":\"UTC\""),"a missing zone is UTC");

  for(String bad:new String[]{"/pharmacy","/pharmacy?from=2026-12-01","/pharmacy?from=2026-12-08&to=2026-12-01","/pharmacy?from=2025-01-01&to=2026-12-01","/pharmacy?from=yesterday&to=today"}){
   var r=get(bad,good);
   assertEquals(400,r.statusCode(),bad+" "+r.body());assertTrue(r.body().contains("invalid_period"),r.body());
  }
  var zone=get("/pharmacy?from=2026-12-01&to=2026-12-08&zone=Mars/Olympus",good);
  assertEquals(400,zone.statusCode(),zone.body());assertTrue(zone.body().contains("invalid_zone"),zone.body());
  var unknown=get("/inpatient?from=2026-12-01&to=2026-12-08",good);
  assertEquals(404,unknown.statusCode(),unknown.body());assertTrue(unknown.body().contains("unknown_area"),unknown.body());
 }
}
