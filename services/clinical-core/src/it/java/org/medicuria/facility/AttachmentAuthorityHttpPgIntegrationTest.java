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

/** M05 attachment/authority adapter over loopback HTTP -> bearer admission -> restricted PostgreSQL role. Synthetic identities only. */
final class AttachmentAuthorityHttpPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> CLERK=Set.of("attachment:register","attachment:read","attachment:withdraw-consent");
 private static final Set<String> SCANNER=Set.of("attachment:scan-result","attachment:read");
 private static final Set<String> CRED=Set.of("authority:grant");
 private static final String SHA="c".repeat(64),SHA2="d".repeat(64);
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final UUID clerk=UUID.randomUUID(),scanner=UUID.randomUUID(),cred=UUID.randomUUID(),elsewhere=UUID.randomUUID(),prac=UUID.randomUUID();
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private static String tok(String n){return "MEDICURIA_ATT_TEST_TOKEN_"+n+"_0123456789";}
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private void start()throws Exception{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"AT1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"AT2-"+fac2);
  }
  Map<String,UUID> actors=Map.of(tok("CLERK"),clerk,tok("SCAN"),scanner,tok("CRED"),cred,tok("ELSE"),elsewhere);Instant now=Instant.now();
  Map<UUID,Set<String>> caps=Map.of(clerk,CLERK,scanner,SCANNER,cred,CRED,elsewhere,CLERK);
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,tenant,a.equals(elsewhere)?fac2:fac,now.minusSeconds(60),now.plusSeconds(600),true,false));},
   id->Optional.of(new TrustedSessionAdmission.Privileges(caps.get(id.actor()),Set.of(),true,true)),"synthetic-issuer","medicuria-tests");
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",new AttachmentAuthorityHttpHandler(new BearerAdmission(session),this::scoped,Clock.systemUTC()));server.start();
  base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 private HttpResponse<String> call(String method,String path,String token,String body)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(token!=null)b.header("Authorization","Bearer "+token);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String field(String json,String key){var m=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}]*)").matcher(json);return m.find()?m.group(1):null;}
 private UUID patient()throws Exception{UUID p=UUID.randomUUID();try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);}return p;}
 private String register(UUID patient,UUID note){
  return "{\"commandId\":\""+UUID.randomUUID()+"\",\"patientId\":\""+patient+"\",\"noteRef\":\""+note+"\",\"storageRef\":\"objstore/synthetic/file-0002\",\"contentSha256\":\""+SHA+"\",\"mediaType\":\"image/png\",\"sizeBytes\":2048,\"consentRef\":\""+UUID.randomUUID()+"\"}";
 }
 private static String scan(String status){return "{\"status\":\""+status+"\",\"engine\":\"synthetic-engine-1\",\"reportSha256\":\""+SHA2+"\"}";}

 @Test void aFileIsReleasableOnlyAfterAnIndependentScannerVerdictOverRealHttp()throws Exception{
  ready();start();try{
   UUID enc=UUID.randomUUID(),note=UUID.randomUUID(),p=patient();String reg="/api/v1/clinical/encounters/"+enc+"/attachments";String body=register(p,note);
   var r=call("POST",reg,tok("CLERK"),body);assertEquals(201,r.statusCode(),r.body());String id=field(r.body(),"attachmentId");
   assertEquals(200,call("POST",reg,tok("CLERK"),body).statusCode(),"replay");
   assertTrue(call("GET","/api/v1/clinical/attachments/"+id+"/release",tok("CLERK"),null).body().contains("\"releasable\":false"));
   assertEquals(403,call("POST","/api/v1/clinical/attachments/"+id+"/scan-result",tok("CLERK"),scan("CLEAN")).statusCode(),"the uploader cannot declare it clean");
   assertEquals(422,call("POST","/api/v1/clinical/attachments/"+id+"/scan-result",tok("SCAN"),scan("PENDING")).statusCode());
   assertEquals(400,call("POST","/api/v1/clinical/attachments/"+id+"/scan-result",tok("SCAN"),"{\"status\":\"CLEAN\",\"engine\":\"e1\",\"reportSha256\":\""+SHA2+"\",\"scannedBy\":\""+clerk+"\"}").statusCode(),"scannedBy is not a field");
   assertEquals(200,call("POST","/api/v1/clinical/attachments/"+id+"/scan-result",tok("SCAN"),scan("CLEAN")).statusCode());
   assertEquals(409,call("POST","/api/v1/clinical/attachments/"+id+"/scan-result",tok("SCAN"),scan("INFECTED")).statusCode(),"verdict is final");
   assertTrue(call("GET","/api/v1/clinical/attachments/"+id+"/release",tok("CLERK"),null).body().contains("\"releasable\":true"));
   var list=call("GET","/api/v1/clinical/notes/"+note+"/attachments",tok("CLERK"),null);assertEquals(200,list.statusCode());assertFalse(list.body().contains("objstore"),"storage pointer never listed");
   assertEquals(200,call("POST","/api/v1/clinical/attachments/"+id+"/consent-withdrawal",tok("CLERK"),"{}").statusCode());
   assertEquals(409,call("POST","/api/v1/clinical/attachments/"+id+"/consent-withdrawal",tok("CLERK"),"{}").statusCode());
   assertTrue(call("GET","/api/v1/clinical/attachments/"+id+"/release",tok("CLERK"),null).body().contains("\"releasable\":false"),"withdrawn consent blocks release");
  }finally{server.stop(0);}
 }

 @Test void authorityGrantsAreScopedAndRevocableAndTheBoundaryFailsClosed()throws Exception{
  ready();start();try{
   UUID credential;try(Connection c=admin()){credential=CredentialSeed.verified(c,tenant,fac,prac);}
   String g="{\"commandId\":\""+UUID.randomUUID()+"\",\"practitionerId\":\""+prac+"\",\"credentialId\":\""+credential+"\",\"privilegeCode\":\"NOTE_SIGN_GENERAL\",\"evidenceRef\":\"credential-check/synthetic-0002\",\"validFrom\":\""+Instant.now().minusSeconds(60)+"\"}";
   assertEquals(403,call("POST","/api/v1/clinical/authority-grants",tok("CLERK"),g).statusCode(),"no authority:grant capability");
   var r=call("POST","/api/v1/clinical/authority-grants",tok("CRED"),g);assertEquals(201,r.statusCode(),r.body());String id=field(r.body(),"grantId");
   assertEquals(200,call("POST","/api/v1/clinical/authority-grants",tok("CRED"),g).statusCode(),"replay");
   assertEquals(400,call("POST","/api/v1/clinical/authority-grants",tok("CRED"),g.replace("}",",\"grantedBy\":\"x\"}")).statusCode());
   assertEquals(400,call("POST","/api/v1/clinical/authority-grants",tok("CRED"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"practitionerId\":\""+prac+"\",\"credentialId\":\""+credential+"\",\"privilegeCode\":\"NOTE_SIGN_GENERAL\",\"evidenceRef\":\"credential-check/synthetic-0002\",\"validFrom\":\"yesterday\"}").statusCode(),"unparseable time");
   assertEquals(403,call("POST","/api/v1/clinical/authority-grants/"+id+"/revocation",tok("ELSE"),"{\"reasonCode\":\"CREDENTIAL_LAPSED\"}").statusCode(),"no authority:grant capability");
   assertEquals(403,call("POST","/api/v1/clinical/authority-grants/"+id+"/revocation",tok("CLERK"),"{\"reasonCode\":\"CREDENTIAL_LAPSED\"}").statusCode());
   assertEquals(422,call("POST","/api/v1/clinical/authority-grants/"+id+"/revocation",tok("CRED"),"{\"reasonCode\":\"lapsed\"}").statusCode());
   assertEquals(200,call("POST","/api/v1/clinical/authority-grants/"+id+"/revocation",tok("CRED"),"{\"reasonCode\":\"CREDENTIAL_LAPSED\"}").statusCode());
   assertEquals(409,call("POST","/api/v1/clinical/authority-grants/"+id+"/revocation",tok("CRED"),"{\"reasonCode\":\"CREDENTIAL_LAPSED\"}").statusCode());
   assertEquals(1L,count("SELECT count(*) FROM professional_authority_grants WHERE tenant_id=? AND practitioner_id=?",tenant,prac));
   assertEquals(401,call("GET","/api/v1/clinical/notes/"+UUID.randomUUID()+"/attachments",null,null).statusCode());
   assertEquals(401,call("GET","/api/v1/clinical/notes/"+UUID.randomUUID()+"/attachments",tok("NOBODY"),null).statusCode());
   var forged=HttpRequest.newBuilder(base.resolve("/api/v1/clinical/notes/"+UUID.randomUUID()+"/attachments")).header("Authorization","Bearer "+tok("CLERK")).header("X-Facility-Id",fac2.toString()).GET().build();
   assertEquals(400,client.send(forged,HttpResponse.BodyHandlers.ofString()).statusCode());
   assertEquals(405,call("DELETE","/api/v1/clinical/authority-grants",tok("CRED"),null).statusCode());
   assertEquals(404,call("GET","/api/v1/clinical/attachments/not-a-uuid/release",tok("CLERK"),null).statusCode());
  }finally{server.stop(0);}
 }

 @Test void anotherFacilityCannotSeeOrActOnAReference()throws Exception{
  ready();start();try{
   UUID enc=UUID.randomUUID(),note=UUID.randomUUID(),p=patient();
   var r=call("POST","/api/v1/clinical/encounters/"+enc+"/attachments",tok("CLERK"),register(p,note));String id=field(r.body(),"attachmentId");
   assertTrue(call("GET","/api/v1/clinical/notes/"+note+"/attachments",tok("ELSE"),null).body().contains("\"attachments\":[]"));
   assertTrue(call("GET","/api/v1/clinical/attachments/"+id+"/release",tok("ELSE"),null).body().contains("\"releasable\":false"));
   assertEquals(404,call("POST","/api/v1/clinical/attachments/"+id+"/consent-withdrawal",tok("ELSE"),"{}").statusCode());
   assertEquals(404,call("POST","/api/v1/clinical/encounters/"+enc+"/attachments",tok("ELSE"),register(p,note)).statusCode(),"patient is not visible in the other facility");
  }finally{server.stop(0);}
 }
}
