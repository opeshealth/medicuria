package org.medicuria.scheduling;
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

/**
 * M02 controller-level tests with REAL signed JWTs: resource-server filter, the production issuer/expiry/audience validator, claim contract,
 * permissions and the store against PostgreSQL 18.6 as the restricted runtime role. Only the key source differs from production.
 * Synthetic data only.
 */
@SpringBootTest(classes={SchedulingApi.class,IdentityProofVerifier.class,SchedulingApplication.Errors.class,SchedulingJwtHttpIntegrationTest.Cfg.class},webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT)
class SchedulingJwtHttpIntegrationTest{
 static final String ISSUER="https://issuer.synthetic.test",AUDIENCE="medicuria-scheduling";
 static final UUID CELL=UUID.fromString("02300000-0000-4000-8000-000000000001"),FAC=UUID.fromString("02300000-0000-4000-8000-000000000002"),
  ACTOR=UUID.fromString("02300000-0000-4000-8000-000000000003"),PATIENT=UUID.fromString("02300000-0000-4000-8000-000000000005"),
  ISSUER_ACTOR=UUID.fromString("02300000-0000-4000-8000-000000000004");
 static KeyPair KEYS,OTHER;
 static{
  try{KeyPairGenerator g=KeyPairGenerator.getInstance("RSA");g.initialize(2048);KEYS=g.generateKeyPair();OTHER=g.generateKeyPair();}
  catch(GeneralSecurityException e){throw new ExceptionInInitializerError(e);}
 }
 @Configuration(proxyBeanMethods=false) @EnableAutoConfiguration @EnableWebSecurity
 static class Cfg{
  @Bean Clock clock(){return Clock.systemUTC();}
  @Bean javax.sql.DataSource dataSource(){return new DriverManagerDataSource(System.getenv("MEDICURIA_M02_TEST_JDBC_URL"),"medicuria_schedule_runtime","m02-ci-only");}
  @Bean SchedulingStore store(javax.sql.DataSource ds,Clock clock){
   return new SchedulingStore(new JdbcTemplate(ds),JsonMapper.builder().build(),new DataSourceTransactionManager(ds),clock,"medicuria_schedule_runtime");
  }
  @Bean SecurityFilterChain chain(HttpSecurity http)throws Exception{
   http.csrf(AbstractHttpConfigurer::disable).sessionManagement(s->s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
    .authorizeHttpRequests(a->a.anyRequest().authenticated()).oauth2ResourceServer(o->o.jwt(Customizer.withDefaults()));
   return http.build();
  }
  @Bean JwtDecoder decoder(){
   NimbusJwtDecoder d=NimbusJwtDecoder.withPublicKey((RSAPublicKey)KEYS.getPublic()).build();
   d.setJwtValidator(SchedulingApplication.Security.validator(ISSUER,AUDIENCE));
   return d;
  }
 }
 @LocalServerPort int port;
 final HttpClient client=HttpClient.newHttpClient();
 JdbcTemplate admin;

 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M02_PG_TEST")));
  var root=new DriverManagerDataSource(System.getenv("MEDICURIA_M02_TEST_JDBC_URL"),System.getenv("MEDICURIA_M02_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M02_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(root);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_schedule_runtime') THEN CREATE ROLE medicuria_schedule_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm02-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_schedule CASCADE");
  try(Connection c=root.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt(p->Integer.parseInt(p.getFileName().toString().replaceAll("^[VR](\\d+).*","$1")))).toList())s.execute(Files.readString(f));
  }
 }

 String token(KeyPair key,String issuer,String audience,List<String> permissions,long grantSecondsFromNow,long expSecondsFromNow,Map<String,Object> extra)throws Exception{
  var claims=new JWTClaimsSet.Builder().issuer(issuer).audience(audience).subject(ACTOR.toString())
   .issueTime(java.util.Date.from(Instant.now().minusSeconds(5))).expirationTime(java.util.Date.from(Instant.now().plusSeconds(expSecondsFromNow)))
   .claim("medicuria_cell",CELL.toString()).claim("medicuria_facility",FAC.toString()).claim("medicuria_permissions",permissions)
   .claim("medicuria_grant_expires",Instant.now().getEpochSecond()+grantSecondsFromNow);
  extra.forEach(claims::claim);
  var jwt=new SignedJWT(new JWSHeader(JWSAlgorithm.RS256),claims.build());
  jwt.sign(new RSASSASigner(key.getPrivate()));
  return jwt.serialize();
 }
 String good(String...permissions)throws Exception{return token(KEYS,ISSUER,AUDIENCE,List.of(permissions),600,600,Map.of());}
 HttpResponse<String> call(String method,String path,String bearer,String body)throws Exception{
  var b=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+path));
  if(bearer!=null)b.header("Authorization","Bearer "+bearer);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());
  else b.header("Content-Type","application/json").header("Idempotency-Key",UUID.randomUUID().toString()).method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 static String id(HttpResponse<String> r){return r.body().replaceAll(".*\"id\":\"([^\"]+)\".*","$1");}
 String resourceBody(){return "{\"resourceCode\":\"ROOM_"+UUID.randomUUID().toString().substring(0,8).toUpperCase()+"\",\"resourceType\":\"ROOM\"}";}
 String slotBody(String resource,int offset){return "{\"resourceId\":\""+resource+"\",\"startsAt\":\""+Instant.now().plusSeconds(offset)+"\",\"endsAt\":\""+Instant.now().plusSeconds(offset+1800)+"\"}";}
 UUID proof(){
  UUID id=UUID.randomUUID();
  admin.update("INSERT INTO medicuria_schedule.patient_proofs(proof_id,cell_id,facility_id,patient_ref,issuer,approved_by,valid_from,valid_until) VALUES(?,?,?,?,'synthetic-patient-issuer',?,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '3 hours')",id,CELL,FAC,PATIENT,ISSUER_ACTOR);
  return id;
 }

 @Test void aValidSignedTokenReachesTheStoreAndEachPermissionIsEnforced()throws Exception{
  var res=call("POST","/api/v1/scheduling/resources",good("m02:resource_write"),resourceBody());assertEquals(201,res.statusCode(),res.body());
  assertTrue(res.headers().firstValue("Cache-Control").orElse("").contains("no-store"));
  String resource=id(res);
  assertEquals(403,call("POST","/api/v1/scheduling/resources",good("m02:read"),resourceBody()).statusCode(),"a read grant does not write");
  assertEquals(403,call("POST","/api/v1/scheduling/slots",good("m02:resource_write"),slotBody(resource,3600)).statusCode(),"resource_write does not publish slots");
  var slot=call("POST","/api/v1/scheduling/slots",good("m02:slot_publish"),slotBody(resource,3600));assertEquals(201,slot.statusCode(),slot.body());
  String booking="{\"patientRef\":\""+PATIENT+"\",\"proofId\":\""+proof()+"\",\"slotId\":\""+id(slot)+"\"}";
  assertEquals(403,call("POST","/api/v1/scheduling/appointments",good("m02:read"),booking).statusCode());
  var appt=call("POST","/api/v1/scheduling/appointments",good("m02:book"),booking);assertEquals(201,appt.statusCode(),appt.body());
  assertEquals(403,call("POST","/api/v1/scheduling/appointments/"+id(appt)+"/cancel",good("m02:book"),"{\"expectedVersion\":1}").statusCode(),"booking does not cancel");
  assertEquals(200,call("POST","/api/v1/scheduling/appointments/"+id(appt)+"/cancel",good("m02:cancel"),"{\"expectedVersion\":1}").statusCode());
  var avail=call("GET","/api/v1/scheduling/resources/"+resource+"/availability?from="+Instant.now()+"&to="+Instant.now().plusSeconds(86400)+"&limit=10",good("m02:read"),null);
  assertEquals(200,avail.statusCode(),avail.body());assertTrue(avail.body().contains(id(slot)),"the cancelled booking freed the slot");
  assertEquals(403,call("GET","/api/v1/scheduling/resources/"+resource+"/availability?from="+Instant.now()+"&to="+Instant.now().plusSeconds(86400),good("m02:book"),null).statusCode());
  assertEquals(200,call("GET","/api/v1/scheduling/slots/page?limit=5",good("m02:read"),null).statusCode());
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.appointments",Long.class),"refusals booked nothing");
 }

 @Test void forgedExpiredAndMisbehavingTokensNeverReachTheStore()throws Exception{
  String body=resourceBody();String path="/api/v1/scheduling/resources";
  assertEquals(401,call("POST",path,null,body).statusCode(),"no token");
  assertEquals(401,call("POST",path,"not.a.jwt",body).statusCode(),"garbage");
  assertEquals(401,call("POST",path,token(OTHER,ISSUER,AUDIENCE,List.of("m02:resource_write"),600,600,Map.of()),body).statusCode(),"signed by a different key");
  assertEquals(401,call("POST",path,token(KEYS,"https://evil.example",AUDIENCE,List.of("m02:resource_write"),600,600,Map.of()),body).statusCode(),"wrong issuer");
  assertEquals(401,call("POST",path,token(KEYS,ISSUER,"another-service",List.of("m02:resource_write"),600,600,Map.of()),body).statusCode(),"wrong audience");
  assertEquals(401,call("POST",path,token(KEYS,ISSUER,AUDIENCE,List.of("m02:resource_write"),600,-60,Map.of()),body).statusCode(),"expired token");
  assertEquals(401,call("POST",path,token(KEYS,ISSUER,AUDIENCE,List.of("m02:resource_write"),-10,600,Map.of()),body).statusCode(),"expired grant");
  assertEquals(401,call("POST",path,token(KEYS,ISSUER,AUDIENCE,List.of("m02:resource_write"),3600,600,Map.of()),body).statusCode(),"grant longer than 15 minutes");
  // A permission this service does not know gives nothing: alone it is refused, beside m02:read it does not open a write.
  assertEquals(403,call("POST",path,token(KEYS,ISSUER,AUDIENCE,List.of("m02:root"),600,600,Map.of()),body).statusCode(),"unknown permission");
  assertEquals(403,call("POST",path,token(KEYS,ISSUER,AUDIENCE,List.of("m02:read","m02:root"),600,600,Map.of()),body).statusCode(),"unknown permission beside a known one");
  assertEquals(403,call("POST",path,token(KEYS,ISSUER,AUDIENCE,List.of("m02:read","m02:read"),600,600,Map.of()),body).statusCode(),"a permission named twice is still only that permission");
  assertEquals(401,call("POST",path,token(KEYS,ISSUER,AUDIENCE,List.of("m02:resource_write"),600,600,Map.of("medicuria_facility","nope")),body).statusCode(),"malformed scope claim");
  var none=new PlainJWT(new JWTClaimsSet.Builder().issuer(ISSUER).audience(AUDIENCE).subject(ACTOR.toString()).expirationTime(java.util.Date.from(Instant.now().plusSeconds(600))).build()).serialize();
  assertEquals(401,call("POST",path,none,body).statusCode(),"unsigned (alg none) token");
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.resources",Long.class),"nothing was created by any refused call");
 }

 @Test void roleOrScopeClaimsAndBodyFieldsCannotWidenAuthority()throws Exception{
  String widened=token(KEYS,ISSUER,AUDIENCE,List.of("m02:read"),600,600,Map.of("role","ADMIN","scope","m02:resource_write","medicuria_facility_override",UUID.randomUUID().toString()));
  assertEquals(403,call("POST","/api/v1/scheduling/resources",widened,resourceBody()).statusCode(),"extra role and scope claims grant nothing");
  var forged=call("POST","/api/v1/scheduling/resources",good("m02:resource_write"),resourceBody().replace("}",",\"facility\":\""+UUID.randomUUID()+"\",\"cell\":\""+UUID.randomUUID()+"\"}"));
  assertTrue(forged.statusCode()==400||forged.statusCode()==201,"unknown body fields are ignored or refused, never used as scope: "+forged.statusCode());
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.resources WHERE facility_id<>?",Long.class,FAC),"scope always came from the token");
 }

 @Test void productionExtensionEndpointsEnforceEachPermissionAndFailClosedPortsAnswer503()throws Exception{
  String base="/api/v1/scheduling";
  String zone="{\"timeZone\":\"America/Toronto\"}";
  assertEquals(403,call("POST",base+"/facility/settings",good("m02:read"),zone).statusCode(),"read does not configure the facility");
  assertEquals(401,call("POST",base+"/facility/settings",null,zone).statusCode());
  var set=call("POST",base+"/facility/settings",good("m02:facility_settings"),zone);assertEquals(201,set.statusCode(),set.body());
  var got=call("GET",base+"/facility/settings",good("m02:read"),null);assertEquals(200,got.statusCode());assertTrue(got.body().contains("America/Toronto"));
  assertEquals(403,call("GET",base+"/facility/settings",good("m02:book"),null).statusCode());
  var res=call("POST",base+"/resources",good("m02:resource_write"),resourceBody());String resource=id(res);
  String rule="{\"resourceId\":\""+resource+"\",\"localStart\":\"09:00\",\"durationMinutes\":30,\"daysOfWeek\":[1,2,3,4,5,6,7],\"validFrom\":\""+java.time.LocalDate.now().plusDays(2)+"\",\"validUntil\":\""+java.time.LocalDate.now().plusDays(4)+"\"}";
  assertEquals(403,call("POST",base+"/recurrence-rules",good("m02:read"),rule).statusCode());
  var expanded=call("POST",base+"/recurrence-rules",good("m02:slot_publish"),rule);assertEquals(201,expanded.statusCode(),expanded.body());
  assertTrue(expanded.body().contains("\"slotsCreated\":3"),expanded.body());
  assertEquals(422,call("POST",base+"/recurrence-rules",good("m02:slot_publish"),rule.replace("09:00","99:99")).statusCode());
  String shift="{\"resourceId\":\""+resource+"\",\"staffRef\":\""+UUID.randomUUID()+"\",\"startsAt\":\""+Instant.now().plusSeconds(60)+"\",\"endsAt\":\""+Instant.now().plusSeconds(3600)+"\",\"qualifications\":[\"RN\"],\"source\":\"hr.roster\",\"sourceEventId\":\""+UUID.randomUUID()+"\"}";
  assertEquals(403,call("POST",base+"/roster/shifts",good("m02:book","m02:read"),shift).statusCode(),"only the roster feed grant ingests");
  assertEquals(201,call("POST",base+"/roster/shifts",good("m02:roster_ingest"),shift).statusCode());
  var listed=call("GET",base+"/roster/shifts?resourceId="+resource+"&from="+Instant.now()+"&to="+Instant.now().plusSeconds(86400),good("m02:read"),null);
  assertEquals(200,listed.statusCode(),listed.body());assertTrue(listed.body().contains("hr.roster"));
  var slot=call("POST",base+"/slots",good("m02:slot_publish"),slotBody(resource,7200));assertEquals(201,slot.statusCode(),slot.body());
  UUID proof=proof();
  String booking="{\"patientRef\":\""+PATIENT+"\",\"proofId\":\""+proof+"\",\"slotId\":\""+id(slot)+"\"}";
  var proxied=booking.replace("}",",\"proxyRef\":\""+UUID.randomUUID()+"\"}");
  var refused=call("POST",base+"/appointments",good("m02:book"),proxied);
  assertEquals(503,refused.statusCode(),refused.body());assertTrue(refused.body().contains("proxy_consent_unavailable"));
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.appointments",Long.class));
  var appt=call("POST",base+"/appointments",good("m02:book"),booking);assertEquals(201,appt.statusCode(),appt.body());
  String a=id(appt);
  var plain=call("GET",base+"/appointments",good("m02:read"),null);
  assertEquals(200,plain.statusCode());assertFalse(plain.body().contains(PATIENT.toString()),"default projection hides the patient reference");
  var privileged=call("GET",base+"/appointments/page?limit=5",good("m02:read","m02:read_patient"),null);
  assertEquals(200,privileged.statusCode());assertTrue(privileged.body().contains(PATIENT.toString()));
  assertEquals(403,call("POST",base+"/appointments/"+a+"/override",good("m02:book"),"{\"reasonCode\":\"CLINICAL_URGENCY\",\"expectedVersion\":1}").statusCode());
  var override=call("POST",base+"/appointments/"+a+"/override",good("m02:override_request"),"{\"reasonCode\":\"CLINICAL_URGENCY\",\"expectedVersion\":1}");
  assertEquals(503,override.statusCode(),override.body());assertTrue(override.body().contains("override_governance_unavailable"));
  assertEquals(503,call("POST",base+"/appointments/"+a+"/reminders",good("m02:remind"),"{}").statusCode(),"allowed while requested, but no channel is connected");
  assertEquals(422,call("POST",base+"/appointments/"+a+"/reminders",good("m02:remind"),"{\"method\":\"PIGEON\"}").statusCode(),"unknown method");
  assertEquals(200,call("POST",base+"/appointments/"+a+"/confirm",good("m02:confirm"),"{\"expectedVersion\":1}").statusCode());
  var reminder=call("POST",base+"/appointments/"+a+"/reminders",good("m02:remind"),"{}");
  assertEquals(503,reminder.statusCode(),reminder.body());assertTrue(reminder.body().contains("reminder_channel_unavailable"));
  assertEquals(403,call("POST",base+"/appointments/"+a+"/reminders",good("m02:book"),"{}").statusCode());
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.audit_events WHERE action IN('OVERRIDE_AUTHORIZED','REMINDER_REQUESTED')",Long.class));
 }
}
