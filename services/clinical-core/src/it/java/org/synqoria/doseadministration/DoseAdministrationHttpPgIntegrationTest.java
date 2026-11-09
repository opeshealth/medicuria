package org.synqoria.doseadministration;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.synqoria.http.BearerAdmission;
import org.synqoria.safety.*;
import org.synqoria.security.TrustedAccessContext;
import org.synqoria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;
import static org.synqoria.doseadministration.DoseAdministrationPgFixture.*;
import static org.synqoria.safety.SafetyPgFixture.*;

/** M09 adapter over loopback HTTP -> bearer admission -> restricted PostgreSQL role (plan T09/T10 at the boundary). Synthetic identities and urn:synthetic:* codes only. */
final class DoseAdministrationHttpPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("SYNQORIA_CC_PG_TEST")));}
 private final DoseAdministrationPgFixture m=new DoseAdministrationPgFixture();private final SafetyPgFixture fx=m.fx;
 private final UUID nurse=UUID.randomUUID(),second=UUID.randomUUID(),viewer=UUID.randomUUID(),elsewhere=UUID.randomUUID();
 private final Map<String,String> env=new HashMap<>();
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private static String tok(String n){return "SYNQORIA_M09_TEST_TOKEN_"+n+"_0123456789";}
 private void start(boolean enabled)throws Exception{
  m.setup(false);
  m.grant(new TrustedAccessContext(fx.tenant,fx.fac,nurse,CAPS,Set.of()));m.grant(new TrustedAccessContext(fx.tenant,fx.fac,second,CAPS,Set.of()));
  if(enabled){env.put("SYNQORIA_M09_ENABLED","true");env.put("SYNQORIA_M09_AUTHORIZATION_REF",AUTH);}
  Map<String,UUID> actors=Map.of(tok("NURSE"),nurse,tok("SECOND"),second,tok("VIEW"),viewer,tok("ELSE"),elsewhere);Instant now=Instant.now();
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","synqoria-tests",a,fx.tenant,a.equals(elsewhere)?fx.fac2:fx.fac,now.minusSeconds(60),now.plusSeconds(600),true,false));},
   id->Optional.of(new TrustedSessionAdmission.Privileges(id.actor().equals(viewer)?Set.of("medication:read"):CAPS,Set.of(),true,true)),"synthetic-issuer","synqoria-tests");
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",new DoseAdministrationHttpHandler(new BearerAdmission(session),a->fx.scoped(a),Clock.systemUTC(),new ModuleGate("M09",env::get),m.ports));server.start();
  base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 private HttpResponse<String> call(String method,String path,String token,String body,String... extra)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(token!=null)b.header("Authorization","Bearer "+token);
  for(int i=0;i+1<extra.length;i+=2)b.header(extra[i],extra[i+1]);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String field(String json,String key){var x=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}\\]]*)").matcher(json);return x.find()?x.group(1):null;}
 private static final String P="/api/v1/clinical";
 private static String given(){return "\"medication\":{\"system\":\""+MEDS+"\",\"code\":\"M1\"},\"doseValue\":\"7\",\"unit\":{\"system\":\""+UNITS+"\",\"code\":\"U1\"},\"route\":{\"system\":\""+ROUTES+"\",\"code\":\"R1\"}";}
 private static String checkBody(DoseAdministrationPorts.DoseOrder o,String extra){return "{\"commandId\":\""+UUID.randomUUID()+"\",\"doseId\":\""+o.doseId()+"\",\"patientId\":\""+o.patientId()+"\",\"orderVersion\":1,\"identityMethod\":\"SYNTHETIC_SCAN\",\"scanRef\":\"SYNTHETIC-SCAN-0001\","+given()+extra+"}";}
 private static String giveBody(DoseAdministrationPorts.DoseOrder o,String check,long rev,String extra){return "{\"commandId\":\""+UUID.randomUUID()+"\",\"doseId\":\""+o.doseId()+"\",\"patientId\":\""+o.patientId()+"\",\"checkId\":\""+check+"\",\"orderVersion\":1,\"safetyRevision\":"+rev+","+given()+",\"occurredAt\":\""+Instant.now()+"\",\"entryMode\":\"REALTIME\""+extra+"}";}

 @Test void everyRouteRefusesUntilBothFlagsAreConfigured()throws Exception{
  ready();start(false);try{
   UUID p=fx.patient(),d=UUID.randomUUID();
   List<String[]> probes=List.of(new String[]{"GET",P+"/patients/"+p+"/medication-administration-record"},new String[]{"POST",P+"/medication-dose-checks"},new String[]{"POST",P+"/medication-dose-witnesses"},new String[]{"POST",P+"/medication-administrations"},new String[]{"POST",P+"/medication-dose-outcomes"},new String[]{"GET",P+"/medication-administrations/"+d},new String[]{"POST",P+"/medication-administrations/"+d+"/corrections"},new String[]{"GET",P+"/medication-administrations/"+d+"/fhir"},new String[]{"DELETE",P+"/medication-administrations/"+d},new String[]{"GET",P+"/nothing"});
   for(var pr:probes)for(String t:new String[]{null,tok("NURSE")}){var r=call(pr[0],pr[1],t,pr[0].equals("POST")?"{}":null);assertEquals(503,r.statusCode(),pr[1]);assertTrue(r.body().contains("module_not_authorized"),r.body());}
   String path=P+"/patients/"+p+"/medication-administration-record";
   env.put("SYNQORIA_M09_ENABLED","true");assertEquals(503,call("GET",path,tok("NURSE"),null).statusCode(),"flag alone");
   env.remove("SYNQORIA_M09_ENABLED");env.put("SYNQORIA_M09_AUTHORIZATION_REF",AUTH);assertEquals(503,call("GET",path,tok("NURSE"),null).statusCode(),"reference alone");
   env.put("SYNQORIA_M09_ENABLED","true");assertEquals(200,call("GET",path,tok("NURSE"),null).statusCode());
   env.put("SYNQORIA_M09_ENABLED","false");assertEquals(503,call("GET",path,tok("NURSE"),null).statusCode(),"revocation is immediate");
  }finally{server.stop(0);}
 }

 @Test void fullFlowOverRealHttpAndPostgres()throws Exception{
  ready();start(true);try{
   UUID p=fx.patient();m.assess(p);var o=m.dose(p,Set.of(FLAG));
   var c=call("POST",P+"/medication-dose-checks",tok("NURSE"),checkBody(o,""));assertEquals(201,c.statusCode(),c.body());String check=field(c.body(),"checkId");long rev=Long.parseLong(field(c.body(),"safetyRevision"));assertEquals("true",field(c.body(),"witnessRequired"));
   var noW=call("POST",P+"/medication-administrations",tok("NURSE"),giveBody(o,check,rev,""));assertEquals(409,noW.statusCode());assertEquals("witness_required",field(noW.body(),"code"));
   var w=call("POST",P+"/medication-dose-witnesses",tok("SECOND"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"doseId\":\""+o.doseId()+"\",\"patientId\":\""+p+"\",\"purpose\":\"ADMINISTRATION\",\"checkId\":\""+check+"\"}");assertEquals(201,w.statusCode(),w.body());
   String body=giveBody(o,check,rev,",\"witnessAttestationId\":\""+field(w.body(),"attestationId")+"\"");
   var g=call("POST",P+"/medication-administrations",tok("NURSE"),body);assertEquals(201,g.statusCode(),g.body());assertEquals("ADMINISTERED",field(g.body(),"outcome"));
   var replay=call("POST",P+"/medication-administrations",tok("NURSE"),body);assertEquals(200,replay.statusCode(),replay.body());assertEquals("true",field(replay.body(),"replay"));
   var mar=call("GET",P+"/patients/"+p+"/medication-administration-record",tok("VIEW"),null);assertEquals(200,mar.statusCode());assertTrue(mar.body().contains("\"status\":\"ADMINISTERED\""),mar.body());
   var fhir=call("GET",P+"/medication-administrations/"+o.doseId()+"/fhir",tok("VIEW"),null);assertEquals(200,fhir.statusCode());assertTrue(fhir.body().contains("MedicationAdministration"));
   String fix="{\"commandId\":\""+UUID.randomUUID()+"\",\"kind\":\"ENTERED_IN_ERROR\",\"reasonCode\":\"SYNTHETIC_FIX\"}";
   assertEquals(400,call("POST",P+"/medication-administrations/"+o.doseId()+"/corrections",tok("NURSE"),fix).statusCode(),"If-Match is required");
   assertEquals(1L,count("SELECT count(*) FROM medication_dose_records WHERE dose_id=?",o.doseId()));
  }finally{server.stop(0);}
 }

 @Test void theBoundaryFailsClosed()throws Exception{
  ready();start(true);try{
   UUID p=fx.patient();m.assess(p);var o=m.dose(p,Set.of());String path=P+"/patients/"+p+"/medication-administration-record";
   assertEquals(401,call("GET",path,null,null).statusCode());assertEquals(401,call("GET",path,tok("NOBODY"),null).statusCode());
   for(String h:List.of("X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User","Origin","Cookie","X-HTTP-Method-Override"))
    assertEquals(400,call("GET",path,tok("NURSE"),null,h,UUID.randomUUID().toString()).statusCode(),h);
   assertEquals(403,call("POST",P+"/medication-dose-checks",tok("VIEW"),checkBody(o,"")).statusCode(),"read-only actor");
   for(String extra:List.of(",\"tenantId\":\""+fx.tenant+"\"",",\"facilityId\":\""+fx.fac+"\"",",\"actorId\":\""+nurse+"\"",",\"witnessId\":\""+second+"\"",",\"authorizationRef\":\"FORGED-REFERENCE-0001\""))
    assertEquals(400,call("POST",P+"/medication-dose-checks",tok("NURSE"),checkBody(o,extra)).statusCode(),extra);
   assertEquals(400,call("POST",P+"/medication-dose-checks",tok("NURSE"),checkBody(o,"").replace("\"commandId\":\"","\"commandId\":\"x")).statusCode());
   assertEquals(422,call("POST",P+"/medication-dose-checks",tok("NURSE"),checkBody(o,"").replace("\"doseValue\":\"7\"","\"doseValue\":\"-7\"")).statusCode());
   assertEquals(400,call("POST",P+"/medication-dose-checks",tok("NURSE"),checkBody(o,"").replace("\"doseValue\":\"7\"","\"doseValue\":7")).statusCode(),"doses are strings, never floats");
   assertEquals(405,call("DELETE",path,tok("NURSE"),null).statusCode());assertEquals(404,call("GET",path+"?x=1",tok("NURSE"),null).statusCode());
   assertEquals(404,call("GET",path,tok("ELSE"),null).statusCode(),"another facility");
   assertEquals(404,call("POST",P+"/medication-dose-checks",tok("ELSE"),checkBody(o,"")).statusCode(),"another facility cannot act on the dose");
   assertEquals(0L,count("SELECT count(*) FROM medication_dose_checks WHERE dose_id=?",o.doseId()));
   var problem=call("GET",path,tok("NURSE"),null,"X-Tenant-Id","1");assertFalse(problem.body().contains(p.toString()));assertTrue(problem.headers().firstValue("Cache-Control").orElse("").contains("no-store"));
  }finally{server.stop(0);}
 }
}
