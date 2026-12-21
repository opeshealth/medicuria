package org.medicuria.registration;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.http.BearerAdmission;
import org.medicuria.longitudinal.LongitudinalEnvelopeCrypto;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;

/** M01 attribute adapter over loopback HTTP, signed-session admission and the restricted PostgreSQL role. Synthetic values only. */
final class PatientAttributeHttpPgIntegrationTest {
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> FULL=Set.of("patient:register","patient:identity-review","patient:read",PatientAttributeService.READ,PatientAttributeService.WRITE,PatientAttributeService.SEARCH,PatientAttributeService.CODE_PROPOSE,PatientAttributeService.CODE_DECIDE);
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),alice=UUID.randomUUID(),bob=UUID.randomUUID(),reader=UUID.randomUUID();
 private static final SecretKey AES=new SecretKeySpec(new byte[32],"AES");
 private static final LongitudinalEnvelopeCrypto.KeyResolver RES=new LongitudinalEnvelopeCrypto.KeyResolver(){public String activeId(){return "syn-attr-1";}public SecretKey activeKey(){return AES;}public SecretKey resolve(String id){return AES;}};
 private static final PatientAttributeKeys KEYS=new PatientAttributeKeys(){public LongitudinalEnvelopeCrypto.KeyResolver envelope(){return RES;}public byte[] hmacKey(){return new byte[32];}};
 private static String tok(String n){return "MEDICURIA_ATTR_TEST_TOKEN_"+n+"_0123456789";}
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private HttpServer server;private URI base;private final HttpClient client=HttpClient.newHttpClient();
 private void start(PatientAttributeKeys keys)throws Exception{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"H-"+fac);
  }
  Map<String,UUID> actors=Map.of(tok("ALICE"),alice,tok("BOB"),bob,tok("READER"),reader);Instant now=Instant.now();
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,tenant,fac,now.minusSeconds(60),now.plusSeconds(600),true,false));},
   id->Optional.of(new TrustedSessionAdmission.Privileges(id.actor().equals(reader)?Set.of("patient:read"):FULL,Set.of(),true,true)),"synthetic-issuer","medicuria-tests");
  var handler=new PatientAttributeHttpHandler(new BearerAdmission(session),a->new PatientAttributeService(scoped(a),keys,3),null,Clock.systemUTC());
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);server.createContext("/",handler);server.start();base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 private RegistrationJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private HttpResponse<String> call(String method,String path,String token,String body,String... headers)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve("/api/v1/clinical/patients"+path));if(token!=null)b.header("Authorization","Bearer "+token);if(headers.length>0)b.headers(headers);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String field(String json,String key){var m=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}]*)").matcher(json);return m.find()?m.group(1):null;}
 private UUID patient()throws Exception{var a=new TrustedAccessContext(tenant,fac,alice,FULL,Set.of());var d=new RegistrationDraft("Http Attr",LocalDate.of(1990,1,2),null,RegistrationDraft.BirthInformation.KNOWN,"en",true,RegistrationDraft.AdministrativeSex.FEMALE);var cmd=new RegistrationCommand(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),new byte[32],d,Instant.now());assertEquals(RegistrationJdbc.State.COMMITTED,new RegistrationJdbc(scoped(a)).create(a,cmd,true,true,true,false,Instant.now()).state());return cmd.patientId();}
 private static String cmd(){return UUID.randomUUID().toString();}

 @Test void governedCodeAndIdentifierFlowOverHttpWithBoundaryRefusals()throws Exception{
  Assumptions.assumeTrue("1".equals(env("MEDICURIA_CC_PG_TEST")));start(KEYS);try{
   UUID p=patient();
   var empty=call("GET","/attribute-codes",tok("ALICE"),null);assertEquals(200,empty.statusCode(),empty.body());assertTrue(empty.body().contains("\"code\":\"PASSPORT\"")&&empty.body().contains("\"installed\":true"),empty.body());
   var prop=call("POST","/attribute-codes",tok("ALICE"),"{\"commandId\":\""+cmd()+"\",\"codeKind\":\"IDENTIFIER_SYSTEM\",\"code\":\"SYN.HTTP\",\"labelEn\":\"Syn\",\"labelFr\":\"Syn\",\"issuerRequired\":false,\"reasonCode\":\"TEST_SETUP\"}");
   assertEquals(201,prop.statusCode(),prop.body());String code=field(prop.body(),"codeId");
   var self=call("POST","/attribute-codes/"+code+"/decision",tok("ALICE"),"{\"commandId\":\""+cmd()+"\",\"approve\":true,\"reasonCode\":\"TEST_OK\"}");assertEquals(409,self.statusCode());
   assertEquals(201,call("POST","/attribute-codes/"+code+"/decision",tok("BOB"),"{\"commandId\":\""+cmd()+"\",\"approve\":true,\"reasonCode\":\"TEST_OK\"}").statusCode());
   String c=cmd(),body="{\"commandId\":\""+c+"\",\"kind\":\"IDENTIFIER\",\"code\":\"SYN.HTTP\",\"value\":\"HTTP-VALUE-1\"}";
   var add=call("POST","/"+p+"/attributes",tok("ALICE"),body);assertEquals(201,add.statusCode(),add.body());
   var again=call("POST","/"+p+"/attributes",tok("ALICE"),body);assertEquals(200,again.statusCode());assertEquals("true",field(again.body(),"replay"));
   var read=call("GET","/"+p+"/attributes",tok("ALICE"),null);assertEquals(200,read.statusCode(),read.body());assertTrue(read.body().contains("HTTP-VALUE-1"));assertEquals("no-store, private",read.headers().firstValue("Cache-Control").orElse(""));
   assertEquals(403,call("GET","/"+p+"/attributes",tok("READER"),null).statusCode());
   assertEquals(401,call("GET","/"+p+"/attributes",null,null).statusCode());
   assertEquals(400,call("GET","/"+p+"/attributes",tok("ALICE"),null,"X-Facility-Id",UUID.randomUUID().toString()).statusCode(),"forged scope header");
   assertEquals(400,call("POST","/"+p+"/attributes",tok("ALICE"),"{\"commandId\":\""+cmd()+"\",\"kind\":\"ALIAS\",\"value\":\"x\",\"tenantId\":\"y\"}").statusCode(),"unknown body field");
   assertEquals(404,call("GET","/search?legalName=x",tok("ALICE"),null).statusCode(),"search terms are refused in a URL");
   assertEquals(405,call("GET","/search",tok("ALICE"),null).statusCode());
   for(int i=0;i<3;i++)assertEquals(200,call("POST","/search",tok("BOB"),"{\"legalName\":\"Http Attr\",\"dateOfBirth\":\"1990-01-02\"}").statusCode());
   assertEquals(429,call("POST","/search",tok("BOB"),"{\"legalName\":\"Http Attr\",\"dateOfBirth\":\"1990-01-02\"}").statusCode());
   assertEquals(503,call("POST","/search-index/run",tok("ALICE"),"{\"limit\":10}").statusCode(),"no indexing role configured");
  }finally{server.stop(0);}
 }

 @Test void unconfiguredKeyCustodyAnswersServiceUnavailable()throws Exception{
  Assumptions.assumeTrue("1".equals(env("MEDICURIA_CC_PG_TEST")));start(PatientAttributeKeys.UNCONFIGURED);try{
   UUID p=patient();
   var r=call("POST","/"+p+"/attributes",tok("ALICE"),"{\"commandId\":\""+cmd()+"\",\"kind\":\"ALIAS\",\"value\":\"x\"}");assertEquals(503,r.statusCode(),r.body());assertTrue(r.body().contains("attributes_not_configured"));
   var s=call("POST","/search",tok("ALICE"),"{\"legalName\":\"Http Attr\",\"dateOfBirth\":\"1990-01-02\"}");assertEquals(503,s.statusCode());assertTrue(s.body().contains("search_not_configured"));
  }finally{server.stop(0);}
 }
}
