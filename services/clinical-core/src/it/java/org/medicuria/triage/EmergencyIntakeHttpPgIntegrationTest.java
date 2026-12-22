package org.medicuria.triage;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.postgresql.ds.PGSimpleDataSource;
import org.medicuria.http.BearerAdmission;
import org.medicuria.registration.PatientRegistryHttpHandler;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;

/** M03-S02 emergency intake over loopback HTTP -> bearer admission -> EmergencyIntakeService -> restricted NOBYPASSRLS PostgreSQL role. Synthetic identities only. */
final class EmergencyIntakeHttpPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static PGSimpleDataSource runtimeSource(){var d=new PGSimpleDataSource();d.setUrl(env("MEDICURIA_CC_TEST_JDBC_URL"));d.setUser(env("MEDICURIA_CC_TEST_DB_USER"));d.setPassword(env("MEDICURIA_CC_TEST_DB_PASSWORD"));return d;}
 private static final SecretKey KEY=new SecretKeySpec(new byte[]{1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32},"AES");
 private static final TriageJdbcPersistence.KeyResolver KEYS=new TriageJdbcPersistence.KeyResolver(){
  public SecretKey activeKey(){return KEY;} public SecretKey resolve(String id){if(!"kms-dev-test-01".equals(id))throw new SecurityException("unknown key");return KEY;} public String activeId(){return "kms-dev-test-01";}};
 private static final byte[] FP_KEY=new byte[]{9,8,7,6,5,4,3,2,1,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,34};
 private static final Set<String> FULL=Set.of("patient:register","patient:identity-review","triage:intake","triage:emergency-intake");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final UUID nurse=UUID.randomUUID(),noEmergency=UUID.randomUUID(),noRegister=UUID.randomUUID(),other=UUID.randomUUID();
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private static String tok(String n){return "MEDICURIA_EI_TEST_TOKEN_"+n+"_0123456789";}
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private String str(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){return r.next()?r.getString(1):null;}}}
 private void start()throws Exception{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"EH1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"EH2-"+fac2);
  }
  Map<String,UUID> actors=Map.of(tok("NURSE"),nurse,tok("NOEM"),noEmergency,tok("NOREG"),noRegister,tok("OTHER"),other);Instant now=Instant.now();
  Map<UUID,Set<String>> caps=Map.of(nurse,FULL,other,FULL,
    noEmergency,Set.of("patient:register","patient:identity-review","triage:intake"),
    noRegister,Set.of("patient:identity-review","triage:intake","triage:emergency-intake"));
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,tenant,a.equals(other)?fac2:fac,now.minusSeconds(60),now.plusSeconds(600),true,false));},
   id->Optional.of(new TrustedSessionAdmission.Privileges(caps.get(id.actor()),Set.of(),true,true)),"synthetic-issuer","medicuria-tests");
  var port=new TriageJdbcPersistence(runtimeSource(),KEYS);
  var service=new EmergencyIntakeService(port,new TriageCommandCoordinator(port,TestPatientGates.ALLOW_ALL),FP_KEY);
  var posture=new PatientRegistryHttpHandler.Posture(){
   public boolean facilityActive(org.medicuria.security.TrustedAccessContext a){return true;}
   public boolean shiftValid(org.medicuria.security.TrustedAccessContext a,Instant n){return true;}
   public boolean grantsCurrent(org.medicuria.security.TrustedAccessContext a,Instant n){return true;}};
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",new EmergencyIntakeHttpHandler(new BearerAdmission(session),service,posture,Clock.systemUTC()));server.start();
  base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 private HttpResponse<String> call(String method,String path,String token,String body,String... extraHeaders)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(token!=null)b.header("Authorization","Bearer "+token);
  for(int i=0;i<extraHeaders.length;i+=2)b.header(extraHeaders[i],extraHeaders[i+1]);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else{
   if(Arrays.stream(extraHeaders).noneMatch("Content-Type"::equalsIgnoreCase))b.header("Content-Type","application/json");
   b.method(method,HttpRequest.BodyPublishers.ofString(body));}
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String field(String json,String key){var m=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}]*)").matcher(json);return m.find()?m.group(1):null;}
 private static String body(UUID cmd,String mode){return "{\"commandId\":\""+cmd+"\",\"arrivalMode\":\""+mode+"\",\"birthInformation\":\"UNKNOWN\",\"language\":\"fr\"}";}
 private static final String P="/api/v1/triage/emergency-intake";

 @Test void createsProvisionalPatientAndCaseOverHttpWithScopeFromTheBearerOnly()throws Exception{
  ready();start();try{
   UUID cmd=UUID.randomUUID();var r=call("POST",P,tok("NURSE"),body(cmd,"WALK_IN"));
   assertEquals(201,r.statusCode(),r.body());
   UUID patient=UUID.fromString(field(r.body(),"patientId")),kase=UUID.fromString(field(r.body(),"caseId"));
   assertTrue(r.body().contains("\"identityStatus\":\"PROVISIONAL\"")&&r.body().contains("\"stage\":\"ARRIVED\"")&&r.body().contains("\"replay\":false"));
   assertFalse(r.body().toLowerCase().contains("acuity")||r.body().toLowerCase().contains("priority")||r.body().toLowerCase().contains("disposition"),"no clinical value in the response");
   assertEquals("PROVISIONAL",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?",patient));
   assertEquals(fac.toString(),str("SELECT home_facility_id::text FROM patient_master_index WHERE patient_id=?",patient),"facility from the bearer");
   assertEquals(1L,count("SELECT count(*) FROM m03_emergency_intakes WHERE patient_id=? AND case_id=? AND registered_by=? AND arrival_mode='WALK_IN'",patient,kase,nurse));
   assertEquals(1L,count("SELECT count(*) FROM medicuria_triage_secure_cases_quarantine WHERE case_id=?",kase));
   assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='patient.registered.provisional'",patient));
   var again=call("POST",P,tok("NURSE"),body(cmd,"WALK_IN"));
   assertEquals(200,again.statusCode(),again.body());assertTrue(again.body().contains("\"replay\":true"));assertEquals(patient.toString(),field(again.body(),"patientId"));
   // The privacy service is told once, in the same transaction, that consent could not be taken; the replay tells it nothing new.
   assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='emergency_consent' AND aggregate_id=? AND event_type='emergency.consent.not_possible' AND payload->>'patientId'=?",kase,patient.toString()));
   assertEquals(1L,count("SELECT count(*) FROM patient_master_index WHERE patient_id=?",patient));
   assertEquals(409,call("POST",P,tok("NURSE"),body(cmd,"TRANSFER")).statusCode(),"same command id, other request");
   // the same command id from another facility is a different command: it creates its own patient in ITS facility
   var o=call("POST",P,tok("OTHER"),body(cmd,"WALK_IN"));assertEquals(201,o.statusCode(),o.body());
   assertEquals(fac2.toString(),str("SELECT home_facility_id::text FROM patient_master_index WHERE patient_id=?",UUID.fromString(field(o.body(),"patientId"))));
   assertNotEquals(patient.toString(),field(o.body(),"patientId"));
   // language is optional for emergency intake only: absent is stored as not recorded (null), never the staff screen language
   var nl=call("POST",P,tok("NURSE"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"arrivalMode\":\"AMBULANCE\",\"birthInformation\":\"UNKNOWN\"}");
   assertEquals(201,nl.statusCode(),nl.body());
   assertEquals(1L,count("SELECT count(*) FROM patient_registration_demographics WHERE patient_id=? AND preferred_language IS NULL",UUID.fromString(field(nl.body(),"patientId"))),"language not recorded");
  }finally{server.stop(0);}
 }

 @Test void theBoundaryFailsClosed()throws Exception{
  ready();start();try{
   long before=count("SELECT count(*) FROM patient_master_index WHERE tenant_id=?",tenant);
   assertEquals(401,call("POST",P,null,body(UUID.randomUUID(),"WALK_IN")).statusCode());
   assertEquals(401,call("POST",P,tok("NOBODY"),body(UUID.randomUUID(),"WALK_IN")).statusCode());
   assertEquals(403,call("POST",P,tok("NOEM"),body(UUID.randomUUID(),"WALK_IN")).statusCode(),"capability triage:emergency-intake required");
   assertEquals(403,call("POST",P,tok("NOREG"),body(UUID.randomUUID(),"WALK_IN")).statusCode(),"registration capability also required");
   for(String h:List.of("X-Tenant-Id","X-Facility-Id","X-Actor-Id","X-Patient-Id","X-Capabilities","X-Role","X-Clinical-Evidence","X-Forwarded-User","Origin","Cookie"))
    assertEquals(400,call("POST",P,tok("NURSE"),body(UUID.randomUUID(),"WALK_IN"),h,UUID.randomUUID().toString()).statusCode(),"forged "+h);
   String base0=body(UUID.randomUUID(),"WALK_IN");
   for(String extra:List.of("\"tenantId\":\"1\"","\"facilityId\":\"1\"","\"actorId\":\"1\"","\"patientId\":\""+UUID.randomUUID()+"\"","\"acuity\":\"RED\"","\"priority\":\"1\"","\"disposition\":\"OPEN_ENCOUNTER\"","\"presentingConcern\":\"x\""))
    assertEquals(400,call("POST",P,tok("NURSE"),base0.replace("}",","+extra+"}")).statusCode(),extra);
   assertEquals(400,call("POST",P,tok("NURSE"),body(UUID.randomUUID(),"NOT_A_CHANNEL")).statusCode(),"arrival mode outside the channel set");
   assertEquals(400,call("POST",P,tok("NURSE"),body(UUID.randomUUID(),"walk_in")).statusCode());
   assertEquals(400,call("POST",P,tok("NURSE"),"{\"commandId\":\"not-a-uuid\",\"arrivalMode\":\"WALK_IN\",\"birthInformation\":\"UNKNOWN\",\"language\":\"en\"}").statusCode());
   assertEquals(400,call("POST",P,tok("NURSE"),"{\"arrivalMode\":\"WALK_IN\",\"birthInformation\":\"UNKNOWN\",\"language\":\"en\"}").statusCode(),"commandId required");
   for(String lang:List.of("de","EN","","english"))
    assertEquals(400,call("POST",P,tok("NURSE"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"arrivalMode\":\"WALK_IN\",\"birthInformation\":\"UNKNOWN\",\"language\":\""+lang+"\"}").statusCode(),"bad language "+lang);
   assertEquals(400,call("POST",P,tok("NURSE"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"arrivalMode\":\"WALK_IN\",\"birthInformation\":\"UNKNOWN\",\"language\":1}").statusCode(),"language must be a string");
   assertEquals(400,call("POST",P,tok("NURSE"),"{").statusCode());
   assertEquals(415,call("POST",P,tok("NURSE"),base0,"Content-Type","text/plain").statusCode());
   assertEquals(405,call("GET",P,tok("NURSE"),null).statusCode());
   assertEquals(405,call("PUT",P,tok("NURSE"),base0).statusCode());
   assertEquals(404,call("POST",P+"?x=1",tok("NURSE"),base0).statusCode());
   assertEquals(404,call("POST",P+"/extra",tok("NURSE"),base0).statusCode());
   assertEquals(413,call("POST",P,tok("NURSE"),"{\"commandId\":\""+"a".repeat(5000)+"\"}").statusCode());
   assertEquals(before,count("SELECT count(*) FROM patient_master_index WHERE tenant_id=?",tenant),"no refusal wrote a patient");
  }finally{server.stop(0);}
 }

 @Test void concurrentHttpRetriesOfOneCommandCreateExactlyOnePatientAndCase()throws Exception{
  ready();start();try{
   UUID cmd=UUID.randomUUID();String b=body(cmd,"REFERRAL");
   var pool=Executors.newFixedThreadPool(8);var go=new CountDownLatch(1);List<Future<HttpResponse<String>>> fs=new ArrayList<>();
   for(int i=0;i<8;i++)fs.add(pool.submit(()->{go.await();return call("POST",P,tok("NURSE"),b);}));
   go.countDown();int created=0;Set<String> patients=new HashSet<>();
   for(var f:fs){var r=f.get(60,TimeUnit.SECONDS);assertTrue(r.statusCode()==201||r.statusCode()==200,r.body());if(r.statusCode()==201)created++;patients.add(field(r.body(),"patientId"));}
   pool.shutdown();
   assertEquals(1,created);assertEquals(1,patients.size());
   assertEquals(1L,count("SELECT count(*) FROM m03_emergency_intakes WHERE command_id=?",cmd));
  }finally{server.stop(0);}
 }
}
