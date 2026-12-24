package org.medicuria.imaging;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.time.*;
import java.util.*;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.imaging.ImagingPgSupport.*;

/** M12 adapter over loopback HTTP -> bearer admission -> restricted PostgreSQL role, with the module OPEN (both flags). Synthetic identities and data only. */
final class ImagingHttpPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private final ImagingPgSupport s=new ImagingPgSupport();
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private static String tok(String n){return "MEDICURIA_M12_TEST_TOKEN_"+n+"_0123456789";}
 private record Who(UUID actor,UUID facility,Set<String> caps){}

 private void start()throws Exception{
  s.fixtures();
  Map<String,Who> who=new HashMap<>();
  who.put(tok("MAKER"),new Who(s.maker,s.fac,CONFIG_MAKER));who.put(tok("CHECKER"),new Who(s.checker,s.fac,CONFIG_CHECKER));
  who.put(tok("REQ"),new Who(s.requester,s.fac,REQUESTER));who.put(tok("RAD"),new Who(s.radiographer,s.fac,RADIOGRAPHER));
  who.put(tok("DOC1"),new Who(s.radiologist,s.fac,RADIOLOGIST));who.put(tok("DOC2"),new Who(s.radiologist2,s.fac,RADIOLOGIST));
  who.put(tok("ELSE"),new Who(UUID.randomUUID(),s.fac2,EVERYTHING));who.put(tok("NOCAPS"),new Who(UUID.randomUUID(),s.fac,Set.of()));
  Instant now=Instant.now();
  var session=new TrustedSessionAdmission(t->{var w=who.get(t);return w==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",w.actor(),s.tenant,w.facility(),now.minusSeconds(60),now.plusSeconds(600),true,false));},
   id->{Who w=null;for(var e:who.values())if(e.actor().equals(id.actor()))w=e;return Optional.of(new TrustedSessionAdmission.Privileges(w==null?Set.of():w.caps(),Set.of(),true,true));},"synthetic-issuer","medicuria-tests");
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",new ImagingHttpHandler(new BearerAdmission(session),s::scoped,c->new ImagingJdbc(c,OPEN,s.scheduling,new ImagingPorts.RefusingPacsViewerPort()),OPEN,Clock.systemUTC()));
  server.start();base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 private HttpResponse<String> call(String method,String path,String token,String body)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(token!=null)b.header("Authorization","Bearer "+token);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String field(String json,String key){var m=Pattern.compile("\""+key+"\":\"?([^\",}]*)").matcher(json);return m.find()?m.group(1):null;}
 private static String id(){return UUID.randomUUID().toString();}
 private String activate(String kind,String key)throws Exception{
  var d=call("POST","/api/v1/imaging/config",tok("MAKER"),"{\"commandId\":\""+id()+"\",\"kind\":\""+kind+"\",\"key\":\""+key+"\",\"content\":"+("SCREENING_PROTOCOL".equals(kind)?"{\"questions\":[\"q1\"]}}":"{\"synthetic\":\"fixture-only\",\"nested\":{\"a\":[1,2]}}}"));
  assertEquals(201,d.statusCode(),d.body());String cid=field(d.body(),"configId");
  assertEquals(403,call("POST","/api/v1/imaging/config/"+cid+"/approve",tok("MAKER"),"{}").statusCode(),"the drafter has no approval capability");
  assertEquals(201,call("POST","/api/v1/imaging/config/"+cid+"/approve",tok("CHECKER"),"{}").statusCode());
  return cid;
 }
 private String requestBody(UUID patient,String modality,String screening){
  return "{\"commandId\":\""+id()+"\",\"patientId\":\""+patient+"\",\"encounterId\":\""+id()+"\",\"procedureSystem\":\"LOCAL\",\"procedureCode\":\"SYN-1\",\"procedureDisplay\":\"Synthetic procedure\",\"modalityCode\":\""+modality
   +"\",\"priority\":\"ROUTINE\",\"indication\":\"Synthetic indication\",\"contrastRequired\":false,\"screeningOutcome\":\""+screening+"\",\"screeningAnswers\":{\"q1\":\"a1\"}}";
 }

 @Test void fullWorkflowOverRealHttpAndPostgres()throws Exception{
  ready();start();try{
   UUID p=s.patient();String reqBody0=requestBody(p,"CT","CLEARED");
   var empty=call("POST","/api/v1/imaging/requests",tok("REQ"),reqBody0);
   assertEquals(422,empty.statusCode(),"empty governed configuration refuses: "+empty.body());assertTrue(empty.body().contains("screening_protocol_not_configured"));
   assertTrue(call("GET","/api/v1/imaging/config/screening-protocols",tok("REQ"),null).body().contains("\"items\":[]"));
   activate("SCREENING_PROTOCOL","CT");activate("REPORT_TEMPLATE","CT");
   var cfg=call("GET","/api/v1/imaging/config/screening-protocols",tok("REQ"),null);assertTrue(cfg.body().contains("\"status\":\"ACTIVE\"")&&cfg.body().contains("\"content\":{\"questions\":[\"q1\"]}"),cfg.body());
   var created=call("POST","/api/v1/imaging/requests",tok("REQ"),reqBody0);assertEquals(201,created.statusCode(),created.body());String req=field(created.body(),"requestId");
   assertEquals(200,call("POST","/api/v1/imaging/requests",tok("REQ"),reqBody0).statusCode(),"replay of the same command");
   UUID appt=s.scheduling.add(p,true);
   String bookCmd=id();
   var booked=call("POST","/api/v1/imaging/requests/"+req+"/book",tok("RAD"),"{\"commandId\":\""+bookCmd+"\",\"appointmentRef\":\""+appt+"\",\"expectedVersion\":1}");assertEquals(201,booked.statusCode(),booked.body());
   assertEquals(409,call("POST","/api/v1/imaging/requests/"+req+"/acquire",tok("RAD"),"{\"commandId\":\""+id()+"\",\"studyInstanceUid\":\"1.2.3.4\",\"outcome\":\"COMPLETED\",\"modalityCode\":\"CT\",\"numberOfSeries\":1,\"numberOfInstances\":2,\"performedAt\":\""+Instant.now().minusSeconds(60)+"\",\"identityConfirmed\":true,\"expectedVersion\":1}").statusCode(),"stale version");
   var acq=call("POST","/api/v1/imaging/requests/"+req+"/acquire",tok("RAD"),"{\"commandId\":\""+id()+"\",\"studyInstanceUid\":\"1.2.3.4\",\"outcome\":\"COMPLETED\",\"modalityCode\":\"CT\",\"numberOfSeries\":1,\"numberOfInstances\":2,\"performedAt\":\""+Instant.now().minusSeconds(60)+"\",\"identityConfirmed\":true,\"expectedVersion\":2}");
   assertEquals(201,acq.statusCode(),acq.body());
   var viewer=call("POST","/api/v1/imaging/requests/"+req+"/viewer-launch",tok("RAD"),"{\"commandId\":\""+id()+"\"}");
   assertEquals(200,viewer.statusCode(),viewer.body());assertTrue(viewer.body().contains("\"available\":false")&&viewer.body().contains("pacs_adapter_not_configured")&&viewer.body().contains("\"studyInstanceUid\":\"1.2.3.4\""),viewer.body());
   var draft=call("POST","/api/v1/imaging/requests/"+req+"/reports",tok("DOC1"),"{\"commandId\":\""+id()+"\",\"findings\":\"Synthetic findings\",\"impression\":\"Synthetic impression\",\"comparison\":\"none\",\"criticalFinding\":false}");
   assertEquals(201,draft.statusCode(),draft.body());String v=field(draft.body(),"versionId");
   assertEquals(201,call("POST","/api/v1/imaging/reports/"+v+"/submit",tok("DOC1"),"{\"commandId\":\""+id()+"\",\"expectedRowVersion\":1}").statusCode());
  // V1219: a second person is asked for only where the hospital switched the rule on.
   try(java.sql.Connection on=ImagingPgSupport.admin()){s.exec(on,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'imaging.report_second_reader',1,gen_random_uuid(),true,'HOSPITAL_POLICY',gen_random_uuid(),now())",s.tenant,s.fac);}
   var self=call("POST","/api/v1/imaging/reports/"+v+"/verify",tok("DOC1"),"{\"commandId\":\""+id()+"\",\"expectedRowVersion\":2}");
   assertEquals(403,self.statusCode(),"the author cannot verify: "+self.body());assertTrue(self.body().contains("separation_of_duties"));
   assertEquals(1,call("GET","/api/v1/imaging/worklists/verification",tok("DOC2"),null).body().split("\"versionId\"",-1).length-1);
   assertEquals(201,call("POST","/api/v1/imaging/reports/"+v+"/verify",tok("DOC2"),"{\"commandId\":\""+id()+"\",\"expectedRowVersion\":2}").statusCode());
   var detail=call("GET","/api/v1/imaging/requests/"+req,tok("REQ"),null);assertEquals(200,detail.statusCode());
   assertTrue(detail.body().contains("\"lifecycleState\":\"VERIFIED\"")&&detail.body().contains("REPORT_VERIFIED")&&detail.body().contains("\"authorizationRef\":\""+REF+"\""),detail.body());
   assertEquals(1L,s.count("SELECT count(*) FROM imaging_report_versions WHERE request_id=?::uuid AND status='VERIFIED'",req));
  }finally{server.stop(0);}
 }

 @Test void theBoundaryFailsClosedAndScopeIsNeverReadFromTheCaller()throws Exception{
  ready();start();try{
   UUID p=s.patient();activate("SCREENING_PROTOCOL","CT");String path="/api/v1/imaging/requests";String good=requestBody(p,"CT","CLEARED");
   assertEquals(401,call("GET","/api/v1/imaging/worklists/requests",null,null).statusCode());
   assertEquals(401,call("GET","/api/v1/imaging/worklists/requests",tok("NOBODY"),null).statusCode());
   var forged=HttpRequest.newBuilder(base.resolve("/api/v1/imaging/worklists/requests")).header("Authorization","Bearer "+tok("REQ")).header("X-Tenant-Id",UUID.randomUUID().toString()).GET().build();
   assertEquals(400,client.send(forged,HttpResponse.BodyHandlers.ofString()).statusCode());
   var withOrigin=HttpRequest.newBuilder(base.resolve("/api/v1/imaging/worklists/requests")).header("Authorization","Bearer "+tok("REQ")).header("Origin","https://evil.example").GET().build();
   assertEquals(400,client.send(withOrigin,HttpResponse.BodyHandlers.ofString()).statusCode());
   assertEquals(404,call("GET","/api/v1/imaging/worklists/requests?facilityId="+s.fac2,tok("REQ"),null).statusCode(),"query strings are refused");
   assertEquals(403,call("POST",path,tok("NOCAPS"),good).statusCode(),"no capability");
   assertEquals(403,call("POST",path,tok("DOC1"),good).statusCode(),"wrong role");
   for(String extra:List.of("\"tenantId\":\""+s.tenant+"\"","\"facilityId\":\""+s.fac+"\"","\"requesterId\":\""+s.requester+"\"","\"lifecycleState\":\"VERIFIED\"","\"accessionNumber\":\"000000000009\"","\"authorizationRef\":\"X\"","\"screeningState\":\"CLEARED\""))
    assertEquals(400,call("POST",path,tok("REQ"),good.replace("}",","+extra+"}")).statusCode(),extra);
   assertEquals(400,call("POST",path,tok("REQ"),good.replace("\"screeningAnswers\":{\"q1\":\"a1\"}","\"screeningAnswers\":\"x\"")).statusCode());
   assertEquals(400,call("POST",path,tok("REQ"),good.replace("\"contrastRequired\":false","\"contrastRequired\":\"no\"")).statusCode());
   assertEquals(400,call("POST",path,tok("REQ"),"{\"commandId\":\"x\"}").statusCode());
   assertEquals(422,call("POST",path,tok("REQ"),good.replace("\"priority\":\"ROUTINE\"","\"priority\":\"WHENEVER\"")).statusCode());
   assertEquals(404,call("POST",path,tok("REQ"),requestBody(UUID.randomUUID(),"CT","CLEARED")).statusCode(),"unknown patient");
   assertEquals(405,call("DELETE",path+"/"+id(),tok("REQ"),null).statusCode());
   assertEquals(405,call("PUT",path,tok("REQ"),good).statusCode());
   assertEquals(404,call("GET",path+"/not-a-uuid",tok("REQ"),null).statusCode());
   // An oversized body is refused before it is read. Depending on timing the client sees the 400 or the server closing the connection mid-upload; both are a refusal.
   // A dedicated client is used so a connection the server closed mid-upload cannot be reused by the following requests.
   var oversized=HttpRequest.newBuilder(base.resolve(path)).header("Authorization","Bearer "+tok("REQ")).header("Content-Type","application/json")
    .POST(HttpRequest.BodyPublishers.ofString(good.replace("Synthetic indication","x".repeat(70000)))).build();
   try{assertEquals(400,HttpClient.newHttpClient().send(oversized,HttpResponse.BodyHandlers.ofString()).statusCode());}
   catch(java.io.IOException refusedWhileSending){/* connection closed by the server: refused */}
   var mismatch=HttpRequest.newBuilder(base.resolve(path)).header("Authorization","Bearer "+tok("REQ")).header("Content-Type","application/json").header("Idempotency-Key",id()).POST(HttpRequest.BodyPublishers.ofString(good)).build();
   assertEquals(400,client.send(mismatch,HttpResponse.BodyHandlers.ofString()).statusCode(),"Idempotency-Key must equal commandId");
   var matching=HttpRequest.newBuilder(base.resolve(path)).header("Authorization","Bearer "+tok("REQ")).header("Content-Type","application/json").header("Idempotency-Key",field(good,"commandId")).POST(HttpRequest.BodyPublishers.ofString(good)).build();
   assertEquals(201,client.send(matching,HttpResponse.BodyHandlers.ofString()).statusCode());
   assertEquals(1L,s.count("SELECT count(*) FROM imaging_requests WHERE tenant_id=?",s.tenant),"only the one legitimate request exists");
   var made=call("POST",path,tok("REQ"),requestBody(p,"CT","CLEARED"));String req=field(made.body(),"requestId");
   assertEquals(404,call("GET",path+"/"+req,tok("ELSE"),null).statusCode(),"another facility cannot read it (IDOR)");
   assertEquals(404,call("POST",path+"/"+req+"/cancel",tok("ELSE"),"{\"commandId\":\""+id()+"\",\"reasonCode\":\"SYN_IDOR\",\"expectedVersion\":1}").statusCode());
   assertTrue(call("GET","/api/v1/imaging/worklists/requests",tok("ELSE"),null).body().contains("\"items\":[]"));
   assertEquals(0L,s.count("SELECT count(*) FROM imaging_requests WHERE request_id=?::uuid AND cancelled_at IS NOT NULL",req));
  }finally{server.stop(0);}
 }
}
