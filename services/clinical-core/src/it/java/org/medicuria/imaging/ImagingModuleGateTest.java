package org.medicuria.imaging;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.medicuria.http.BearerAdmission;
import org.medicuria.imaging.ImagingPorts.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;

/** M12 dark-by-default evidence that needs no database: the gate, the refusing seams, the strict JSON, and a handler that refuses everything until BOTH flags are set. Synthetic only. */
final class ImagingModuleGateTest {
 private static ImagingModuleGate gate(String flag,String ref){
  Map<String,String> env=new HashMap<>();
  if(flag!=null)env.put(ImagingModuleGate.ENABLE_ENV,flag);
  if(ref!=null)env.put(ImagingModuleGate.REFERENCE_ENV,ref);
  return ImagingModuleGate.fromEnvironment(env::get);
 }

 @Test void theModuleIsClosedByDefaultAndOpensOnlyWithBothTheFlagAndAReference(){
  assertFalse(ImagingModuleGate.disabled().open());
  assertFalse(gate(null,null).open());
  assertFalse(gate("true",null).open(),"flag alone");
  assertFalse(gate(null,"SYNTH-AUTH-REF-0001").open(),"reference alone");
  assertFalse(gate("true","").open());
  assertFalse(gate("true","short").open(),"a reference of the wrong shape");
  assertFalse(gate("true","has spaces in it 12345").open());
  for(String flag:List.of("TRUE","True","1","yes","on","false"))assertFalse(gate(flag,"SYNTH-AUTH-REF-0001").open(),flag);
  var open=gate("true","SYNTH-AUTH-REF-0001");
  assertTrue(open.open());
  assertEquals("SYNTH-AUTH-REF-0001",open.requireAuthorizationReference());
  assertEquals("module_not_authorized",assertThrows(ImagingRefusal.class,()->gate("true",null).requireAuthorizationReference()).code());
 }

 @Test void everyServiceCommandRefusesWhileDarkAndNeverOpensAConnection(){
  var a=new TrustedAccessContext(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of("imaging:request","imaging:read","imaging:config-draft","imaging:config-approve","imaging:schedule","imaging:acquire","imaging:report","imaging:verify","imaging:cancel","imaging:screening-review","imaging:pacs-launch"),Set.of());
  var opened=new AtomicInteger();
  var s=new ImagingJdbc(()->{opened.incrementAndGet();throw new java.sql.SQLException("must not be reached");},ImagingModuleGate.disabled(),new RefusingSchedulingReadContract(),new RefusingPacsViewerPort());
  UUID id=UUID.randomUUID();Instant now=Instant.now();
  List<Runnable> calls=List.of(
   ()->s.draftConfig(a,id,"SCREENING_PROTOCOL","CT",new LinkedHashMap<>(Map.of("x","y")),now),()->s.approveConfig(a,id,now),()->s.retireConfig(a,id,now),()->s.listConfig(a,"REPORT_TEMPLATE"),
   ()->s.createRequest(a,id,ImagingPgSupport.request(id,"CT","CLEARED"),now),()->s.reviewScreening(a,id,id,"APPROVED","SYN_OK",now),()->s.book(a,id,id,id,1,now),
   ()->s.acquire(a,id,id,ImagingPgSupport.acquisition("CT","1.2.3",now),1,now),()->s.cancel(a,id,id,"SYN_WHY",1,now),()->s.draftReport(a,id,id,ImagingPgSupport.report(false),null,null,now),
   ()->s.editDraft(a,id,id,ImagingPgSupport.report(false),1,now),()->s.submitReport(a,id,id,1,now),()->s.verifyReport(a,id,id,1,now),()->s.returnReport(a,id,id,"SYN_WHY",1,now),
   ()->s.acknowledgeReport(a,id,id,now),()->s.launchViewer(a,id,id,now),()->s.list(a,"requests"),()->s.detail(a,id));
  assertEquals(18,calls.size());
  for(var call:calls)assertEquals("module_not_authorized",assertThrows(ImagingRefusal.class,call::run).code());
  assertEquals(0,opened.get(),"a closed module never touches the database");
 }

 @Test void theDefaultSeamsRefuseAndInventNothing(){
  var a=new TrustedAccessContext(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(),Set.of());
  assertEquals("scheduling_unavailable",assertThrows(ImagingRefusal.class,()->new RefusingSchedulingReadContract().appointment(a,UUID.randomUUID())).code());
  var out=new RefusingPacsViewerPort().launch(a,new PacsViewerPort.StudyReference("000000000001","1.2.3",UUID.randomUUID()));
  assertFalse(out.available());assertEquals("pacs_adapter_not_configured",out.reason());assertTrue(out.launchReference().isEmpty());
  assertEquals("worklist_adapter_not_configured",assertThrows(ImagingRefusal.class,()->new RefusingModalityWorklistPort().publish(a,
   new ModalityWorklistPort.WorklistEntry(UUID.randomUUID(),"000000000001",UUID.randomUUID(),java.util.Map.of(),"Synthetic Patient",null,null,"CT","SYN-1","Synthetic","ROOM",Instant.now()))).code());
 }

 @Test void anAbsentPartialOrUnsafeConfigurationKeepsBothSeamsRefusing(){
  UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID();
  String dir=java.nio.file.Path.of("synthetic").toAbsolutePath().toString();
  var m02=new HashMap<>(Map.of("MEDICURIA_M12_SCHEDULING_ORIGIN","https://m02.render.invalid","MEDICURIA_M12_SCHEDULING_ISSUER","https://issuer.render.invalid","MEDICURIA_M12_SCHEDULING_AUDIENCE","m02",
   "MEDICURIA_M12_SCHEDULING_SERVICE_ACTOR_ID",UUID.randomUUID().toString(),"MEDICURIA_M12_SCHEDULING_TOKEN_DIR",dir));
  var viewer=new HashMap<>(Map.of("MEDICURIA_M12_PACS_VIEWER_URL","https://pacs.render.invalid/IHEInvokeImageDisplay","MEDICURIA_M12_PACS_DICOMWEB_URL","https://pacs.render.invalid/dicom-web",
   "MEDICURIA_M12_PACS_CREDENTIAL_DIR",dir,"MEDICURIA_M12_PACS_LAUNCH_ISSUER","https://clinical.render.invalid","MEDICURIA_M12_PACS_LAUNCH_AUDIENCE","pacs"));
  assertInstanceOf(RefusingSchedulingReadContract.class,M02AppointmentReader.configured(k->null,cell,tenant,Clock.systemUTC()));
  assertInstanceOf(RefusingPacsViewerPort.class,IhePacsViewer.configured(k->null,tenant,Clock.systemUTC()));
  assertInstanceOf(M02AppointmentReader.class,M02AppointmentReader.configured(m02::get,cell,tenant,Clock.systemUTC()));
  assertInstanceOf(IhePacsViewer.class,IhePacsViewer.configured(viewer::get,tenant,Clock.systemUTC()));
  for(String key:List.copyOf(m02.keySet())){var partial=new HashMap<>(m02);partial.remove(key);assertInstanceOf(RefusingSchedulingReadContract.class,M02AppointmentReader.configured(partial::get,cell,tenant,Clock.systemUTC()),key);}
  for(String key:List.copyOf(viewer.keySet())){var partial=new HashMap<>(viewer);partial.remove(key);assertInstanceOf(RefusingPacsViewerPort.class,IhePacsViewer.configured(partial::get,tenant,Clock.systemUTC()),key);}
  for(String unsafe:List.of("http://m02.render.invalid","https://user@m02.render.invalid","https://m02.render.invalid/path","https://m02.render.invalid?x=1","m02")){
   var changed=new HashMap<>(m02);changed.put("MEDICURIA_M12_SCHEDULING_ORIGIN",unsafe);assertInstanceOf(RefusingSchedulingReadContract.class,M02AppointmentReader.configured(changed::get,cell,tenant,Clock.systemUTC()),unsafe);}
  for(var unsafe:List.of(Map.entry("VIEWER_URL","http://pacs.render.invalid"),Map.entry("VIEWER_URL","https://pacs.render.invalid/v?x=1"),Map.entry("DICOMWEB_URL","http://pacs.render.invalid"),
    Map.entry("CREDENTIAL_DIR","relative"),Map.entry("LAUNCH_SECONDS","3600"),Map.entry("LAUNCH_SECONDS","soon"))){
   var changed=new HashMap<>(viewer);changed.put("MEDICURIA_M12_PACS_"+unsafe.getKey(),unsafe.getValue());assertInstanceOf(RefusingPacsViewerPort.class,IhePacsViewer.configured(changed::get,tenant,Clock.systemUTC()),unsafe.toString());}
  assertFalse(new PacsViewerPort.Outcome(true,"pacs_launch_ready",Optional.of("https://pacs.render.invalid/?access_token=x"),Optional.of("jti-1")).toString().contains("access_token"));
 }

 @Test void jsonIsStrictClosedAndBounded(){
  var ok=ImagingJson.parseObject("{\"a\":\"x\",\"b\":{\"c\":[1,true,null,\"\\u0041\"]}}".getBytes(java.nio.charset.StandardCharsets.UTF_8));
  assertEquals("{\"a\":\"x\",\"b\":{\"c\":[1,true,null,\"A\"]}}",ImagingJson.render(ok));
  for(String bad:List.of("[]","{\"a\":1,\"a\":2}","{\"a\":1} x","{\"a\":1.5}","{\"a\":\"\\q\"}","{\"a\":{\"b\":{\"c\":{\"d\":{\"e\":1}}}}}","{\"a\"","{'a':1}","")){
   final String s=bad;
   assertThrows(IllegalArgumentException.class,()->ImagingJson.parseObject(s.getBytes(java.nio.charset.StandardCharsets.UTF_8)),bad);
  }
  assertThrows(IllegalArgumentException.class,()->ImagingJson.parseObject(("{\"a\":\""+"x".repeat(20001)+"\"}").getBytes(java.nio.charset.StandardCharsets.UTF_8)));
  assertThrows(IllegalArgumentException.class,()->ImagingJson.parseObject(new byte[]{'{','"',(byte)0xC3,'"',':','1','}'}),"malformed utf-8 is refused, not replaced");
 }

 // ---- the handler -------------------------------------------------------------------------------------------------------------------------------
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private final AtomicInteger admissions=new AtomicInteger(),services=new AtomicInteger();
 private void start(ImagingModuleGate gate)throws Exception{
  UUID tenant=UUID.randomUUID(),fac=UUID.randomUUID(),actor=UUID.randomUUID();Instant now=Instant.now();
  var session=new TrustedSessionAdmission(t->{admissions.incrementAndGet();return Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",actor,tenant,fac,now.minusSeconds(60),now.plusSeconds(600),true,false));},
   id->Optional.of(new TrustedSessionAdmission.Privileges(Set.of("imaging:read"),Set.of(),true,true)),"synthetic-issuer","medicuria-tests");
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",new ImagingHttpHandler(new BearerAdmission(session),a->{throw new IllegalStateException("scope must not be built while dark");},c->{services.incrementAndGet();throw new IllegalStateException("no service while dark");},gate,Clock.systemUTC()));
  server.start();base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 private HttpResponse<String> call(String method,String path,String token,String body)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(token!=null)b.header("Authorization","Bearer "+token);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static final String TOKEN="MEDICURIA_M12_TEST_TOKEN_0123456789";

 @Test void everyRouteAnswers503ModuleNotAuthorizedUntilBothFlagsAreSetAndBeforeAnyTokenIsLooked(){
  for(var g:List.of(ImagingModuleGate.disabled(),gate("true",null),gate(null,"SYNTH-AUTH-REF-0001"))){
   try{
    start(g);
    UUID id=UUID.randomUUID();
    List<String[]> routes=List.of(new String[]{"GET","/api/v1/imaging/worklists/requests"},new String[]{"GET","/api/v1/imaging/requests/"+id},new String[]{"POST","/api/v1/imaging/requests"},
     new String[]{"POST","/api/v1/imaging/requests/"+id+"/book"},new String[]{"POST","/api/v1/imaging/requests/"+id+"/viewer-launch"},new String[]{"POST","/api/v1/imaging/reports/"+id+"/verify"},
     new String[]{"GET","/api/v1/imaging/config/screening-protocols"},new String[]{"POST","/api/v1/imaging/config"},new String[]{"DELETE","/api/v1/imaging/requests/"+id},new String[]{"GET","/nope"});
    for(var r:routes){
     for(String token:new String[]{null,TOKEN}){
      var res=call(r[0],r[1],token,r[0].equals("POST")?"{}":null);
      assertEquals(503,res.statusCode(),r[0]+" "+r[1]);
      assertTrue(res.body().contains("\"code\":\"module_not_authorized\""),res.body());
     }
    }
    assertEquals(0,admissions.get(),"no token is even examined while dark");assertEquals(0,services.get());
   }catch(Exception e){throw new AssertionError(e);}
   finally{if(server!=null)server.stop(0);}
  }
 }

 @Test void withBothFlagsTheGateOpensAndTheUsualBoundaryTakesOver()throws Exception{
  start(gate("true","SYNTH-AUTH-REF-0001"));
  try{
   assertEquals(401,call("GET","/api/v1/imaging/worklists/requests",null,null).statusCode(),"no bearer: the normal authentication refusal, not the gate");
   assertEquals(404,call("GET","/api/v1/imaging/nothing",TOKEN,null).statusCode());
   assertEquals(405,call("DELETE","/api/v1/imaging/requests/"+UUID.randomUUID(),TOKEN,null).statusCode());
   var forged=HttpRequest.newBuilder(base.resolve("/api/v1/imaging/worklists/requests")).header("Authorization","Bearer "+TOKEN).header("X-Facility-Id",UUID.randomUUID().toString()).GET().build();
   assertEquals(400,client.send(forged,HttpResponse.BodyHandlers.ofString()).statusCode(),"scope headers are refused");
   assertEquals(415,client.send(HttpRequest.newBuilder(base.resolve("/api/v1/imaging/requests")).header("Authorization","Bearer "+TOKEN).header("Content-Type","text/plain").POST(HttpRequest.BodyPublishers.ofString("{}")).build(),HttpResponse.BodyHandlers.ofString()).statusCode());
  }finally{server.stop(0);}
 }
}
