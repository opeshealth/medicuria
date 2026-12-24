package org.medicuria.allergy;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.http.BearerAdmission;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.safety.SafetyPgFixture.*;

/** M07 adapter over loopback HTTP -> bearer admission -> restricted PostgreSQL role. Synthetic identities and urn:synthetic:* terminology only. */
final class AllergyHttpPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private final SafetyPgFixture fx=new SafetyPgFixture();
 private final UUID doctor=UUID.randomUUID(),checker=UUID.randomUUID(),viewer=UUID.randomUUID(),elsewhere=UUID.randomUUID(),cfgAdmin=UUID.randomUUID(),cfgAdmin2=UUID.randomUUID();
 private static final Set<String> CONFIG_CAPS=Set.of("safety:config:propose","safety:config:approve");
 private final Map<String,String> env=new HashMap<>();
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private static String tok(String n){return "MEDICURIA_M07_TEST_TOKEN_"+n+"_0123456789";}
 private void start(boolean enabled)throws Exception{
  fx.base();fx.activateM07Config(true);
  if(enabled){env.put("MEDICURIA_M07_ENABLED","true");env.put("MEDICURIA_M07_AUTHORIZATION_REF",AUTH);}
  Map<String,UUID> actors=Map.of(tok("DOC"),doctor,tok("CHK"),checker,tok("VIEW"),viewer,tok("ELSE"),elsewhere,tok("CFG"),cfgAdmin,tok("CFG2"),cfgAdmin2);Instant now=Instant.now();
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,fx.tenant,a.equals(elsewhere)?fx.fac2:fx.fac,now.minusSeconds(60),now.plusSeconds(600),true,false));},
   id->Optional.of(new TrustedSessionAdmission.Privileges(id.actor().equals(cfgAdmin)||id.actor().equals(cfgAdmin2)?CONFIG_CAPS:id.actor().equals(viewer)?Set.of("allergy:read"):id.actor().equals(checker)?Set.of("allergy:read","allergy:reconcile:check"):M07_CAPS,Set.of(),true,true)),"synthetic-issuer","medicuria-tests");
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",new AllergyHttpHandler(new BearerAdmission(session),a->fx.scoped(a),Clock.systemUTC(),new ModuleGate("M07",env::get)));server.start();
  base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 private HttpResponse<String> call(String method,String path,String token,String body,String... extraHeaders)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(token!=null)b.header("Authorization","Bearer "+token);
  for(int i=0;i+1<extraHeaders.length;i+=2)b.header(extraHeaders[i],extraHeaders[i+1]);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String field(String json,String key){var m=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}\\]]*)").matcher(json);return m.find()?m.group(1):null;}
 private static final String CONFIG="/api/v1/clinical/safety-config/"+SafetyGovernedConfig.M07_TERMINOLOGY;
 private static String proposeConfig(String cmd){return "{\"commandId\":\""+cmd+"\",\"evidenceRef\":\"SYNTHETIC-EVIDENCE-0002\",\"payload\":{\"substanceSystems\":[\""+SUBSTANCES+"\"],\"manifestationSystems\":[\""+MANIFESTATIONS+"\"],\"allowUncodedSubstance\":true}}";}
 private static String approveConfig(){return "{\"commandId\":\""+UUID.randomUUID()+"\"}";}
 @Test void configRoutesAreDarkUntilTheGateOpens()throws Exception{
  ready();start(false);try{
   var r=call("POST",CONFIG,null,proposeConfig(UUID.randomUUID().toString()));
   assertEquals(503,r.statusCode());assertTrue(r.body().contains("module_not_authorized"));
   assertEquals(503,call("POST",CONFIG+"/1/approve",null,approveConfig()).statusCode());
  }finally{server.stop(0);}
 }
 @Test void governedConfigIsProposedAndApprovedByTwoDifferentActorsOverHttp()throws Exception{
  ready();start(true);try{
   String cmd=UUID.randomUUID().toString();
   assertEquals(401,call("POST",CONFIG,null,proposeConfig(cmd)).statusCode());
   assertEquals(403,call("POST",CONFIG,tok("DOC"),proposeConfig(cmd)).statusCode(),"no propose capability");
   assertEquals(422,call("POST","/api/v1/clinical/safety-config/NOT_A_KIND",tok("CFG"),proposeConfig(UUID.randomUUID().toString())).statusCode());
   var made=call("POST",CONFIG,tok("CFG"),proposeConfig(cmd));assertEquals(201,made.statusCode(),made.body());
   String v=field(made.body(),"version");
   assertEquals(409,call("POST",CONFIG,tok("CFG"),proposeConfig(cmd)).statusCode(),"a commandId is usable once");
   assertEquals(1L,count("SELECT count(*) FROM safety_governed_config WHERE tenant_id=? AND config_kind=? AND status='DRAFT'",fx.tenant,SafetyGovernedConfig.M07_TERMINOLOGY),"the retry made no second draft");
   assertEquals(403,call("GET",CONFIG+"/"+v,tok("DOC"),null).statusCode(),"no approve capability");
   var seen=call("GET",CONFIG+"/"+v,tok("CFG2"),null);assertEquals(200,seen.statusCode(),seen.body());
   assertTrue(seen.body().contains("DRAFT")&&seen.body().contains(cfgAdmin.toString()),"the checker sees the draft and its maker");
   assertEquals(1L,count("SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND actor_id=? AND operation='safety.config.read' AND outcome='OK'",fx.tenant,cfgAdmin2));
   String path=CONFIG+"/"+v+"/approve";
   var self=call("POST",path,tok("CFG"),approveConfig());assertEquals(403,self.statusCode());assertTrue(self.body().contains("maker_checker_violation"),self.body());
   assertEquals(403,call("POST",path,tok("DOC"),approveConfig()).statusCode());
   var ok=call("POST",path,tok("CFG2"),approveConfig());assertEquals(200,ok.statusCode(),ok.body());
   assertEquals(409,call("POST",path,tok("CFG2"),approveConfig()).statusCode(),"config_not_draft");
   assertEquals(404,call("GET",CONFIG+"/"+v,tok("CFG2"),null).statusCode(),"only a DRAFT is served by this route");
   assertEquals(1L,count("SELECT count(*) FROM safety_governed_config WHERE tenant_id=? AND config_kind=? AND status='ACTIVE' AND approved_by=? AND proposed_by=? AND authorization_ref=?",fx.tenant,SafetyGovernedConfig.M07_TERMINOLOGY,cfgAdmin2,cfgAdmin,AUTH));
   assertEquals(1L,count("SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND actor_id=? AND operation='safety.config.propose' AND outcome='OK'",fx.tenant,cfgAdmin));
   assertEquals(1L,count("SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND actor_id=? AND operation='safety.config.approve' AND outcome='OK'",fx.tenant,cfgAdmin2));
   assertEquals(1L,count("SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND actor_id=? AND operation='safety.config.approve' AND outcome='REFUSED' AND detail_code='maker_checker_violation'",fx.tenant,cfgAdmin));
  }finally{server.stop(0);}
 }
 private static String entry(String code,String extra){
  return "\"type\":\"allergy\",\"verificationStatus\":\"confirmed\",\"substance\":{\"system\":\""+SUBSTANCES+"\",\"code\":\""+code+"\",\"display\":\"Synthetic "+code+"\"},\"reactions\":[{\"system\":\""+MANIFESTATIONS+"\",\"code\":\"R1\",\"severity\":\"mild\"}],\"sourceType\":\"PATIENT\""+extra;
 }
 private static String record(String code){return "{\"commandId\":\""+UUID.randomUUID()+"\","+entry(code,"")+"}";}
 private static String correction(String code,String verification,String clinical,String reason){
  return "{\"commandId\":\""+UUID.randomUUID()+"\",\"type\":\"allergy\",\"verificationStatus\":\""+verification+"\",\"clinicalStatus\":"+(clinical==null?"null":"\""+clinical+"\"")+",\"substance\":{\"system\":\""+SUBSTANCES+"\",\"code\":\""+code+"\",\"display\":\"Synthetic "+code+"\"},\"reactions\":[{\"system\":\""+MANIFESTATIONS+"\",\"code\":\"R1\",\"severity\":\"mild\"}],\"sourceType\":\"PATIENT\",\"reasonCode\":\""+reason+"\"}";
 }

 @Test void everyRouteRefusesWithModuleNotAuthorizedUntilBothFlagsAreConfigured()throws Exception{
  ready();start(false);try{
   UUID p=fx.patient();String path="/api/v1/clinical/patients/"+p+"/allergies";
   List<String[]> probes=List.of(new String[]{"GET",path},new String[]{"POST",path},new String[]{"GET","/api/v1/clinical/allergies/"+UUID.randomUUID()},new String[]{"PATCH","/api/v1/clinical/allergies/"+UUID.randomUUID()},
    new String[]{"POST","/api/v1/clinical/patients/"+p+"/allergy-assessments"},new String[]{"GET","/api/v1/clinical/patients/"+p+"/allergy-reconciliations"},new String[]{"POST","/api/v1/clinical/patients/"+p+"/allergy-reconciliations"},
    new String[]{"POST","/api/v1/clinical/allergy-reconciliations/"+UUID.randomUUID()+"/decision"},new String[]{"GET","/api/v1/clinical/patients/"+p+"/allergy-feed"},new String[]{"DELETE",path},new String[]{"GET","/api/v1/clinical/nothing"});
   for(var pr:probes)for(String token:new String[]{null,tok("DOC")}){
    var r=call(pr[0],pr[1],token,pr[0].equals("GET")||pr[0].equals("DELETE")?null:"{}");
    assertEquals(503,r.statusCode(),pr[0]+" "+pr[1]);assertTrue(r.body().contains("module_not_authorized"),r.body());
   }
   env.put("MEDICURIA_M07_ENABLED","true");   // flag alone is not enough
   assertEquals(503,call("GET",path,tok("DOC"),null).statusCode());
   env.remove("MEDICURIA_M07_ENABLED");env.put("MEDICURIA_M07_AUTHORIZATION_REF",AUTH);   // reference alone is not enough
   assertEquals(503,call("GET",path,tok("DOC"),null).statusCode());
   assertEquals(0L,count("SELECT count(*) FROM allergy_intolerance_versions WHERE patient_id=?",p));
   env.put("MEDICURIA_M07_ENABLED","true");
   var ok=call("GET",path,tok("DOC"),null);assertEquals(200,ok.statusCode(),ok.body());assertTrue(ok.body().contains("\"assessmentState\":\"NOT_ASSESSED\""),ok.body());
   env.put("MEDICURIA_M07_ENABLED","false");assertEquals(503,call("GET",path,tok("DOC"),null).statusCode(),"revocation is immediate");
  }finally{server.stop(0);}
 }

 @Test void recordCorrectAssessReconcileAndFeedOverRealHttpAndPostgres()throws Exception{
  ready();start(true);try{
   UUID p=fx.patient();String base1="/api/v1/clinical/patients/"+p;
   var r=call("POST",base1+"/allergies",tok("DOC"),record("S1"));assertEquals(201,r.statusCode(),r.body());String id=field(r.body(),"allergyId");assertEquals("HAS_ALLERGIES",field(r.body(),"assessmentState"));
   String again=record("S1");var first=call("POST",base1+"/allergies",tok("DOC"),again);assertEquals(409,first.statusCode(),"duplicate live entry");
   String body=record("S2");assertEquals(201,call("POST",base1+"/allergies",tok("DOC"),body).statusCode());assertEquals(200,call("POST",base1+"/allergies",tok("DOC"),body).statusCode(),"replay");
   var sum=call("GET",base1+"/allergies",tok("VIEW"),null);assertEquals(200,sum.statusCode());assertTrue(sum.body().contains("\"code\":\"S1\"")&&sum.body().contains("\"code\":\"S2\"")&&sum.body().contains("HAS_ALLERGIES"),sum.body());
   // correction: If-Match is the version the caller saw
   String fix=correction("S1","confirmed","inactive","SYNTHETIC_REASON");
   assertEquals(412,call("PATCH","/api/v1/clinical/allergies/"+id,tok("DOC"),fix,"If-Match","\"7\"").statusCode(),"stale version");
   assertEquals(400,call("PATCH","/api/v1/clinical/allergies/"+id,tok("DOC"),fix).statusCode(),"If-Match is required");
   assertEquals(400,call("PATCH","/api/v1/clinical/allergies/"+id,tok("DOC"),fix,"If-Match","W/\"1\"").statusCode());
   var c=call("PATCH","/api/v1/clinical/allergies/"+id,tok("DOC"),fix,"If-Match","\"1\"");assertEquals(200,c.statusCode(),c.body());assertEquals("2",field(c.body(),"version"));
   var hist=call("GET","/api/v1/clinical/allergies/"+id,tok("VIEW"),null);assertEquals(200,hist.statusCode());assertTrue(hist.body().contains("\"version\":1")&&hist.body().contains("\"version\":2")&&hist.body().contains("inactive"),hist.body());
   assertEquals(412,call("PATCH","/api/v1/clinical/allergies/"+id,tok("DOC"),correction("S1","entered-in-error",null,"SYNTHETIC_WRONG"),"If-Match","\"1\"").statusCode(),"version 1 is no longer current");
   assertEquals(200,call("PATCH","/api/v1/clinical/allergies/"+id,tok("DOC"),correction("S1","entered-in-error",null,"SYNTHETIC_WRONG"),"If-Match","\"2\"").statusCode());
   assertEquals(409,call("PATCH","/api/v1/clinical/allergies/"+id,tok("DOC"),correction("S1","confirmed","active","SYNTHETIC_AGAIN"),"If-Match","\"3\"").statusCode(),"entered-in-error is terminal");
   // explicit assessments
   UUID q=fx.patient();String bq="/api/v1/clinical/patients/"+q;
   assertEquals(422,call("POST",bq+"/allergy-assessments",tok("DOC"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"kind\":\"UNKNOWN\",\"sourceType\":\"CLINICIAN\"}").statusCode(),"UNKNOWN needs a reason");
   var nka=call("POST",bq+"/allergy-assessments",tok("DOC"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"kind\":\"NO_KNOWN_ALLERGIES\",\"sourceType\":\"PATIENT\",\"sourceRef\":\"INTERVIEW-0001\"}");assertEquals(201,nka.statusCode(),nka.body());
   var feed=call("GET",bq+"/allergy-feed",tok("DOC"),null);assertEquals(200,feed.statusCode());assertTrue(feed.body().contains("\"feedStatus\":\"READY\"")&&feed.body().contains("\"allergenCodes\":[]"),feed.body());
   // reconciliation: maker (doctor), checker (a different identity)
   String prep="{\"commandId\":\""+UUID.randomUUID()+"\",\"contextType\":\"ADMISSION\",\"declaredState\":\"HAS_ALLERGIES\",\"sourceType\":\"EXTERNAL_RECORD\",\"sourceRef\":\"TRANSFER-0001\",\"lines\":[{\"disposition\":\"ADD_INCOMING\",\"incoming\":{"+entry("S2","")+"}}]}";
   var pr=call("POST",bq+"/allergy-reconciliations",tok("DOC"),prep);assertEquals(201,pr.statusCode(),pr.body());String rid=field(pr.body(),"reconciliationId");
   var dec="{\"commandId\":\""+UUID.randomUUID()+"\",\"decision\":\"CONFIRM\"}";
   // V1219: a second person confirms the list only where the hospital switched the rule on.
   var admin=fx.who(Set.of(org.medicuria.workflowrules.WorkflowRules.CHANGE));
   fx.inTx(admin,c1->org.medicuria.workflowrules.WorkflowRules.change(c1,admin,UUID.randomUUID(),"allergy.reconciliation_second_person",0L,true,"HOSPITAL_POLICY",Instant.now()));
   assertEquals(403,call("POST","/api/v1/clinical/allergy-reconciliations/"+rid+"/decision",tok("DOC"),dec).statusCode(),"the maker lacks the checker capability");
   assertEquals(403,call("POST","/api/v1/clinical/allergy-reconciliations/"+rid+"/decision",tok("VIEW"),dec).statusCode());
   var ok=call("POST","/api/v1/clinical/allergy-reconciliations/"+rid+"/decision",tok("CHK"),dec);assertEquals(200,ok.statusCode(),ok.body());assertEquals("CONFIRMED",field(ok.body(),"status"));
   assertEquals(409,call("POST","/api/v1/clinical/allergy-reconciliations/"+rid+"/decision",tok("CHK"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"decision\":\"CONFIRM\"}").statusCode(),"already decided");
   var list=call("GET",bq+"/allergy-reconciliations",tok("VIEW"),null);assertEquals(200,list.statusCode());assertTrue(list.body().contains("CONFIRMED")&&list.body().contains("\"decidedBy\":\""+checker+"\""),list.body());
   var f2=call("GET",bq+"/allergy-feed",tok("DOC"),null);assertTrue(f2.body().contains("SYNTH_TWO"),f2.body());
  }finally{server.stop(0);}
 }

 @Test void theBoundaryFailsClosed()throws Exception{
  ready();start(true);try{
   UUID p=fx.patient();String path="/api/v1/clinical/patients/"+p+"/allergies";
   assertEquals(401,call("GET",path,null,null).statusCode());assertEquals(401,call("GET",path,tok("NOBODY"),null).statusCode());
   for(String h:List.of("X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User","Origin","Cookie","X-HTTP-Method-Override"))
    assertEquals(400,call("GET",path,tok("DOC"),null,h,UUID.randomUUID().toString()).statusCode(),h);
   assertEquals(400,call("GET",path,tok("DOC"),null,"If-Match","\"1\"").statusCode(),"If-Match only on PATCH");
   assertEquals(403,call("POST",path,tok("VIEW"),record("S1")).statusCode(),"read-only actor cannot record");
   for(String extra:List.of(",\"tenantId\":\""+fx.tenant+"\"",",\"patientId\":\""+p+"\"",",\"facilityId\":\""+fx.fac+"\"",",\"actorId\":\""+doctor+"\"",",\"source\":\"AUTO_SUGGESTED\"",",\"recordedBy\":\""+checker+"\"",",\"listVersion\":99",",\"safetyRevision\":99",",\"authorizationRef\":\"FORGED-REFERENCE-0001\""))
    assertEquals(400,call("POST",path,tok("DOC"),record("S1").replace("}",extra+"}")).statusCode(),extra);
   assertEquals(400,call("POST",path,tok("DOC"),"{\"commandId\":\"not-a-uuid\","+entry("S1","")+"}").statusCode());
   assertEquals(400,call("POST",path,tok("DOC"),"{"+entry("S1","")+"}").statusCode(),"commandId is required");
   assertEquals(400,call("POST",path,tok("DOC"),record("S1").replace("\"substance\":{","\"substance\":{\"extra\":\"x\",")).statusCode());
   assertEquals(400,call("POST",path,tok("DOC"),record("S1").replace("\"mild\"","\"mild\",\"note\":\"x\"")).statusCode());
   assertEquals(400,call("POST",path,tok("DOC"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"commandId\":\""+UUID.randomUUID()+"\","+entry("S1","")+"}").statusCode(),"duplicate keys");
   assertEquals(400,call("POST",path,tok("DOC"),"[]").statusCode());assertEquals(400,call("POST",path,tok("DOC"),"{\"a\":").statusCode());
   assertEquals(400,call("POST",path,tok("DOC"),"{\"x\":\""+"a".repeat(9000)+"\"}").statusCode(),"oversize");
   assertEquals(422,call("POST",path,tok("DOC"),record("S1").replace("\"allergy\"","\"food\"")).statusCode());
   assertEquals(422,call("POST",path,tok("DOC"),record("S1").replace(SUBSTANCES,"urn:other")).statusCode());
   assertEquals(404,call("POST","/api/v1/clinical/patients/"+UUID.randomUUID()+"/allergies",tok("DOC"),record("S1")).statusCode(),"unknown patient");
   assertEquals(405,call("DELETE",path,tok("DOC"),null).statusCode());assertEquals(405,call("PUT",path,tok("DOC"),"{}").statusCode());
   assertEquals(404,call("GET","/api/v1/clinical/patients/not-a-uuid/allergies",tok("DOC"),null).statusCode());assertEquals(404,call("GET",path+"?patient=x",tok("DOC"),null).statusCode());
   var wrongType=HttpRequest.newBuilder(base.resolve(path)).header("Authorization","Bearer "+tok("DOC")).header("Content-Type","text/plain").POST(HttpRequest.BodyPublishers.ofString(record("S1"))).build();
   assertEquals(415,client.send(wrongType,HttpResponse.BodyHandlers.ofString()).statusCode());
   // IDOR: another facility sees and changes nothing
   var made=call("POST",path,tok("DOC"),record("S1"));assertEquals(201,made.statusCode());String id=field(made.body(),"allergyId");
   assertEquals(404,call("GET",path,tok("ELSE"),null).statusCode());assertEquals(404,call("GET","/api/v1/clinical/allergies/"+id,tok("ELSE"),null).statusCode());
   assertEquals(404,call("PATCH","/api/v1/clinical/allergies/"+id,tok("ELSE"),correction("S1","confirmed","inactive","SYNTHETIC_REASON"),"If-Match","\"1\"").statusCode());
   assertEquals(404,call("POST","/api/v1/clinical/patients/"+p+"/allergy-assessments",tok("ELSE"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"kind\":\"UNKNOWN\",\"reasonCode\":\"SOME_REASON\",\"sourceType\":\"PATIENT\"}").statusCode());
   assertEquals(404,call("GET","/api/v1/clinical/patients/"+p+"/allergy-feed",tok("ELSE"),null).statusCode());
   assertEquals(1L,count("SELECT count(*) FROM allergy_intolerance_versions WHERE tenant_id=?",fx.tenant),"only the one legitimate record exists");
   var problem=call("GET",path,tok("DOC"),null,"X-Tenant-Id","1");assertFalse(problem.body().contains(p.toString()),"no patient data in problem bodies");
   assertTrue(problem.headers().firstValue("Cache-Control").orElse("").contains("no-store"));
  }finally{server.stop(0);}
 }
}
