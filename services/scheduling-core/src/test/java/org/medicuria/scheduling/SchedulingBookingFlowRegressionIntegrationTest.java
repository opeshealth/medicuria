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
 * M02 Issue 338 synthetic booking-flow regression: the whole scheduler journey over HTTP with REAL signed JWTs, the production claim validator
 * and the store against PostgreSQL 18.6 as the restricted NOBYPASSRLS runtime role (FORCE RLS). Also covers the additive single-appointment
 * read, the IMAGING resource kind and the retained cancellation/no-show reason. Synthetic identifiers only; no real patient data.
 */
@SpringBootTest(classes={SchedulingApi.class,IdentityProofVerifier.class,SchedulingApplication.Errors.class,SchedulingBookingFlowRegressionIntegrationTest.Cfg.class},webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT)
class SchedulingBookingFlowRegressionIntegrationTest{
 static final String ISSUER="https://issuer.synthetic.test",AUDIENCE="medicuria-scheduling";
 static final UUID CELL=UUID.fromString("03380000-0000-4000-8000-000000000001"),FAC=UUID.fromString("03380000-0000-4000-8000-000000000002"),
  OTHER_CELL=UUID.fromString("03380000-0000-4000-8000-0000000000b1"),OTHER_FAC=UUID.fromString("03380000-0000-4000-8000-0000000000b2"),
  ACTOR=UUID.fromString("03380000-0000-4000-8000-000000000003"),ISSUER_ACTOR=UUID.fromString("03380000-0000-4000-8000-000000000004"),
  PATIENT=UUID.fromString("03380000-0000-4000-8000-000000000005"),PATIENT2=UUID.fromString("03380000-0000-4000-8000-000000000006");
 static KeyPair KEYS;
 static final JsonMapper M=JsonMapper.builder().build();
 static{
  try{KeyPairGenerator g=KeyPairGenerator.getInstance("RSA");g.initialize(2048);KEYS=g.generateKeyPair();}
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
 static final String B="/api/v1/scheduling";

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
 String token(UUID cell,UUID facility,String...permissions)throws Exception{
  var claims=new JWTClaimsSet.Builder().issuer(ISSUER).audience(AUDIENCE).subject(ACTOR.toString())
   .issueTime(java.util.Date.from(Instant.now().minusSeconds(5))).expirationTime(java.util.Date.from(Instant.now().plusSeconds(600)))
   .claim("medicuria_cell",cell.toString()).claim("medicuria_facility",facility.toString()).claim("medicuria_permissions",List.of(permissions))
   .claim("medicuria_grant_expires",Instant.now().getEpochSecond()+600);
  var jwt=new SignedJWT(new JWSHeader(JWSAlgorithm.RS256),claims.build());
  jwt.sign(new RSASSASigner(KEYS.getPrivate()));
  return jwt.serialize();
 }
 String t(String...p)throws Exception{return token(CELL,FAC,p);}
 HttpResponse<String> call(String method,String path,String bearer,String body)throws Exception{
  var b=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+path));
  if(bearer!=null)b.header("Authorization","Bearer "+bearer);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());
  else b.header("Content-Type","application/json").header("Idempotency-Key",UUID.randomUUID().toString()).method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 @SuppressWarnings("unchecked") static Map<String,Object> map(HttpResponse<String> r){return (Map<String,Object>)M.readValue(r.body(),Map.class);}
 static String id(HttpResponse<String> r){return (String)map(r).get("id");}
 static String res(String kind){return "{\"resourceCode\":\""+kind.substring(0,3)+"_"+UUID.randomUUID().toString().substring(0,8).toUpperCase()+"\",\"resourceType\":\""+kind+"\"}";}
 static String slotBody(String resource,int offset){return "{\"resourceId\":\""+resource+"\",\"startsAt\":\""+Instant.now().plusSeconds(offset)+"\",\"endsAt\":\""+Instant.now().plusSeconds(offset+1800)+"\"}";}
 UUID proof(UUID patient){
  UUID id=UUID.randomUUID();
  admin.update("INSERT INTO medicuria_schedule.patient_proofs(proof_id,cell_id,facility_id,patient_ref,issuer,approved_by,valid_from,valid_until) VALUES(?,?,?,?,'synthetic-patient-issuer',?,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '3 hours')",id,CELL,FAC,patient,ISSUER_ACTOR);
  return id;
 }
 String book(UUID patient,String slot){return "{\"patientRef\":\""+patient+"\",\"proofId\":\""+proof(patient)+"\",\"slotId\":\""+slot+"\"}";}
 String slotId(String resource,int offset)throws Exception{var s=call("POST",B+"/slots",t("m02:slot_publish"),slotBody(resource,offset));assertEquals(201,s.statusCode(),s.body());return id(s);}
 Map<String,Object> read(String appt,String...perms)throws Exception{var r=call("GET",B+"/appointments/"+appt,t(perms),null);assertEquals(200,r.statusCode(),r.body());return map(r);}
 String act(String appt,String action,String permission,long version,String reason)throws Exception{
  var r=call("POST",B+"/appointments/"+appt+"/"+action,t(permission),"{\"expectedVersion\":"+version+(reason==null?"":",\"reasonCode\":\""+reason+"\"")+"}");
  assertEquals(200,r.statusCode(),r.body());return (String)map(r).get("status");
 }
 long count(String sql,Object...a){return admin.queryForObject(sql,Long.class,a);}

 @Test void schedulerResolvesAnIndependentProofWithoutRegistryPermission()throws Exception{
  UUID patient=UUID.randomUUID(),verified=proof(patient);
  String path=B+"/patient-selection",body=M.writeValueAsString(Map.of("proofId",verified,"purpose","BOOK"));
  var result=call("POST",path,t("m02:book","m02:read_patient"),body);
  assertEquals(200,result.statusCode(),result.body());
  assertEquals(Map.of("patientRef",patient.toString()),map(result));
  assertEquals("no-store",result.headers().firstValue("Cache-Control").orElse(""));
  assertEquals(403,call("POST",path,t("m02:read_patient"),body).statusCode());
  assertEquals(403,call("POST",path,t("m02:book"),body).statusCode());
  assertEquals(401,call("POST",path,null,body).statusCode());
  var hidden=call("POST",path,token(CELL,UUID.randomUUID(),"m02:book","m02:read_patient"),body);
  assertEquals(409,hidden.statusCode());assertEquals(Map.of("error","evidence_unavailable"),map(hidden));
 }
 /** Search availability -> book -> conflict with alternatives -> confirm -> arrive -> link -> fulfil, then cancel/no-show with retained reasons, waitlist offer/expiry/accept, slot block, history. */
 @Test void completeSchedulerJourneyOverHttpOnRestrictedFORCERLSRole()throws Exception{
  assertEquals(201,call("POST",B+"/facility/settings",t("m02:facility_settings"),"{\"timeZone\":\"Africa/Douala\"}").statusCode());
  var imaging=call("POST",B+"/resources",t("m02:resource_write"),res("IMAGING"));assertEquals(201,imaging.statusCode(),imaging.body());
  assertEquals(422,call("POST",B+"/resources",t("m02:resource_write"),res("SPACESHIP")).statusCode(),"closed resource-kind set");
  assertEquals("IMAGING",admin.queryForObject("SELECT resource_type FROM medicuria_schedule.resources WHERE id=?::uuid",String.class,id(imaging)));
  String resource=id(imaging);
  String s1=slotId(resource,3600),s2=slotId(resource,7200),s3=slotId(resource,10800);
  var avail=call("GET",B+"/resources/"+resource+"/availability?from="+Instant.now()+"&to="+Instant.now().plusSeconds(86400),t("m02:read"),null);
  assertEquals(200,avail.statusCode(),avail.body());
  for(String s:List.of(s1,s2,s3))assertTrue(avail.body().contains(s));

  var a1=call("POST",B+"/appointments",t("m02:book"),book(PATIENT,s1));assertEquals(201,a1.statusCode(),a1.body());
  String appt=id(a1);
  var conflict=call("POST",B+"/appointments",t("m02:book"),book(PATIENT2,s1));
  assertEquals(409,conflict.statusCode(),"a held slot cannot be booked twice");
  var alt=call("GET",B+"/resources/"+resource+"/availability?from="+Instant.now()+"&to="+Instant.now().plusSeconds(86400),t("m02:read"),null);
  assertFalse(alt.body().contains(s1));assertTrue(alt.body().contains(s2),"alternatives remain offered after the conflict");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_schedule.appointments"),"the refused request created nothing");

  // single-appointment read: minimum-necessary, read-only, scope-bound
  long audits=count("SELECT count(*) FROM medicuria_schedule.audit_events"),outbox=count("SELECT count(*) FROM medicuria_schedule.outbox");
  var plain=read(appt,"m02:read");
  assertEquals("REQUESTED",plain.get("status"));assertEquals(1,((Number)plain.get("version")).intValue());
  assertEquals(s1,plain.get("slotId"));assertEquals(resource,plain.get("resourceId"));assertEquals("IMAGING",plain.get("resourceType"));
  assertNotNull(plain.get("startsAt"));assertNotNull(plain.get("endsAt"));
  assertFalse(plain.containsKey("patientRef"),"patient linkage needs m02:read_patient");
  assertEquals(PATIENT.toString(),read(appt,"m02:read","m02:read_patient").get("patientRef"));
  assertEquals(audits,count("SELECT count(*) FROM medicuria_schedule.audit_events"));assertEquals(outbox,count("SELECT count(*) FROM medicuria_schedule.outbox"));
  var unknownRead=call("GET",B+"/appointments/"+UUID.randomUUID(),t("m02:read"),null);
  var foreignRead=call("GET",B+"/appointments/"+appt,token(OTHER_CELL,OTHER_FAC,"m02:read","m02:read_patient"),null);
  var foreignFacility=call("GET",B+"/appointments/"+appt,token(CELL,OTHER_FAC,"m02:read"),null);
  assertEquals(404,unknownRead.statusCode());assertEquals(404,foreignRead.statusCode());assertEquals(404,foreignFacility.statusCode());
  assertEquals(unknownRead.body(),foreignRead.body(),"no existence oracle across cells");
  assertEquals(403,call("GET",B+"/appointments/"+appt,t("m02:book"),null).statusCode(),"book does not read");
  assertEquals(401,call("GET",B+"/appointments/"+appt,null,null).statusCode());
  assertEquals(404,call("GET",B+"/appointments/not-a-uuid",t("m02:read"),null).statusCode());
  assertEquals(200,call("GET",B+"/appointments/page?limit=5",t("m02:read"),null).statusCode(),"the paging route is not shadowed by the id route");
  // date-range page: appointments whose slot starts in [from,to), earliest first, with the window total
  Instant apptStart=Instant.parse((String)plain.get("startsAt"));
  var inRange=call("GET",B+"/appointments/page?limit=1&from="+apptStart.minusSeconds(60)+"&to="+apptStart.plusSeconds(60),t("m02:read"),null);
  assertEquals(200,inRange.statusCode(),inRange.body());
  assertTrue(inRange.body().contains(appt),"the booked appointment is in its own window");
  assertTrue(inRange.body().contains("\"total\":1"),inRange.body());
  assertFalse(inRange.body().contains("patient_ref"),"the range keeps the minimum-necessary projection");
  var outRange=call("GET",B+"/appointments/page?from="+apptStart.plusSeconds(3600)+"&to="+apptStart.plusSeconds(7200),t("m02:read"),null);
  assertEquals(200,outRange.statusCode());assertTrue(outRange.body().contains("\"total\":0"),outRange.body());assertFalse(outRange.body().contains(appt));
  var foreignRange=call("GET",B+"/appointments/page?from="+apptStart.minusSeconds(60)+"&to="+apptStart.plusSeconds(60),token(OTHER_CELL,OTHER_FAC,"m02:read"),null);
  assertEquals(200,foreignRange.statusCode());assertTrue(foreignRange.body().contains("\"total\":0"),"another cell sees none");assertFalse(foreignRange.body().contains(appt));
  assertEquals(422,call("GET",B+"/appointments/page?from="+apptStart+"&to="+apptStart.minusSeconds(1),t("m02:read"),null).statusCode(),"an inverted window is refused");
  assertEquals(422,call("GET",B+"/appointments/page?from="+apptStart+"&to="+apptStart.plusSeconds(40L*86400),t("m02:read"),null).statusCode(),"a window over 31 days is refused");
  assertEquals(422,call("GET",B+"/appointments/page?from="+apptStart,t("m02:read"),null).statusCode(),"from needs to");
  // Clinic slots take a window too (24 December 2026), with the same limits; no other list does.
  var slotRange=call("GET",B+"/slots/page?from="+apptStart.minusSeconds(60)+"&to="+apptStart.plusSeconds(60),t("m02:read"),null);
  assertEquals(200,slotRange.statusCode(),slotRange.body());assertTrue(slotRange.body().contains("resource_id"),slotRange.body());
  var foreignSlots=call("GET",B+"/slots/page?from="+apptStart.minusSeconds(60)+"&to="+apptStart.plusSeconds(60),token(OTHER_CELL,OTHER_FAC,"m02:read"),null);
  assertEquals(200,foreignSlots.statusCode());assertFalse(foreignSlots.body().contains("resource_id"),"another cell sees none");
  assertEquals(422,call("GET",B+"/slots/page?from="+apptStart+"&to="+apptStart.minusSeconds(1),t("m02:read"),null).statusCode(),"an inverted slot window is refused");
  assertEquals(422,call("GET",B+"/slots/page?from="+apptStart+"&to="+apptStart.plusSeconds(40L*86400),t("m02:read"),null).statusCode(),"a slot window over 31 days is refused");
  assertEquals(422,call("GET",B+"/slots/page?from="+apptStart,t("m02:read"),null).statusCode(),"from needs to, for slots too");
  for(String other:List.of("waitlist","resources"))
   assertEquals(422,call("GET",B+"/"+other+"/page?from="+apptStart+"&to="+apptStart.plusSeconds(60),t("m02:read"),null).statusCode(),other+" takes no range");
  assertEquals(403,call("GET",B+"/appointments/page?from="+apptStart+"&to="+apptStart.plusSeconds(60),t("m02:book"),null).statusCode());

  // lifecycle with the guarded transitions
  assertEquals(409,call("POST",B+"/appointments/"+appt+"/arrive",t("m02:arrive"),"{\"expectedVersion\":1}").statusCode(),"cannot arrive before confirmation");
  assertEquals("CONFIRMED",act(appt,"confirm","m02:confirm",1,null));
  assertEquals("CONFIRMED",read(appt,"m02:read").get("status"));
  assertEquals("ARRIVED",act(appt,"arrive","m02:arrive",2,null));
  assertEquals(422,call("POST",B+"/appointments/"+appt+"/arrive",t("m02:arrive"),"{\"expectedVersion\":3,\"reasonCode\":\"lower_case\"}").statusCode(),"a malformed reason is refused");
  var wrongAction=call("POST",B+"/appointments/"+appt+"/fulfil",t("m02:fulfil"),"{\"expectedVersion\":3,\"reasonCode\":\"CLINIC_RAN_LATE\"}");
  assertEquals(422,wrongAction.statusCode(),"reasons exist only for cancel and no-show");
  String enc=UUID.randomUUID().toString();
  assertEquals(201,call("POST",B+"/appointments/"+appt+"/links",t("m02:link"),"{\"encounterRef\":\""+enc+"\"}").statusCode());
  assertEquals("FULFILLED",act(appt,"fulfil","m02:fulfil",3,null));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_schedule.appointment_closure_reasons"));

  // cancellation with a retained reason frees the slot; reasons are append-only
  var a2=call("POST",B+"/appointments",t("m02:book"),book(PATIENT,s2));assertEquals(201,a2.statusCode(),a2.body());
  assertEquals("CANCELLED",act(id(a2),"cancel","m02:cancel",1,"PATIENT_REQUEST"));
  assertEquals("PATIENT_REQUEST",read(id(a2),"m02:read").get("closureReasonCode"));
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("UPDATE medicuria_schedule.appointment_closure_reasons SET reason_code='OTHER_CODE'"));
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("DELETE FROM medicuria_schedule.appointment_closure_reasons"));
  var again=call("GET",B+"/resources/"+resource+"/availability?from="+Instant.now()+"&to="+Instant.now().plusSeconds(86400),t("m02:read"),null);
  assertTrue(again.body().contains(s2),"the cancelled slot is bookable again");
  // no-show keeps its reason; no reason is also allowed (optional, not invented)
  var a3=call("POST",B+"/appointments",t("m02:book"),book(PATIENT,s2));assertEquals(201,a3.statusCode(),a3.body());
  assertEquals("CONFIRMED",act(id(a3),"confirm","m02:confirm",1,null));
  assertEquals("NO_SHOW",act(id(a3),"no-show","m02:no_show",2,"DID_NOT_ATTEND"));
  assertEquals("DID_NOT_ATTEND",read(id(a3),"m02:read").get("closureReasonCode"));
  var a4=call("POST",B+"/appointments",t("m02:book"),book(PATIENT,s2));assertEquals(201,a4.statusCode(),a4.body());
  assertEquals("CANCELLED",act(id(a4),"cancel","m02:cancel",1,null));
  assertFalse(read(id(a4),"m02:read").containsKey("closureReasonCode"));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_schedule.appointment_closure_reasons"));

  // reschedule and history
  var a5=call("POST",B+"/appointments",t("m02:book"),book(PATIENT,s2));assertEquals(201,a5.statusCode(),a5.body());
  assertEquals(200,call("POST",B+"/appointments/"+id(a5)+"/reschedule",t("m02:book"),"{\"expectedVersion\":1,\"slotId\":\""+s3+"\"}").statusCode());
  assertEquals(s3,read(id(a5),"m02:read").get("slotId"));
  var hist=call("GET",B+"/appointments/"+appt+"/history?limit=20",t("m02:read"),null);
  assertEquals(200,hist.statusCode());assertTrue(hist.body().contains("FULFILLED")&&hist.body().contains("ARRIVED"));
  assertFalse(hist.body().contains("actor_id"),"staff identifiers need m02:read_patient");

  // waitlist: priority, expiry, accept
  String s4=slotId(resource,14400);
  var w=call("POST",B+"/waitlist",t("m02:waitlist"),"{\"patientRef\":\""+PATIENT2+"\",\"proofId\":\""+proof(PATIENT2)+"\",\"resourceId\":\""+resource+"\",\"priority\":2}");
  assertEquals(201,w.statusCode(),w.body());
  var offered=call("POST",B+"/waitlist/"+id(w)+"/offer",t("m02:offer"),"{\"expectedVersion\":1,\"slotId\":\""+s4+"\",\"expiresAt\":\""+Instant.now().plusSeconds(600)+"\"}");
  assertEquals(200,offered.statusCode(),offered.body());
  assertEquals(403,call("POST",B+"/waitlist/"+id(w)+"/expire",t("m02:read"),"{\"expectedVersion\":2}").statusCode(),"ending an offer needs m02:offer");
  assertEquals(409,call("POST",B+"/waitlist/"+id(w)+"/expire",t("m02:offer"),"{\"expectedVersion\":1}").statusCode(),"a stale version cannot end an offer");
  assertEquals(409,call("POST",B+"/slots/"+s4+"/block",t("m02:slot_block"),"{\"expectedVersion\":1,\"reasonCode\":\"MAINTENANCE\"}").statusCode(),"an offered slot cannot be blocked");
  assertEquals(200,call("POST",B+"/waitlist/"+id(w)+"/accept",t("m02:waitlist_accept"),"{\"expectedVersion\":2}").statusCode());
  assertEquals(1L,count("SELECT count(*) FROM medicuria_schedule.appointments a JOIN medicuria_schedule.waitlist w ON w.appointment_id=a.id WHERE w.status='BOOKED'"));

  // slot block / unblock exception
  String s5=slotId(resource,18000);
  assertEquals(200,call("POST",B+"/slots/"+s5+"/block",t("m02:slot_block"),"{\"expectedVersion\":1,\"reasonCode\":\"MAINTENANCE\"}").statusCode());
  assertEquals(409,call("POST",B+"/appointments",t("m02:book"),book(PATIENT,s5)).statusCode(),"blocked slots cannot be booked");
  assertEquals(200,call("POST",B+"/slots/"+s5+"/unblock",t("m02:slot_block"),"{\"expectedVersion\":2}").statusCode());

  // the database enforced the cell scope for every row written by the restricted role
  assertEquals(0L,count("SELECT count(*) FROM medicuria_schedule.appointments WHERE cell_id<>?::uuid OR facility_id<>?::uuid",CELL.toString(),FAC.toString()));
 }

 @Test void idempotentRetryAndStaleVersionNeverDoubleApplyOrLoseTheReason()throws Exception{
  String resource=id(call("POST",B+"/resources",t("m02:resource_write"),res("ROOM")));
  String slot=slotId(resource,3600);
  String appt=id(call("POST",B+"/appointments",t("m02:book"),book(PATIENT,slot)));
  String key=UUID.randomUUID().toString();
  var req=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+B+"/appointments/"+appt+"/cancel")).header("Authorization","Bearer "+t("m02:cancel"))
   .header("Content-Type","application/json").header("Idempotency-Key",key)
   .POST(HttpRequest.BodyPublishers.ofString("{\"expectedVersion\":1,\"reasonCode\":\"PATIENT_REQUEST\"}")).build();
  var first=client.send(req,HttpResponse.BodyHandlers.ofString());var replay=client.send(req,HttpResponse.BodyHandlers.ofString());
  assertEquals(200,first.statusCode());assertEquals(map(first),map(replay),"the retry replays the stored response");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_schedule.appointment_closure_reasons"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_schedule.audit_events WHERE aggregate_id=?::uuid AND action='CANCELLED'",appt));
  var different=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+B+"/appointments/"+appt+"/cancel")).header("Authorization","Bearer "+t("m02:cancel"))
   .header("Content-Type","application/json").header("Idempotency-Key",key)
   .POST(HttpRequest.BodyPublishers.ofString("{\"expectedVersion\":1,\"reasonCode\":\"OTHER_REASON\"}")).build();
  var collision=client.send(different,HttpResponse.BodyHandlers.ofString());
  assertEquals(409,collision.statusCode());assertTrue(collision.body().contains("idempotency_collision"),"the same key with another body (reason) is an idempotency collision");
  assertEquals(409,call("POST",B+"/appointments/"+appt+"/cancel",t("m02:cancel"),"{\"expectedVersion\":1,\"reasonCode\":\"OTHER_REASON\"}").statusCode(),"a stale version is refused");
  assertEquals("PATIENT_REQUEST",read(appt,"m02:read").get("closureReasonCode"));
  assertTrue(admin.queryForObject("SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='medicuria_schedule.appointment_closure_reasons'::regclass",Boolean.class),"FORCE RLS on the new table");
  assertFalse(admin.queryForObject("SELECT has_table_privilege('medicuria_schedule_runtime','medicuria_schedule.appointment_closure_reasons','UPDATE') OR has_table_privilege('medicuria_schedule_runtime','medicuria_schedule.appointment_closure_reasons','DELETE')",Boolean.class),"runtime role cannot rewrite reasons");
 }
}
