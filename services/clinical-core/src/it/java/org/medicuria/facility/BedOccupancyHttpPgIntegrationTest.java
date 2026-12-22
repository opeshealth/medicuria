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

/** M04 bed authority over loopback HTTP -> bearer admission -> restricted PostgreSQL role. Synthetic identities only. */
final class BedOccupancyHttpPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> FULL=Set.of("patient:register","patient:identity-review","bed:manage","bed:assign","bed:read");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final UUID nurse=UUID.randomUUID(),viewer=UUID.randomUUID(),elsewhere=UUID.randomUUID();
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private static String tok(String n){return "MEDICURIA_BED_TEST_TOKEN_"+n+"_0123456789";}
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private void start()throws Exception{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"BH1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"BH2-"+fac2);
  }
  Map<String,UUID> actors=Map.of(tok("NURSE"),nurse,tok("VIEWER"),viewer,tok("ELSE"),elsewhere);Instant now=Instant.now();
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,tenant,a.equals(elsewhere)?fac2:fac,now.minusSeconds(60),now.plusSeconds(600),true,false));},
   id->Optional.of(new TrustedSessionAdmission.Privileges(id.actor().equals(viewer)?Set.of("bed:read"):FULL,Set.of(),true,true)),"synthetic-issuer","medicuria-tests");
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",new BedOccupancyHttpHandler(new BearerAdmission(session),this::connectionsFor,Clock.systemUTC()).withDischargePayment((a,p,e)->new DischargePaymentClearance.Answer("PAID",true,"account:synthetic")));server.start();
  base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 private BedOccupancyJdbc.Connections connectionsFor(TrustedAccessContext a){return scoped(a);}
 private HttpResponse<String> call(String method,String path,String token,String body)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(token!=null)b.header("Authorization","Bearer "+token);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String field(String json,String key){var m=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}]*)").matcher(json);return m.find()?m.group(1):null;}
 private UUID patient()throws Exception{
  UUID p=UUID.randomUUID();
  try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);}
  return p;
 }

 @Test void wardBedAssignTransferReleaseOverRealHttpAndPostgres()throws Exception{
  ready();start();try{
   var w=call("POST","/api/v1/clinical/wards",tok("NURSE"),"{\"code\":\"MED1\",\"name\":\"Medical Ward 1\"}");assertEquals(201,w.statusCode(),w.body());String ward=field(w.body(),"wardId");
   String b1=field(call("POST","/api/v1/clinical/wards/"+ward+"/beds",tok("NURSE"),"{\"code\":\"B1\"}").body(),"bedId");
   String b2=field(call("POST","/api/v1/clinical/wards/"+ward+"/beds",tok("NURSE"),"{\"code\":\"B2\"}").body(),"bedId");
   UUID p=patient(),enc=UUID.randomUUID();
   String assign="{\"commandId\":\""+UUID.randomUUID()+"\",\"encounterId\":\""+enc+"\",\"patientId\":\""+p+"\"}";
   var r=call("POST","/api/v1/clinical/beds/"+b1+"/assignments",tok("NURSE"),assign);assertEquals(201,r.statusCode(),r.body());String asg=field(r.body(),"assignmentId");
   assertEquals(200,call("POST","/api/v1/clinical/beds/"+b1+"/assignments",tok("NURSE"),assign).statusCode(),"same command replays");
   assertEquals(409,call("POST","/api/v1/clinical/beds/"+b1+"/assignments",tok("NURSE"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"encounterId\":\""+UUID.randomUUID()+"\",\"patientId\":\""+patient()+"\"}").statusCode(),"occupied");
   var occ=call("GET","/api/v1/clinical/wards/occupancy",tok("VIEWER"),null);assertEquals(200,occ.statusCode());assertTrue(occ.body().contains("\"occupied\":1"),occ.body());
   assertTrue(occ.body().contains("\"asOf\":\"")&&occ.body().contains("\"bedProjection\":{\"state\":\"NOT_RUNNING\",\"worker\":\"NOT_RUNNING\",\"pendingChanges\":1"),occ.body());
   assertEquals(200,call("GET","/api/v1/clinical/encounters/"+enc+"/bed",tok("VIEWER"),null).statusCode());
   var board=call("GET","/api/v1/clinical/wards/"+ward+"/beds",tok("VIEWER"),null);assertEquals(200,board.statusCode(),board.body());
   assertTrue(board.body().contains("\"bed\":\"B1\"")&&board.body().contains("\"encounterId\":\""+enc+"\"")&&board.body().contains("\"assignmentId\":null")&&board.body().contains("\"bedProjection\":{"),board.body());
   assertEquals(404,call("GET","/api/v1/clinical/wards/"+UUID.randomUUID()+"/beds",tok("VIEWER"),null).statusCode());
   var t=call("POST","/api/v1/clinical/encounters/"+enc+"/bed-transfer",tok("NURSE"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"toBedId\":\""+b2+"\",\"reason\":\"BED_CHANGE\"}");assertEquals(201,t.statusCode(),t.body());
   assertEquals(409,call("POST","/api/v1/clinical/bed-assignments/"+asg+"/release",tok("NURSE"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"reason\":\"DISCHARGED\"}").statusCode(),"the old stay was already released by the transfer");
   String newAsg=field(t.body(),"assignmentId");
   assertEquals(200,call("POST","/api/v1/clinical/bed-assignments/"+newAsg+"/release",tok("NURSE"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"reason\":\"DISCHARGED\"}").statusCode());
   assertEquals(0L,count("SELECT count(*) FROM bed_assignments WHERE tenant_id=? AND released_at IS NULL",tenant));
   assertEquals(2L,count("SELECT count(*) FROM bed_assignments WHERE tenant_id=?",tenant),"the ledger keeps both stays");
  }finally{server.stop(0);}
 }

 @Test void theBoundaryFailsClosed()throws Exception{
  ready();start();try{
   assertEquals(401,call("GET","/api/v1/clinical/wards/occupancy",null,null).statusCode());
   assertEquals(401,call("GET","/api/v1/clinical/wards/occupancy",tok("NOBODY"),null).statusCode());
   var forged=HttpRequest.newBuilder(base.resolve("/api/v1/clinical/wards/occupancy")).header("Authorization","Bearer "+tok("NURSE")).header("X-Facility-Id",UUID.randomUUID().toString()).GET().build();
   assertEquals(400,client.send(forged,HttpResponse.BodyHandlers.ofString()).statusCode());
   assertEquals(403,call("POST","/api/v1/clinical/wards",tok("VIEWER"),"{\"code\":\"X1\",\"name\":\"No\"}").statusCode(),"read-only actor cannot manage");
   assertEquals(400,call("POST","/api/v1/clinical/wards",tok("NURSE"),"{\"code\":\"X1\",\"name\":\"No\",\"tenantId\":\"1\"}").statusCode(),"scope-bearing field");
   assertEquals(422,call("POST","/api/v1/clinical/wards",tok("NURSE"),"{\"code\":\"bad code\",\"name\":\"No\"}").statusCode());
   assertEquals(405,call("PUT","/api/v1/clinical/wards",tok("NURSE"),"{}").statusCode());
   assertEquals(404,call("GET","/api/v1/clinical/beds/not-a-uuid/assignments",tok("NURSE"),null).statusCode());
   var w=call("POST","/api/v1/clinical/wards",tok("NURSE"),"{\"code\":\"SEC1\",\"name\":\"Secure\"}");String ward=field(w.body(),"wardId");
   assertEquals(404,call("POST","/api/v1/clinical/wards/"+ward+"/beds",tok("ELSE"),"{\"code\":\"B1\"}").statusCode(),"another facility cannot touch the ward");
   assertTrue(call("GET","/api/v1/clinical/wards/occupancy",tok("ELSE"),null).body().contains("\"wards\":[]"));
  }finally{server.stop(0);}
 }
}
