package org.medicuria.medication;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.http.BearerAdmission;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.medication.MedicationPgSupport.*;
import static org.medicuria.safety.SafetyPgFixture.*;

/** M08 adapter over loopback HTTP, bearer admission and the restricted PostgreSQL role. Synthetic identities and content only. */
final class MedicationHttpPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private final MedicationPgSupport s=new MedicationPgSupport();
 private final UUID doctor=UUID.randomUUID(),viewer=UUID.randomUUID();
 private final Map<String,String> env=new HashMap<>();
 private final Set<UUID> cared=java.util.concurrent.ConcurrentHashMap.newKeySet();
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private static String tok(String n){return "MEDICURIA_M08_TEST_TOKEN_"+n+"_0123456789";}
 private void start(boolean withPorts)throws Exception{
  s.configured();
  Map<String,UUID> actors=Map.of(tok("DOC"),doctor,tok("VIEW"),viewer);Instant now=Instant.now();
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,s.fx.tenant,s.fx.fac,now.minusSeconds(60),now.plusSeconds(600),true,false));},
   id->Optional.of(new TrustedSessionAdmission.Privileges(id.actor().equals(viewer)?Set.of("medication:read"):union(CAPS,RELEASE_CAPS),cared,true,true)),"synthetic-issuer","medicuria-tests");
  var gate=new ModuleGate("M08",env::get);
  MedicationHttpHandler.Services services=withPorts?new MedicationHttpHandler.Services(){
   @Override public MedicationJdbc orders(BedOccupancyJdbc.Connections c){return new MedicationJdbc(c,gate,drugs(s),s.evaluator);}
   @Override public MedicationRelease release(BedOccupancyJdbc.Connections c){return new MedicationRelease(c,gate);}
   @Override public MedicationDoses doses(BedOccupancyJdbc.Connections c){return new MedicationDoses(c,gate);}
  }:MedicationHttpHandler.refusing(gate);
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",new MedicationHttpHandler(new BearerAdmission(session),a->s.fx.scoped(a),services,gate,Clock.systemUTC()));server.start();
  base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 private void enable(){env.put("MEDICURIA_M08_ENABLED","true");env.put("MEDICURIA_M08_AUTHORIZATION_REF",AUTH);}
 private HttpResponse<String> call(String method,String path,String token,String body,String... extra)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(token!=null)b.header("Authorization","Bearer "+token);
  for(int i=0;i+1<extra.length;i+=2)b.header(extra[i],extra[i+1]);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String field(String json,String key){var m=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}\\]]*)").matcher(json);return m.find()?m.group(1):null;}
 private static String q(String v){return "{\"value\":\""+v+"\",\"unitSystem\":\""+UNITS+"\",\"unitCode\":\"U1\"}";}
 private static String draft(UUID p){
  return "{\"commandId\":\""+UUID.randomUUID()+"\",\"patientId\":\""+p+"\",\"encounterId\":\""+UUID.randomUUID()+"\",\"formularyEntryId\":\""+UUID.randomUUID()+"\",\"formularyVersion\":1,\"priority\":\"routine\",\"dose\":"+q("1.5")
   +",\"route\":{\"system\":\""+ROUTES+"\",\"code\":\"R1\"},\"frequency\":{\"system\":\""+FREQ+"\",\"code\":\"F1\"},\"asNeeded\":false,\"dispenseQuantity\":"+q("10")+",\"indicationText\":\"Synthetic indication\"}";
 }
 private static final String O="/api/v1/medication/orders";

 @Test void everyRouteRefusesUntilBothFlagsAreSet()throws Exception{
  ready();start(true);try{
   UUID x=UUID.randomUUID();
   List<String[]> probes=List.of(new String[]{"GET","/api/v1/medication/worklists/orders"},new String[]{"GET","/api/v1/medication/worklists/reassessment"},new String[]{"GET",O+"/"+x},new String[]{"POST",O},new String[]{"POST",O+"/"+x+"/authorize"},new String[]{"POST",O+"/"+x+"/transition"},
    new String[]{"POST",O+"/"+x+"/release-tickets"},new String[]{"POST","/api/v1/medication/release-tickets/"+x+"/consume"},new String[]{"GET","/api/v1/medication/release-decisions/by-dispense/"+x},new String[]{"POST","/api/v1/medication/patients/"+x+"/reconciliations"},new String[]{"GET","/api/v1/medication/config"},new String[]{"DELETE",O},new String[]{"GET","/api/v1/medication/nothing"});
   for(var p:probes)for(String t:new String[]{null,tok("DOC")}){
    var r=call(p[0],p[1],t,p[0].equals("POST")?"{}":null);assertEquals(503,r.statusCode(),p[0]+" "+p[1]);assertTrue(r.body().contains("module_not_authorized"),r.body());
   }
   env.put("MEDICURIA_M08_ENABLED","true");assertEquals(503,call("GET","/api/v1/medication/config",tok("DOC"),null).statusCode(),"flag alone");
   env.clear();env.put("MEDICURIA_M08_AUTHORIZATION_REF",AUTH);assertEquals(503,call("GET","/api/v1/medication/config",tok("DOC"),null).statusCode(),"reference alone");
   enable();assertEquals(200,call("GET","/api/v1/medication/config",tok("DOC"),null).statusCode());
   env.put("MEDICURIA_M08_ENABLED","false");assertEquals(503,call("GET","/api/v1/medication/config",tok("DOC"),null).statusCode(),"revocation is immediate");
  }finally{server.stop(0);}
 }
 @Test void shippedFactoryRefusesAtTheFormulary()throws Exception{
  ready();start(false);try{
   enable();UUID p=s.fx.patient();var r=call("POST",O,tok("DOC"),draft(p));assertEquals(503,r.statusCode(),r.body());assertTrue(r.body().contains("formulary_unavailable"),r.body());
  }finally{server.stop(0);}
 }
 @Test void authenticationClosedBodiesAndForgedScope()throws Exception{
  ready();start(true);try{
   enable();UUID p=s.fx.patient();
   assertEquals(401,call("GET","/api/v1/medication/worklists/orders",null,null).statusCode());
   assertEquals(401,call("GET","/api/v1/medication/worklists/orders","forged-token-of-sufficient-length-000",null).statusCode());
   assertEquals(400,call("GET","/api/v1/medication/worklists/orders",tok("DOC"),null,"X-Tenant-Id",UUID.randomUUID().toString()).statusCode());
   String good=draft(p);
   assertEquals(400,call("POST",O,tok("DOC"),good.substring(0,good.length()-1)+",\"tenantId\":\""+UUID.randomUUID()+"\"}").statusCode(),"closed body");
   assertEquals(415,client.send(HttpRequest.newBuilder(base.resolve(O)).header("Authorization","Bearer "+tok("DOC")).header("Content-Type","text/plain").POST(HttpRequest.BodyPublishers.ofString(good)).build(),HttpResponse.BodyHandlers.ofString()).statusCode());
   assertEquals(403,call("POST",O,tok("VIEW"),good).statusCode(),"wrong role");
   assertEquals(404,call("GET",O+"/"+UUID.randomUUID(),tok("DOC"),null).statusCode());
   assertEquals(404,call("GET","/api/v1/medication/worklists/orders?x=1",tok("DOC"),null).statusCode());
  }finally{server.stop(0);}
 }
 @Test void draftAuthorizeDetailAndStaleRevisionOverHttp()throws Exception{
  ready();start(true);try{
   enable();var a=s.prescriber();UUID p=s.fx.patient();s.assessAllergy(a,p);
   var d=call("POST",O,tok("DOC"),draft(p));assertEquals(201,d.statusCode(),d.body());String order=field(d.body(),"orderId");long rev=rev(p);
   assertEquals(404,call("GET",O+"/"+order,tok("VIEW"),null).statusCode(),"outside the care scope");cared.add(p);
   var stale=call("POST",O+"/"+order+"/authorize",tok("DOC"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"ifVersion\":1,\"basisRevision\":"+(rev+5)+"}");assertEquals(412,stale.statusCode(),stale.body());assertTrue(stale.body().contains("stale_revision"));
   var ok=call("POST",O+"/"+order+"/authorize",tok("DOC"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"ifVersion\":1,\"basisRevision\":"+rev+",\"interactionAcknowledgement\":\"SCREENING_NOT_CONFIGURED\"}");assertEquals(200,ok.statusCode(),ok.body());assertEquals("AUTHORIZED",field(ok.body(),"status"));
   var detail=call("GET",O+"/"+order,tok("VIEW"),null);assertEquals(200,detail.statusCode(),detail.body());assertTrue(detail.body().contains("\"resourceType\":\"MedicationRequest\""),detail.body());
   var list=call("GET","/api/v1/medication/worklists/orders",tok("VIEW"),null);assertTrue(list.body().contains(order),list.body());
   var review=call("POST",O+"/"+order+"/interaction-reviews",tok("DOC"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"ifVersion\":2,\"acknowledgement\":\"SCREENING_NOT_CONFIGURED\"}");assertEquals(201,review.statusCode(),review.body());
   String dispense=UUID.randomUUID().toString();
   var issue=call("POST",O+"/"+order+"/release-tickets",tok("DOC"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"dispenseId\":\""+dispense+"\",\"orderVersion\":2,\"patientId\":\""+p+"\",\"reservationDigest\":\""+DIGEST+"\",\"proposedQuantity\":"+q("1")+"}");assertEquals(201,issue.statusCode(),issue.body());assertEquals(DIGEST,field(issue.body(),"reservationDigest"),"contract 4.1 returns the digest");
   String ticket=field(issue.body(),"ticketId");
   var consume=call("POST","/api/v1/medication/release-tickets/"+ticket+"/consume",tok("DOC"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"dispenseId\":\""+dispense+"\",\"orderVersion\":2,\"reservationDigest\":\""+DIGEST+"\"}");assertEquals(200,consume.statusCode(),consume.body());assertEquals("AUTHORIZED_FOR_HANDOVER",field(consume.body(),"decision"));assertNotNull(field(consume.body(),"decisionId"),"contract 4.2 returns the decision id");
   var by=call("GET","/api/v1/medication/release-decisions/by-dispense/"+dispense,tok("DOC"),null);assertEquals(200,by.statusCode(),by.body());assertTrue(by.body().contains("\"decisionId\":\""+field(consume.body(),"decisionId")+"\",\"ticketId\":\""+ticket+"\",\"dispenseId\":\""+dispense+"\""),by.body());assertTrue(by.body().contains(ticket));
  }finally{server.stop(0);}
 }
}
