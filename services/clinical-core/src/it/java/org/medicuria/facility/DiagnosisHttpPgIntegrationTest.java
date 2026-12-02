package org.medicuria.facility;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;

/** M05 diagnosis adapter over loopback HTTP -> bearer admission -> restricted PostgreSQL role. Synthetic identities only. */
final class DiagnosisHttpPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> FULL=Set.of("diagnosis:record","diagnosis:correct","diagnosis:read");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final UUID doctor=UUID.randomUUID(),viewer=UUID.randomUUID(),elsewhere=UUID.randomUUID();
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private static String tok(String n){return "MEDICURIA_DX_TEST_TOKEN_"+n+"_0123456789";}
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private void start()throws Exception{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"DX1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"DX2-"+fac2);
  }
  Map<String,UUID> actors=Map.of(tok("DOC"),doctor,tok("VIEW"),viewer,tok("ELSE"),elsewhere);Instant now=Instant.now();
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,tenant,a.equals(elsewhere)?fac2:fac,now.minusSeconds(60),now.plusSeconds(600),true,false));},
   id->Optional.of(new TrustedSessionAdmission.Privileges(id.actor().equals(viewer)?Set.of("diagnosis:read"):FULL,Set.of(),true,true)),"synthetic-issuer","medicuria-tests");
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",new DiagnosisHttpHandler(new BearerAdmission(session),this::scoped0,Clock.systemUTC()));server.start();
  base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 private BedOccupancyJdbc.Connections scoped0(TrustedAccessContext a){return scoped(a);}
 private HttpResponse<String> call(String method,String path,String token,String body)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(token!=null)b.header("Authorization","Bearer "+token);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String field(String json,String key){var m=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}]*)").matcher(json);return m.find()?m.group(1):null;}
 private UUID patient()throws Exception{UUID p=UUID.randomUUID();try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);}return p;}
 private String record(UUID patient,String code,String certainty,String role){
  return "{\"commandId\":\""+UUID.randomUUID()+"\",\"patientId\":\""+patient+"\",\"codeSystem\":\"ICD-10\",\"code\":\""+code+"\",\"display\":\"Synthetic "+code+"\",\"certainty\":\""+certainty+"\",\"role\":\""+role+"\"}";
 }
 private String correction(String code,String certainty,String role){
  return "{\"commandId\":\""+UUID.randomUUID()+"\",\"codeSystem\":\"ICD-10\",\"code\":\""+code+"\",\"display\":\"Synthetic "+code+"\",\"certainty\":\""+certainty+"\",\"role\":\""+role+"\"}";
 }

 @Test void recordCorrectErrorAndReadLineageOverRealHttpAndPostgres()throws Exception{
  ready();start();try{
   UUID enc=UUID.randomUUID(),p=patient();String path="/api/v1/clinical/encounters/"+enc+"/diagnoses";
   String body=record(p,"J18.9","SUSPECTED","PRIMARY");
   var r=call("POST",path,tok("DOC"),body);assertEquals(201,r.statusCode(),r.body());String d1=field(r.body(),"diagnosisId");
   assertEquals(200,call("POST",path,tok("DOC"),body).statusCode(),"replay");
   assertEquals(409,call("POST",path,tok("DOC"),record(p,"A41.9","CONFIRMED","PRIMARY")).statusCode(),"second primary");
   var c=call("POST","/api/v1/clinical/diagnoses/"+d1+"/correction",tok("DOC"),correction("J18.9","CONFIRMED","PRIMARY"));assertEquals(201,c.statusCode(),c.body());String d2=field(c.body(),"diagnosisId");
   assertEquals(409,call("POST","/api/v1/clinical/diagnoses/"+d1+"/correction",tok("DOC"),correction("J18.9","RULED_OUT","PRIMARY")).statusCode(),"superseded rows are final");
   var lin=call("GET",path,tok("VIEW"),null);assertEquals(200,lin.statusCode());assertTrue(lin.body().contains("SUPERSEDED")&&lin.body().contains("CONFIRMED")&&lin.body().contains("SUSPECTED"),lin.body());
   assertEquals(422,call("POST","/api/v1/clinical/diagnoses/"+d2+"/error",tok("DOC"),"{\"reasonCode\":\"typo\"}").statusCode());
   assertEquals(200,call("POST","/api/v1/clinical/diagnoses/"+d2+"/error",tok("DOC"),"{\"reasonCode\":\"WRONG_PATIENT\"}").statusCode());
   assertEquals(409,call("POST","/api/v1/clinical/diagnoses/"+d2+"/error",tok("DOC"),"{\"reasonCode\":\"WRONG_PATIENT\"}").statusCode());
   assertEquals(2L,count("SELECT count(*) FROM encounter_diagnoses WHERE encounter_id=?",enc),"nothing was deleted or overwritten");
  }finally{server.stop(0);}
 }

 @Test void theBoundaryFailsClosed()throws Exception{
  ready();start();try{
   UUID enc=UUID.randomUUID(),p=patient();String path="/api/v1/clinical/encounters/"+enc+"/diagnoses";
   assertEquals(401,call("GET",path,null,null).statusCode());
   assertEquals(401,call("GET",path,tok("NOBODY"),null).statusCode());
   var forged=HttpRequest.newBuilder(base.resolve(path)).header("Authorization","Bearer "+tok("DOC")).header("X-Tenant-Id",UUID.randomUUID().toString()).GET().build();
   assertEquals(400,client.send(forged,HttpResponse.BodyHandlers.ofString()).statusCode());
   assertEquals(403,call("POST",path,tok("VIEW"),record(p,"J18.9","CONFIRMED","PRIMARY")).statusCode(),"read-only actor cannot record");
   assertEquals(400,call("POST",path,tok("DOC"),record(p,"J18.9","CONFIRMED","PRIMARY").replace("}",",\"source\":\"AUTO_SUGGESTED\"}")).statusCode(),"a source field is refused: provenance is fixed to the clinician");
   assertEquals(400,call("POST",path,tok("DOC"),record(p,"J18.9","CONFIRMED","PRIMARY").replace("}",",\"tenantId\":\"1\"}")).statusCode());
   assertEquals(422,call("POST",path,tok("DOC"),record(p,"J18.9","LIKELY","PRIMARY")).statusCode());
   assertEquals(404,call("POST",path,tok("DOC"),record(UUID.randomUUID(),"J18.9","CONFIRMED","PRIMARY")).statusCode(),"unknown patient");
   assertEquals(405,call("DELETE",path,tok("DOC"),null).statusCode());
   assertEquals(404,call("GET","/api/v1/clinical/encounters/not-a-uuid/diagnoses",tok("DOC"),null).statusCode());
   var made=call("POST",path,tok("DOC"),record(p,"J18.9","CONFIRMED","PRIMARY"));String d=field(made.body(),"diagnosisId");
   assertTrue(call("GET",path,tok("ELSE"),null).body().contains("\"diagnoses\":[]"),"another facility sees nothing");
   assertEquals(404,call("POST","/api/v1/clinical/diagnoses/"+d+"/error",tok("ELSE"),"{\"reasonCode\":\"WRONG_PATIENT\"}").statusCode());
   assertEquals(1L,count("SELECT count(*) FROM encounter_diagnoses WHERE tenant_id=?",tenant),"only the one legitimate record exists");
  }finally{server.stop(0);}
 }
}
