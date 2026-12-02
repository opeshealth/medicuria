package org.medicuria.registration;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;

/** M01 HTTP adapter end-to-end: loopback HTTP -> bearer admission -> restricted PostgreSQL role (FORCE RLS). Synthetic identities only. */
final class PatientRegistryHttpPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> FULL=Set.of("patient:register","patient:identity-review","patient:read","patient:update","patient:correct","patient:identity-verify","patient:merge-request","patient:merge-decide");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final UUID alice=UUID.randomUUID(),bob=UUID.randomUUID(),reader=UUID.randomUUID(),elsewhere=UUID.randomUUID();
 private static String tok(String n){return ("MEDICURIA_HTTP_TEST_TOKEN_"+n+"_0123456789");}
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private String str(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getString(1);}}}

 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private void start()throws Exception{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"H1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"H2-"+fac2);
  }
  Map<String,UUID> actors=Map.of(tok("ALICE"),alice,tok("BOB"),bob,tok("READER"),reader,tok("ELSE"),elsewhere);
  Instant now=Instant.now();
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,tenant,a.equals(elsewhere)?fac2:fac,now.minusSeconds(60),now.plusSeconds(600),true,false));},
   id->Optional.of(new TrustedSessionAdmission.Privileges(id.actor().equals(reader)?Set.of("patient:read"):FULL,Set.of(),true,true)),"synthetic-issuer","medicuria-tests");
  var handler=new PatientRegistryHttpHandler(new BearerAdmission(session),
   a->()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;},
   new PatientRegistryHttpHandler.Posture(){
    public boolean facilityActive(TrustedAccessContext a){return true;}
    public boolean shiftValid(TrustedAccessContext a,Instant n){return true;}
    public boolean grantsCurrent(TrustedAccessContext a,Instant n){return true;}},
   Clock.systemUTC(),new byte[32]);
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);server.createContext("/",handler);server.start();
  base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 private HttpResponse<String> call(String method,String path,String token,String body)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));
  if(token!=null)b.header("Authorization","Bearer "+token);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());
  else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String field(String json,String key){var m=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}]*)").matcher(json);return m.find()?m.group(1):null;}
 private String registerBody(UUID cmd,String name){return "{\"commandId\":\""+cmd+"\",\"legalName\":\""+name+"\",\"dateOfBirth\":\"1988-03-02\",\"birthInformation\":\"KNOWN\",\"language\":\"fr\",\"duplicateReviewCleared\":true}";}
 private String update(UUID cmd,int rev,String name){return "{\"commandId\":\""+cmd+"\",\"expectedRevision\":"+rev+",\"reasonCode\":\"SPELLING_FIX\",\"legalName\":\""+name+"\",\"dateOfBirth\":\"1988-03-02\",\"birthInformation\":\"KNOWN\",\"language\":\"fr\"}";}

 @Test void registerReadUpdateVerifyAndMergeOverRealHttpAndPostgres()throws Exception{
  ready();start();try{
   var r=call("POST","/api/v1/clinical/patients",tok("ALICE"),registerBody(UUID.randomUUID(),"Http Patient"));
   assertEquals(201,r.statusCode(),r.body());String p=field(r.body(),"patientId");assertEquals("PROVISIONAL",field(r.body(),"identityStatus"));
   var read=call("GET","/api/v1/clinical/patients/"+p,tok("ALICE"),null);assertEquals(200,read.statusCode(),read.body());assertTrue(read.body().contains("Http Patient"));
   assertEquals("no-store, private",read.headers().firstValue("Cache-Control").orElse(""));
   var up=call("POST","/api/v1/clinical/patients/"+p+"/demographics",tok("ALICE"),update(UUID.randomUUID(),1,"Http Patient Two"));
   assertEquals(200,up.statusCode(),up.body());assertEquals("2",field(up.body(),"revision"));
   assertEquals(409,call("POST","/api/v1/clinical/patients/"+p+"/demographics",tok("ALICE"),update(UUID.randomUUID(),1,"Stale")).statusCode(),"stale revision");
   String vbody="{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedRevision\":2,\"evidenceRef\":\"national-id-check-77\"}";
   assertEquals(409,call("POST","/api/v1/clinical/patients/"+p+"/identity-verification",tok("ALICE"),vbody).statusCode(),"registrar cannot verify own registration");
   assertEquals(200,call("POST","/api/v1/clinical/patients/"+p+"/identity-verification",tok("BOB"),vbody).statusCode());
   assertEquals("VERIFIED",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?::uuid",p));
   var second=call("POST","/api/v1/clinical/patients",tok("ALICE"),registerBody(UUID.randomUUID(),"Http Patient Dup"));String q=field(second.body(),"patientId");
   var mr=call("POST","/api/v1/clinical/patients/merge-requests",tok("ALICE"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"sourcePatientId\":\""+q+"\",\"targetPatientId\":\""+p+"\",\"evidenceRef\":\"duplicate-review-http1\"}");
   assertEquals(201,mr.statusCode(),mr.body());String req=field(mr.body(),"requestId");
   assertEquals("PROVISIONAL",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?::uuid",q));
   String dec="{\"commandId\":\""+UUID.randomUUID()+"\",\"approve\":true,\"reasonCode\":\"CONFIRMED_SAME\"}";
   assertEquals(409,call("POST","/api/v1/clinical/patients/merge-requests/"+req+"/decision",tok("ALICE"),dec).statusCode(),"requester cannot decide");
   assertEquals(200,call("POST","/api/v1/clinical/patients/merge-requests/"+req+"/decision",tok("BOB"),dec).statusCode());
   assertEquals("MERGED",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?::uuid",q));
   var page=call("GET","/api/v1/clinical/patients?limit=1",tok("ALICE"),null);assertEquals(200,page.statusCode());assertTrue(page.body().contains("nextCursor"));
  }finally{server.stop(0);}
 }

 @Test void theBoundaryFailsClosed()throws Exception{
  ready();start();try{
   String reg=registerBody(UUID.randomUUID(),"Closed Door");
   assertEquals(401,call("POST","/api/v1/clinical/patients",null,reg).statusCode());
   assertEquals(401,call("GET","/api/v1/clinical/patients",tok("NOBODY"),null).statusCode());
   var forged=HttpRequest.newBuilder(base.resolve("/api/v1/clinical/patients")).header("Authorization","Bearer "+tok("ALICE")).header("X-Tenant-Id",UUID.randomUUID().toString()).GET().build();
   assertEquals(400,client.send(forged,HttpResponse.BodyHandlers.ofString()).statusCode(),"caller-supplied scope headers are refused");
   var wrongType=HttpRequest.newBuilder(base.resolve("/api/v1/clinical/patients")).header("Authorization","Bearer "+tok("ALICE")).header("Content-Type","text/plain").POST(HttpRequest.BodyPublishers.ofString(reg)).build();
   assertEquals(415,client.send(wrongType,HttpResponse.BodyHandlers.ofString()).statusCode());
   assertEquals(400,call("POST","/api/v1/clinical/patients",tok("ALICE"),reg.replace("}",",\"tenantId\":\""+tenant+"\"}")).statusCode(),"scope-bearing body fields are refused");
   assertEquals(400,call("POST","/api/v1/clinical/patients",tok("ALICE"),"{\"commandId\":\"x\"").statusCode(),"malformed JSON");
   assertEquals(404,call("GET","/api/v1/clinical/patients/not-a-uuid",tok("ALICE"),null).statusCode());
   assertEquals(405,call("DELETE","/api/v1/clinical/patients",tok("ALICE"),null).statusCode());
   assertEquals(403,call("POST","/api/v1/clinical/patients",tok("READER"),reg).statusCode(),"read-only actor cannot register");
   var made=call("POST","/api/v1/clinical/patients",tok("ALICE"),registerBody(UUID.randomUUID(),"Visible Only Here"));String p=field(made.body(),"patientId");
   assertEquals(403,call("POST","/api/v1/clinical/patients/"+p+"/demographics",tok("READER"),update(UUID.randomUUID(),1,"Nope Nope")).statusCode());
   assertEquals(404,call("GET","/api/v1/clinical/patients/"+p,tok("ELSE"),null).statusCode(),"another facility cannot see the patient");
   assertEquals(200,call("GET","/api/v1/clinical/patients/"+p,tok("READER"),null).statusCode());
   assertEquals(1L,count("SELECT count(*) FROM patient_master_index WHERE tenant_id=?",tenant),"only the one legitimate registration exists");
  }finally{server.stop(0);}
 }
}
