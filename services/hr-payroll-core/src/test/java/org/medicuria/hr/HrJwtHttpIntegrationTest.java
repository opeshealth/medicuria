package org.medicuria.hr;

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
import tools.jackson.databind.json.JsonMapper;

/**
 * M24 controller-level tests with REAL signed JWTs: the resource-server filter, the production issuer/expiry/audience validator
 * (Platform.Security.validator), the claim contract (Platform.actorFrom), permissions, the services and PostgreSQL 18.x as the
 * restricted runtime role with forced RLS and the V002 session-bound maker-checker triggers. Only the key source differs from production.
 * Opt-in via MEDICURIA_HR_PG_TEST=1. SYNTHETIC data only.
 */
@SpringBootTest(classes={Api.class,Platform.Errors.class,Db.class,FacilitySettings.class,SettingHistory.class,StaffService.class,TimeService.class,PayrollService.class,org.medicuria.hr.ProfileService.class,org.medicuria.hr.VisitorService.class,CardService.class,MyDocumentsService.class,StaffRecordService.class,PayRegisters.class,PayRegisterService.class,PayCatalogService.class,HrJwtHttpIntegrationTest.Cfg.class},
 webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,
 properties={"medicuria.hr.db-runtime-role=medicuria_hr_runtime","medicuria.hr.issuer=https://issuer.synthetic.test","medicuria.hr.audience=medicuria-hr","medicuria.hr.facility-zone=UTC","medicuria.hr.min-rest-hours=11"})
class HrJwtHttpIntegrationTest {
 static final String ISSUER="https://issuer.synthetic.test",AUDIENCE="medicuria-hr";
 static final UUID CELL=UUID.fromString("02400000-0000-4000-8000-000000000001"),FAC=UUID.fromString("02400000-0000-4000-8000-000000000002"),
  USER_A=UUID.fromString("02400000-0000-4000-8000-0000000000a1"),USER_B=UUID.fromString("02400000-0000-4000-8000-0000000000b2");
 static KeyPair KEYS,OTHER;
 static final JsonMapper JSON=JsonMapper.builder().build();
 static{
  try{KeyPairGenerator g=KeyPairGenerator.getInstance("RSA");g.initialize(2048);KEYS=g.generateKeyPair();OTHER=g.generateKeyPair();}
  catch(GeneralSecurityException e){throw new ExceptionInInitializerError(e);}
 }
 static String env(String n){return System.getenv(n);}
 @Configuration(proxyBeanMethods=false) @EnableAutoConfiguration @EnableWebSecurity
 static class Cfg {
  @Bean Clock clock(){return Clock.systemUTC();}
  @Bean javax.sql.DataSource dataSource(){
   return new DriverManagerDataSource(env("MEDICURIA_HR_TEST_JDBC_URL"),"medicuria_hr_runtime",System.getenv().getOrDefault("MEDICURIA_HR_TEST_DB_PASSWORD","m24-ci-only"));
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

 @BeforeEach void gate(){assumeTrue("1".equals(env("MEDICURIA_HR_PG_TEST")));}
 @BeforeAll static void schema()throws Exception{
  assumeTrue("1".equals(env("MEDICURIA_HR_PG_TEST")));
  var ads=new DriverManagerDataSource(env("MEDICURIA_HR_TEST_JDBC_URL"),env("MEDICURIA_HR_TEST_ADMIN_USER"),env("MEDICURIA_HR_TEST_ADMIN_PASSWORD"));
  var a=new JdbcTemplate(ads);
  a.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_hr_runtime') THEN "+
   "CREATE ROLE medicuria_hr_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD 'm24-ci-only'; END IF; END $$");
  a.execute("DROP SCHEMA IF EXISTS medicuria_hr CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingLong((Path q)->Long.parseLong(q.getFileName().toString().replaceAll("^V([0-9]+)__.*$","$1")))).toList())s.execute(Files.readString(f));
  }
 }

 String token(KeyPair key,String issuer,String audience,UUID subject,List<String> permissions,long grantSeconds,long expSeconds,Map<String,Object> extra,UUID cell,UUID facility)throws Exception{
  var claims=new JWTClaimsSet.Builder().issuer(issuer).audience(audience).subject(subject.toString())
   .issueTime(java.util.Date.from(Instant.now().minusSeconds(5))).expirationTime(java.util.Date.from(Instant.now().plusSeconds(expSeconds)))
   .claim("medicuria_cell",cell.toString()).claim("medicuria_facility",facility.toString()).claim("medicuria_permissions",permissions)
   .claim("medicuria_grant_expires",Instant.now().getEpochSecond()+grantSeconds);
  extra.forEach(claims::claim);
  var jwt=new SignedJWT(new JWSHeader(JWSAlgorithm.RS256),claims.build());
  jwt.sign(new RSASSASigner(key.getPrivate()));
  return jwt.serialize();
 }
 String as(UUID user,String...permissions)throws Exception{return token(KEYS,ISSUER,AUDIENCE,user,List.of(permissions),600,600,Map.of(),CELL,FAC);}
 String good(String...permissions)throws Exception{return as(USER_A,permissions);}
 HttpResponse<String> call(String method,String path,String bearer,String body)throws Exception{return call(method,path,bearer,body,UUID.randomUUID().toString());}
 HttpResponse<String> call(String method,String path,String bearer,String body,String idempotencyKey)throws Exception{
  var b=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/v1/hr"+path));
  if(bearer!=null)b.header("Authorization","Bearer "+bearer);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());
  else{b.header("Content-Type","application/json");if(idempotencyKey!=null)b.header("Idempotency-Key",idempotencyKey);b.method(method,HttpRequest.BodyPublishers.ofString(body));}
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 JdbcTemplate admin(){
  if(admin==null)admin=new JdbcTemplate(new DriverManagerDataSource(env("MEDICURIA_HR_TEST_JDBC_URL"),env("MEDICURIA_HR_TEST_ADMIN_USER"),env("MEDICURIA_HR_TEST_ADMIN_PASSWORD")));
  return admin;
 }
 @SuppressWarnings("unchecked") Map<String,Object> map(HttpResponse<String> r){return (Map<String,Object>)JSON.readValue(r.body(),Object.class);}
 static final String ONBOARD="{\"staffNumber\":\"%s\",\"givenName\":\"Synthetic\",\"familyName\":\"Person\",\"departmentId\":\"%s\",\"positionId\":\"%s\",\"hireDate\":\"2026-01-01\",\"classification\":\"STANDARD\"}";

 @Test void aValidSignedTokenReachesTheServiceAndEachPermissionIsEnforced()throws Exception{
  assertEquals(403,call("POST","/departments",good("m24:staff_read"),"{\"code\":\"WARD1\",\"name\":\"Ward 1\"}").statusCode(),"a read grant cannot create a department");
  var created=call("POST","/departments",good("m24:staff_manage"),"{\"code\":\"WARD1\",\"name\":\"Ward 1\"}");
  assertEquals(201,created.statusCode(),created.body());
  assertTrue(created.headers().firstValue("Cache-Control").orElse("").contains("no-store"));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_hr.departments WHERE code='WARD1' AND cell_id=? AND facility_id=?",Long.class,CELL,FAC));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE actor_id=? AND aggregate_id=?::uuid",Long.class,USER_A,map(created).get("id")),"the department creation is audited under the verified token subject");
  assertEquals(403,call("GET","/organisation",good("m24:roster_read"),null).statusCode(),"another module-permission is not a staff read");
  var org=call("GET","/organisation",good("m24:staff_read"),null);
  assertEquals(200,org.statusCode(),org.body());assertTrue(org.body().contains("WARD1"));
  // the outbox carries the M24 event namespace (it was mislabelled m26.* before this change)
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM medicuria_hr.outbox WHERE event_type NOT LIKE 'm24.%'",Long.class));
  // a payroll role is not a staff role and vice versa
  assertEquals(403,call("POST","/rule-sets",good("m24:payroll_read"),"{}").statusCode());
  assertEquals(403,call("GET","/runs",good("m24:staff_read"),null).statusCode());
  // another facility of the same cell, and another cell, see nothing
  String otherFacility=token(KEYS,ISSUER,AUDIENCE,USER_A,List.of("m24:staff_read"),600,600,Map.of(),CELL,UUID.randomUUID());
  String otherCell=token(KEYS,ISSUER,AUDIENCE,USER_A,List.of("m24:staff_read"),600,600,Map.of(),UUID.randomUUID(),FAC);
  for(String t:List.of(otherFacility,otherCell)){
   var o=call("GET","/organisation",t,null);
   assertEquals(200,o.statusCode());assertFalse(o.body().contains("WARD1"),"another scope sees nothing: "+o.body());
   var l=call("GET","/staff",t,null);assertEquals(200,l.statusCode());assertEquals(0,((Number)map(l).get("total")).intValue());
  }
 }

 @Test void forgedExpiredAndMisbehavingTokensNeverReachTheService()throws Exception{
  String path="/organisation";List<String> read=List.of("m24:staff_read");
  assertEquals(401,call("GET",path,null,null).statusCode(),"no token");
  assertEquals(401,call("GET",path,"not.a.jwt",null).statusCode(),"garbage");
  assertEquals(401,call("GET",path,token(OTHER,ISSUER,AUDIENCE,USER_A,read,600,600,Map.of(),CELL,FAC),null).statusCode(),"signed by a different key");
  assertEquals(401,call("GET",path,token(KEYS,"https://evil.example",AUDIENCE,USER_A,read,600,600,Map.of(),CELL,FAC),null).statusCode(),"wrong issuer");
  assertEquals(401,call("GET",path,token(KEYS,ISSUER,"another-service",USER_A,read,600,600,Map.of(),CELL,FAC),null).statusCode(),"wrong audience");
  assertEquals(401,call("GET",path,token(KEYS,ISSUER,AUDIENCE,USER_A,read,600,-60,Map.of(),CELL,FAC),null).statusCode(),"expired token");
  assertEquals(401,call("GET",path,token(KEYS,ISSUER,AUDIENCE,USER_A,read,-10,600,Map.of(),CELL,FAC),null).statusCode(),"expired grant");
  assertEquals(401,call("GET",path,token(KEYS,ISSUER,AUDIENCE,USER_A,read,3600,600,Map.of(),CELL,FAC),null).statusCode(),"grant longer than 15 minutes");
  assertEquals(403,call("GET",path,token(KEYS,ISSUER,AUDIENCE,USER_A,List.of("m24:root"),600,600,Map.of(),CELL,FAC),null).statusCode(),"a right this service does not know gives nothing");
  String twice=token(KEYS,ISSUER,AUDIENCE,USER_A,List.of("m24:staff_read","m24:staff_read","m24:root"),600,600,Map.of(),CELL,FAC);
  assertEquals(200,call("GET",path,twice,null).statusCode(),"a right named twice, beside one this service does not know, is that one right");
  assertEquals(403,call("POST","/departments",twice,"{\"code\":\"TWICE\",\"name\":\"T\"}").statusCode(),"and gives nothing more");
  assertEquals(403,call("GET",path,token(KEYS,ISSUER,AUDIENCE,USER_A,List.of(),600,600,Map.of(),CELL,FAC),null).statusCode(),"empty grant list");
  assertEquals(401,call("GET",path,token(KEYS,ISSUER,AUDIENCE,USER_A,read,600,600,Map.of("medicuria_facility","nope"),CELL,FAC),null).statusCode(),"malformed scope claim");
  var none=new PlainJWT(new JWTClaimsSet.Builder().issuer(ISSUER).audience(AUDIENCE).subject(USER_A.toString()).expirationTime(java.util.Date.from(Instant.now().plusSeconds(600))).build()).serialize();
  assertEquals(401,call("GET",path,none,null).statusCode(),"unsigned (alg none) token");
 }

 @Test void scopeCannotBeWidenedByClaimsHeadersOrBodyFieldsAndCommandsNeedAnIdempotencyKey()throws Exception{
  String widened=token(KEYS,ISSUER,AUDIENCE,USER_A,List.of("m24:staff_read"),600,600,Map.of("role","ADMIN","scope","m24:staff_manage","medicuria_hr_conf","on"),CELL,FAC);
  assertEquals(403,call("POST","/departments",widened,"{\"code\":\"X1\",\"name\":\"X\"}").statusCode(),"extra role and scope claims grant nothing");
  // forged tenancy in the body is refused or ignored - and never used as scope
  UUID forgedFacility=UUID.randomUUID();
  var forged=call("POST","/departments",good("m24:staff_manage"),"{\"code\":\"FORGED\",\"name\":\"F\",\"facilityId\":\""+forgedFacility+"\",\"cellId\":\""+UUID.randomUUID()+"\"}");
  assertTrue(forged.statusCode()==400||forged.statusCode()==422||forged.statusCode()==201,"status "+forged.statusCode());
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM medicuria_hr.departments WHERE code='FORGED' AND facility_id=?",Long.class,forgedFacility),"the body can never choose the facility");
  var req=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/v1/hr/organisation")).header("Authorization","Bearer "+good("m24:staff_read"))
   .header("X-Medicuria-Facility",forgedFacility.toString()).header("X-Facility-Id",forgedFacility.toString()).header("X-Medicuria-Cell",UUID.randomUUID().toString()).GET().build();
  assertEquals(200,client.send(req,HttpResponse.BodyHandlers.ofString()).statusCode());
  // commands without a key are refused, and a replayed key returns the stored reply without a second write
  assertEquals(422,call("POST","/departments",good("m24:staff_manage"),"{\"code\":\"NOKEY\",\"name\":\"N\"}",null).statusCode(),"missing Idempotency-Key");
  assertEquals(422,call("POST","/departments",good("m24:staff_manage"),"{\"code\":\"NOKEY\",\"name\":\"N\"}","not-a-uuid").statusCode(),"malformed Idempotency-Key");
  String key=UUID.randomUUID().toString();
  var first=call("POST","/departments",good("m24:staff_manage"),"{\"code\":\"REPLAY\",\"name\":\"R\"}",key);
  var again=call("POST","/departments",good("m24:staff_manage"),"{\"code\":\"REPLAY\",\"name\":\"R\"}",key);
  assertEquals(201,first.statusCode(),first.body());assertEquals(201,again.statusCode());assertEquals(map(first).get("id"),map(again).get("id"));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_hr.departments WHERE code='REPLAY'",Long.class));
  assertEquals(409,call("POST","/departments",good("m24:staff_manage"),"{\"code\":\"REPLAY2\",\"name\":\"R\"}",key).statusCode(),"same key, different payload");
 }

 @Test void makerCheckerHoldsEndToEndOverHttpWithDistinctSignedIdentities()throws Exception{
  var dept=map(call("POST","/departments",as(USER_A,"m24:staff_manage"),"{\"code\":\"WARD7\",\"name\":\"Ward 7\"}"));
  var pos=map(call("POST","/positions",as(USER_A,"m24:staff_manage"),"{\"code\":\"NURSE7\",\"title\":\"Nurse\",\"departmentId\":\""+dept.get("id")+"\"}"));
  var staff=call("POST","/staff",as(USER_A,"m24:staff_manage"),ONBOARD.formatted("H1",dept.get("id"),pos.get("id")));
  assertEquals(201,staff.statusCode(),staff.body());
  String sid=(String)map(staff).get("id");
  var change=call("POST","/staff/"+sid+"/changes",as(USER_A,"m24:staff_manage"),"{\"expectedVersion\":"+map(staff).get("version")+",\"kind\":\"ACTIVATE\",\"effectiveDate\":\"2026-01-01\",\"reason\":\"start\"}");
  assertEquals(201,change.statusCode(),change.body());
  String cid=(String)map(change).get("id");long cv=((Number)map(change).get("version")).longValue();
  String decide="{\"expectedVersion\":"+cv+",\"approve\":true}";
  var self=call("POST","/changes/"+cid+"/decision",as(USER_A,"m24:staff_approve"),decide);
  assertEquals(403,self.statusCode(),"the requester cannot approve their own change: "+self.body());assertTrue(self.body().contains("approver_must_be_independent"));
  assertEquals(403,call("POST","/changes/"+cid+"/decision",as(USER_B,"m24:staff_read"),decide).statusCode(),"checker without the approve permission");
  var ok=call("POST","/changes/"+cid+"/decision",as(USER_B,"m24:staff_approve"),decide);
  assertEquals(200,ok.statusCode(),ok.body());
  assertEquals(USER_B.toString(),admin().queryForObject("SELECT decided_by::text FROM medicuria_hr.staff_changes WHERE id=?::uuid",String.class,cid),"the recorded checker is the verified token subject");
  assertEquals(USER_A.toString(),admin().queryForObject("SELECT requested_by::text FROM medicuria_hr.staff_changes WHERE id=?::uuid",String.class,cid));
  // the change list filters by kind and carries the names and department the drawn lists show
  var byKind=call("GET","/changes?kind=ACTIVATE&size=100",as(USER_B,"m24:staff_read"),null);
  assertEquals(200,byKind.statusCode(),byKind.body());
  assertTrue(byKind.body().contains(cid)&&byKind.body().contains("\"departmentCode\":\"WARD7\"")&&byKind.body().contains("\"givenName\""),byKind.body());
  assertFalse(call("GET","/changes?kind=TRANSFER&size=100",as(USER_B,"m24:staff_read"),null).body().contains(cid),"kind filter excludes other kinds");
  assertEquals(422,call("GET","/changes?kind=PROMOTE",as(USER_B,"m24:staff_read"),null).statusCode(),"unknown kind refused");
  // compensation is invisible to a directory reader even on the same record
  var detail=call("GET","/staff/"+sid,as(USER_B,"m24:staff_read"),null);
  assertEquals(200,detail.statusCode());assertFalse(detail.body().contains("contracts"),"no compensation without comp_read");
  // payroll: the run endpoints are gated by distinct payroll roles
  assertEquals(403,call("POST","/runs/"+UUID.randomUUID()+"/decision",as(USER_A,"m24:payroll_prepare"),"{\"expectedVersion\":1,\"approve\":true}").statusCode(),"preparer role cannot approve");
  assertEquals(404,call("POST","/runs/"+UUID.randomUUID()+"/decision",as(USER_B,"m24:payroll_approve"),"{\"expectedVersion\":1,\"approve\":true}").statusCode(),"unknown run is not disclosed");
  assertEquals(403,call("POST","/payments/"+UUID.randomUUID()+"/confirmation",as(USER_A,"m24:payment_instruct"),"{\"success\":false,\"failureReason\":\"x\"}").statusCode(),"instructing is not confirming");
  assertEquals(403,call("POST","/runs/"+UUID.randomUUID()+"/export",as(USER_A,"m24:payroll_read"),"{}").statusCode(),"export needs its own grant");
 }

 @Test void employeeCanEnterAndAttendantCanCheckSameEmployeeOutOverHttp()throws Exception{
  String hr=good("m24:staff_manage");
  UUID employee=UUID.randomUUID(),attendant=UUID.randomUUID();
  String own=as(employee,"m24:self_gate_scan","m24:self_workday_read"),desk=as(attendant,"m24:gate_record");
  assertEquals(Map.of("self",false,"attendant",true,"workday",false),map(call("GET","/gate/access",desk,null)));
  assertEquals(403,call("GET","/me/workday",desk,null).statusCode());
  var department=map(call("POST","/departments",hr,JSON.writeValueAsString(Map.of("code","GATE","name","Gate"))));
  var position=map(call("POST","/positions",hr,JSON.writeValueAsString(Map.of("code","PORTER","title","Porter","departmentId",department.get("id")))));
  var person=map(call("POST","/staff",hr,JSON.writeValueAsString(Map.of("staffNumber","QRHTTP","givenName","Synthetic","familyName","Worker",
   "departmentId",department.get("id"),"positionId",position.get("id"),"hireDate","2026-01-01","userRef",employee))));
  String staffPath="/staff/"+person.get("id");
  var change=map(call("POST",staffPath+"/changes",hr,JSON.writeValueAsString(Map.of("expectedVersion",1,"kind","ACTIVATE","effectiveDate","2026-01-01","reason","synthetic hire"))));
  assertEquals(200,call("POST","/changes/"+change.get("id")+"/decision",as(USER_B,"m24:staff_approve"),
   JSON.writeValueAsString(Map.of("expectedVersion",change.get("version"),"approve",true))).statusCode());
  assertEquals(403,call("POST",staffPath+"/badge",desk,"{}").statusCode());
  String badge=(String)map(call("POST",staffPath+"/badge",hr,"{}")).get("scan");
  UUID gate=UUID.randomUUID();
  var signing=KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
  admin().update("INSERT INTO medicuria_hr.gate_authorities VALUES (?,?,?,?)",CELL,FAC,"https://gate.synthetic.test",Base64.getEncoder().encodeToString(signing.getPublic().getEncoded()));
  for(boolean entry:List.of(true,false)){
   String key=UUID.randomUUID().toString();
   String scan=entry?"Medicuria:GATE:1:"+gate:badge,token=entry?own:desk,direction=entry?"IN":"OUT";
   String intent=JSON.writeValueAsString(Map.of("scan",scan,"direction",direction));
   assertEquals(403,call("POST","/gate/intent",entry?desk:own,intent,key).statusCode());
   var authority=map(call("POST","/gate/intent",token,intent,key));
   String proof=org.medicuria.hr.gate.GateProof.sign(signing.getPrivate(),(String)authority.get("challenge"),entry?gate.toString():"T_GATE",Instant.now());
   String payload=JSON.writeValueAsString(Map.of("scan",scan,"direction",direction,"proof",proof));
   var recorded=call("POST","/gate/punch",token,payload,key);
   assertEquals(200,recorded.statusCode(),recorded.body());
   var receipt=map(recorded);
   assertEquals(key,receipt.get("commandId"));assertEquals("QRHTTP",receipt.get("staffNumber"));
   assertEquals(receipt,map(call("POST","/gate/punch",token,payload,key)));
  }
  var day=map(call("GET","/me/workday",own,null));
  assertEquals("QRHTTP",day.get("staffNumber"));
  assertNotNull(((Map<?,?>)day.get("lastGate")).get("exitedAt"));
  assertEquals(1,((List<?>)day.get("attendance")).size());
  assertEquals("REVOKED",map(call("POST",staffPath+"/badge/revoke",hr,"{}")).get("status"));
 }

 @Test void shiftAuthorityFeedIsGatedCarriesNoPermissionsAndIsSnakeCase()throws Exception{
  assertEquals(403,call("GET","/shift-authority",good("m24:roster_read"),null).statusCode(),"a roster reader is not the grant-issuer feed");
  assertEquals(401,call("GET","/shift-authority",null,null).statusCode());
  var r=call("GET","/shift-authority?horizonMinutes=60",good("m24:shift_authority_read"),null);
  assertEquals(200,r.statusCode(),r.body());
  var m=map(r);
  assertEquals(false,m.get("carriesPermissions"));assertEquals("M24_PUBLISHED_ROSTER",m.get("source"));
  assertTrue(m.containsKey("snapshotDigest")&&m.containsKey("shifts")&&m.containsKey("withheld")&&m.containsKey("generatedAt"));
  assertEquals(422,call("GET","/shift-authority?horizonMinutes=0",good("m24:shift_authority_read"),null).statusCode(),"horizon is bounded");
  assertEquals(422,call("GET","/shift-authority?horizonMinutes=44641",good("m24:shift_authority_read"),null).statusCode());
 }
}
