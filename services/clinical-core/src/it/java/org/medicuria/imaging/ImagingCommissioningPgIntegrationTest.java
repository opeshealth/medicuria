package org.medicuria.imaging;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.medicuria.imaging.ImagingPorts.*;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.imaging.ImagingPgSupport.*;

/** One-use viewer launch, modality worklist delivery and external patient identifiers on PostgreSQL 18.6 and the restricted role, with a synthetic PACS over HTTPS. No real PACS, viewer or scanner. */
final class ImagingCommissioningPgIntegrationTest {
 @TempDir Path temp;
 private final ImagingPgSupport s=new ImagingPgSupport();
 private final HttpClient browser=HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).build();
 private HttpServer server;private String base;
 private static final class Ticking extends Clock{Duration shift=Duration.ZERO;public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}public Instant instant(){return Instant.now().plus(shift);}}
 private final Ticking clock=new Ticking();

 @BeforeEach void ready()throws Exception{Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));s.fixtures();s.seedConfiguration("CT");}
 @AfterEach void stop(){if(server!=null)server.stop(0);}
 private TrustedAccessContext rg(){return s.who(s.radiographer,RADIOGRAPHER);}
 private TrustedAccessContext maker(){return s.who(s.maker,CONFIG_MAKER);}
 private TrustedAccessContext checker(){return s.who(s.checker,CONFIG_CHECKER);}
 private Map<String,String> settings(ImagingTestPeers peers)throws java.io.IOException{var m=new HashMap<>(peers.pacsSettings());m.put("MEDICURIA_M12_PACS_PATIENT_ID_ISSUER","SYNTH-PACS");return m;}
 private void gate(ImagingTestPeers peers,ImagingModuleGate module)throws Exception{
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);server.createContext("/",ImagingViewerGate.configured(settings(peers)::get,s::scoped,module,s.tenant,clock));server.start();
  base="http://127.0.0.1:"+server.getAddress().getPort()+ImagingViewerGate.PATH;
 }
 private HttpResponse<String> get(String path,String... headers)throws Exception{var b=HttpRequest.newBuilder(URI.create(base+path));if(headers.length>0)b.headers(headers);return browser.send(b.build(),HttpResponse.BodyHandlers.ofString());}
 private int check(String cookie,String uri)throws Exception{return get("check","Cookie",cookie,"X-Forwarded-Method","GET","X-Forwarded-Uri",uri).statusCode();}
 private String study(UUID req)throws SQLException{return s.str("SELECT study_instance_uid FROM imaging_acquisitions WHERE request_id=?",req);}
 private void pacsHolds(ImagingTestPeers peers,UUID req,String patientId)throws Exception{peers.pacsBody="["+ImagingTestPeers.study(study(req),s.str("SELECT accession_number FROM imaging_requests WHERE request_id=?",req),patientId)+"]";}
 @SuppressWarnings("unchecked") private String launch(ImagingTestPeers peers,UUID req)throws Exception{
  var svc=new ImagingJdbc(s.scoped(rg()),OPEN,s.scheduling,new IhePacsViewer(settings(peers)::get,s.tenant,clock,peers.client));
  var pacs=(Map<String,Object>)svc.launchViewer(rg(),UUID.randomUUID(),req,s.now).get("pacs");
  return pacs.get("launchReference") instanceof String a?a.substring(a.indexOf('?')):(String)pacs.get("reason");
 }

 @Test void aLaunchOpensTheViewerOnceForThatStudyOnlyAndTheSessionEnds()throws Exception{
  UUID req=s.acquiredRequest("CT",s.patient());String uid=study(req);
  try(var peers=new ImagingTestPeers(temp)){
   peers.start();peers.pacsCredentials(s.fac);pacsHolds(peers,req,s.str("SELECT patient_id::text FROM imaging_requests WHERE request_id=?",req));gate(peers,OPEN);
   String query=launch(peers,req);
   assertEquals(403,get("redeem"+query.replace("studyUID="+uid,"studyUID=1.2.3")).statusCode(),"another study");
   assertEquals(403,get("redeem"+query.substring(0,query.length()-12)+"AAAAAAAAAAAA").statusCode(),"forged signature");
   assertEquals(403,get("redeem"+query+"&access_token=x").statusCode(),"two tokens");
   var opened=get("redeem"+query);
   assertEquals(303,opened.statusCode(),opened.body());assertEquals("/viewer?StudyInstanceUIDs="+uid,opened.headers().firstValue("Location").orElseThrow());
   String set=opened.headers().firstValue("Set-Cookie").orElseThrow(),cookie=set.substring(0,set.indexOf(';'));
   for(String flag:List.of("Secure","HttpOnly","Path=/","Max-Age=900","SameSite=Lax"))assertTrue(set.contains(flag),flag);
   assertEquals(403,get("redeem"+query).statusCode(),"the same token a second time");
   assertEquals(1L,s.count("SELECT count(*) FROM imaging_events WHERE request_id=? AND event_type='VIEWER_OPENED'",req));
   assertEquals(0L,s.count("SELECT count(*) FROM imaging_viewer_launches l WHERE l.request_id=? AND to_jsonb(l)::text LIKE '%eyJ%'",req),"no token is stored");

   for(String ok:List.of("/viewer?StudyInstanceUIDs="+uid,"/app.bundle.js","/dicom-web/studies?StudyInstanceUID="+uid+"&limit=101","/dicom-web/studies/"+uid+"/series","/dicom-web/studies/"+uid+"/series/1.2/instances/1.3/frames/1"))assertEquals(200,check(cookie,ok),ok);
   for(String no:List.of("/dicom-web/studies","/dicom-web/studies?limit=5","/dicom-web/studies/1.2.3/series","/dicom-web/studies/"+uid+"9/series","/DICOM-web/studies/1.2.3","/dicom-web/studies/"+uid+"/../1.2.3","/dicom%2dweb/studies","//dicom-web/studies",
     "/dicom-web/studies?StudyInstanceUID="+uid+"&StudyInstanceUID=1.2.3","/dicom-web/studies?StudyInstanceUID="+uid+"&0020000D=1.2.3","/dicom-web/studies?StudyInstanceUID="+uid+"&StudyInstance%55ID=1.2.3","/dicom-web/series?StudyInstanceUID="+uid,"/dicom-web/instances"))assertEquals(403,check(cookie,no),no);
   assertEquals(403,get("check","Cookie",cookie,"X-Forwarded-Method","POST","X-Forwarded-Uri","/dicom-web/studies/"+uid).statusCode(),"read only");
   assertEquals(403,get("check","X-Forwarded-Method","GET","X-Forwarded-Uri","/viewer").statusCode(),"no session");
   assertEquals(403,check(ImagingViewerGate.COOKIE+"="+query.substring(query.indexOf("access_token=")+13),"/viewer"),"a launch token is not a session");
   clock.shift=Duration.ofSeconds(901);assertEquals(403,check(cookie,"/viewer"),"the session ended");
   clock.shift=Duration.ZERO;
   String late=launch(peers,req);clock.shift=Duration.ofSeconds(130);assertEquals(403,get("redeem"+late).statusCode(),"expired launch");
  }
 }
 @Test void twentySimultaneousUsesOfOneTokenOpenOneSessionAndTheDatabaseKeepsIt()throws Exception{
  UUID req=s.acquiredRequest("CT",s.patient());
  try(var peers=new ImagingTestPeers(temp);var pool=Executors.newFixedThreadPool(10)){
   peers.start();peers.pacsCredentials(s.fac);pacsHolds(peers,req,s.str("SELECT patient_id::text FROM imaging_requests WHERE request_id=?",req));gate(peers,OPEN);
   String query=launch(peers,req);
   List<Future<Integer>> all=new ArrayList<>();for(int i=0;i<20;i++)all.add(pool.submit(()->get("redeem"+query).statusCode()));
   int opened=0;for(var f:all)if(f.get()==303)opened++;
   assertEquals(1,opened);
   try(Connection c=s.scoped(rg()).open()){
    var e=assertThrows(SQLException.class,()->{try(var p=c.prepareStatement("UPDATE imaging_viewer_launches SET redeemed_at=now(),session_expires_at=now()+interval '5 minutes' WHERE request_id=?")){p.setObject(1,req);p.executeUpdate();}});
    assertEquals("23514",e.getSQLState());c.rollback();
   }
   var other=s.who(s.radiologist,RADIOLOGIST);
   try(Connection c=s.scoped(other).open();var p=c.prepareStatement("SELECT count(*) FROM imaging_viewer_launches");var r=p.executeQuery()){r.next();assertEquals(0,r.getInt(1),"another person's launches are invisible");c.rollback();}
   server.stop(0);gate(peers,ImagingModuleGate.disabled());
   assertEquals(503,get("redeem"+query).statusCode(),"closed module, closed viewer");
  }
 }
 @Test void aPacsNumberIsAcceptedOnlyAfterASecondPersonApprovedItForThatPatientAndIssuer()throws Exception{
  UUID patient=s.patient(),req=s.acquiredRequest("CT",patient);
  try(var peers=new ImagingTestPeers(temp)){
   peers.start();peers.pacsCredentials(s.fac);pacsHolds(peers,req,"PAC-0042");
   assertEquals("pacs_study_mismatch",launch(peers,req));
   var svc=s.svc(maker());UUID command=UUID.randomUUID();
   UUID id=svc.proposePatientIdentifier(maker(),command,patient,"SYNTH-PACS","PAC-0042",s.now).id();
   assertTrue(svc.proposePatientIdentifier(maker(),command,patient,"SYNTH-PACS","PAC-0042",s.now).replayed());
   refused("command_id_reused",()->svc.proposePatientIdentifier(maker(),command,patient,"SYNTH-PACS","PAC-0043",s.now));
   assertEquals("pacs_study_mismatch",launch(peers,req),"a proposal changes nothing");
   refused("permission_denied",()->svc.decidePatientIdentifier(maker(),id,true,s.now));
   var both=s.who(s.maker,EVERYTHING);refused("separation_of_duties",()->s.svc(both).decidePatientIdentifier(both,id,true,s.now));
   s.svc(checker()).decidePatientIdentifier(checker(),id,true,s.now);
   assertTrue(launch(peers,req).startsWith("?requestType=STUDY"),"approved number of the configured issuer");
   UUID clash=svc.proposePatientIdentifier(maker(),UUID.randomUUID(),s.patient(),"SYNTH-PACS","PAC-0042",s.now).id();
   refused("patient_identifier_conflict",()->s.svc(checker()).decidePatientIdentifier(checker(),clash,true,s.now));
   s.svc(checker()).decidePatientIdentifier(checker(),id,false,s.now);
   assertTrue(s.svc(checker()).decidePatientIdentifier(checker(),id,false,s.now).replayed());
   assertEquals("pacs_study_mismatch",launch(peers,req),"a retired number no longer opens the study");
   refused("illegal_state",()->s.svc(checker()).decidePatientIdentifier(checker(),id,true,s.now));
   // One central audit row per change that was made: none for a refusal (the conflict rolled back) and none for a replay.
   assertEquals("m12.patient_identifier.propose "+s.maker+",m12.patient_identifier.approve "+s.checker+",m12.patient_identifier.retire "+s.checker,audited(command));
   // The one row more is the payment check of the examination itself (V1249).
   assertEquals(1,s.count("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND module='M12' AND operation='service.payment_checked'",patient));
   assertEquals(4+1,s.count("SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND module='M12' AND outcome='OK' AND operation NOT LIKE 'm12.config.%'",s.tenant));
   assertEquals(3+1,s.count("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND module='M12'",patient));
  }
 }
 private String audited(UUID command)throws SQLException{return s.str("SELECT string_agg(operation||' '||actor_id,',' ORDER BY audit_seq) FROM safety_command_audit WHERE command_id=?",command);}
 @Test void aRollbackRemovesTheChangeAndItsAuditRowTogether()throws Exception{
  UUID patient=s.patient(),command=UUID.randomUUID();
  var sawAudit=new java.util.concurrent.atomic.AtomicInteger();
  // The database is lost at commit, after the mapping and its audit row were written.
  var svc=new ImagingJdbc(()->{
   Connection real=s.scoped(maker()).open();
   return (Connection)java.lang.reflect.Proxy.newProxyInstance(Connection.class.getClassLoader(),new Class<?>[]{Connection.class},(p,m,args)->{
    if(m.getName().equals("commit")){
     try(var r=real.createStatement().executeQuery("SELECT count(*) FROM safety_command_audit WHERE command_id='"+command+"'")){r.next();sawAudit.set(r.getInt(1));}
     throw new SQLException("synthetic loss","08006");
    }
    try{return m.invoke(real,args);}catch(java.lang.reflect.InvocationTargetException e){throw e.getCause();}
   });
  },OPEN,s.scheduling,new RefusingPacsViewerPort());
  refused("unavailable",()->svc.proposePatientIdentifier(maker(),command,patient,"SYNTH-PACS","PAC-9",s.now));
  assertEquals(0,s.count("SELECT count(*) FROM imaging_patient_identifiers WHERE command_id=?",command));
  assertEquals(1,sawAudit.get());assertNull(audited(command));
 }
 @Test void aFacilityConnectionAppliesAfterASecondPersonApprovedItWithoutARestart()throws Exception{
  UUID patient=s.patient(),req=s.acquiredRequest("CT",patient);
  try(var peers=new ImagingTestPeers(temp)){
   peers.start();peers.pacsCredentials(s.fac);pacsHolds(peers,req,patient.toString());
   var env=new HashMap<>(settings(peers));String viewer=env.remove("MEDICURIA_M12_PACS_VIEWER_URL"),web=env.remove("MEDICURIA_M12_PACS_DICOMWEB_URL");
   var port=new ImagingFacilityConnections(env::get,s::scoped,s.tenant,clock,peers.client);
   var reference=new PacsViewerPort.StudyReference(s.str("SELECT accession_number FROM imaging_requests WHERE request_id=?",req),study(req),patient);
   assertEquals("pacs_adapter_not_configured",port.launch(rg(),reference).reason());
   var svc=s.svc(maker());
   for(Map<String,Object> bad:List.<Map<String,Object>>of(Map.of("viewerUrl","http://pacs.invalid","dicomwebUrl",web),Map.of("viewerUrl",viewer),Map.of("sessionSeconds",901L),Map.of("token","x"),Map.of("worklistUrl",web,"worklistZone","Mars/One")))
    refused("invalid_configuration",()->svc.draftConfig(maker(),UUID.randomUUID(),"PACS_CONNECTION","default",new LinkedHashMap<>(bad),s.now));
   UUID command=UUID.randomUUID(),id=svc.draftConfig(maker(),command,"PACS_CONNECTION","default",new LinkedHashMap<>(Map.of("viewerUrl",viewer,"dicomwebUrl",web,"sessionSeconds",120L)),s.now).id();
   assertEquals("pacs_adapter_not_configured",port.launch(rg(),reference).reason(),"a draft changes nothing");
   var both=s.who(s.maker,EVERYTHING);refused("separation_of_duties",()->s.svc(both).approveConfig(both,id,s.now));
   s.svc(checker()).approveConfig(checker(),id,s.now);
   assertTrue(port.launch(rg(),reference).available());assertEquals(120,port.sessionSeconds(rg(),900));
   assertEquals(Map.of("archiveToken",true,"launchKey",true,"worklistToken",false),port.credentials(rg()));
   assertEquals(900,port.sessionSeconds(s.who(s.tenant,s.fac2,UUID.randomUUID(),EVERYTHING),900),"another facility keeps its own");
   s.svc(checker()).retireConfig(checker(),id,s.now);assertEquals("pacs_adapter_not_configured",port.launch(rg(),reference).reason());
   assertTrue(s.svc(checker()).retireConfig(checker(),id,s.now).replayed());
   assertEquals("m12.pacs_connection.propose "+s.maker+",m12.pacs_connection.approve "+s.checker+",m12.pacs_connection.retire "+s.checker,audited(command));
   assertEquals(1,s.count("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND module='M12' AND operation='service.payment_checked'",patient),"the payment check of the examination (V1249)");
   assertEquals(3+1,s.count("SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND module='M12' AND operation NOT LIKE 'm12.config.%'",s.tenant),"refused drafts and the refused approval left none");
  }
 }
 private record Booked(UUID request,UUID patient){}
 private Booked booked(ImagingJdbc svc)throws SQLException{
  UUID patient=s.patient();
  try(Connection c=admin()){s.exec(c,"INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,legal_name,date_of_birth,birth_information_status,recorded_at) VALUES(?,?,?,'Synthetic^Élodie','1990-02-03','KNOWN',now())",s.tenant,patient,s.fac);}
  var rq=s.who(s.requester,REQUESTER);
  UUID req=s.svc(rq).createRequest(rq,UUID.randomUUID(),request(patient,"CT","CLEARED"),s.now).id();
  svc.book(rg(),UUID.randomUUID(),req,s.scheduling.add(patient,true),1,s.now);
  return new Booked(req,patient);
 }
 @Test void aBookedExaminationReachesTheScannerWorklistAndAnOutageIsCaughtUpWithoutDuplicates()throws Exception{
  try(var peers=new ImagingTestPeers(temp)){
   peers.start();Files.writeString(temp.resolve(s.fac+".worklist-token"),"synthetic-worklist-bearer-0001",StandardCharsets.US_ASCII);
   var svc=new ImagingJdbc(s.scoped(rg()),OPEN,s.scheduling,new RefusingPacsViewerPort(),new DicomModalityWorklist(peers.worklistSettings()::get,s.tenant,peers.client));
   var b=booked(svc);svc.afterScheduleChange(rg(),b.request());
   String entry=peers.worklist.get(b.request().toString());
   for(String part:List.of("\"PatientID\":\""+b.patient()+"\"","\"PatientName\":\"Synthetic Élodie\"","\"PatientBirthDate\":\"19900203\"","\"ScheduledProcedureStepStartDate\":\"20300101\"","\"ScheduledProcedureStepStartTime\":\"100000\"","\"Modality\":\"CT\""))assertTrue(entry.contains(part),entry);
   assertEquals("PUT Bearer synthetic-worklist-bearer-0001",peers.worklistCalls.getLast());
   assertTrue(svc.list(rg(),"modality-worklist").isEmpty());
   int calls=peers.worklistCalls.size();svc.afterScheduleChange(rg(),b.request());assertEquals(calls,peers.worklistCalls.size(),"nothing left to send");

   UUID id=s.svc(maker()).proposePatientIdentifier(maker(),UUID.randomUUID(),b.patient(),"SYNTH-PACS","PAC-77",s.now).id();s.svc(checker()).decidePatientIdentifier(checker(),id,true,s.now);
   assertEquals(1,svc.syncModalityWorklist(rg()).get("confirmed"));assertTrue(peers.worklist.get(b.request().toString()).contains("\"PatientID\":\"PAC-77\""));assertEquals(1,peers.worklist.size());

   peers.worklistStatus=503;
   var second=booked(svc);svc.afterScheduleChange(rg(),second.request());
   var waiting=svc.list(rg(),"modality-worklist");
   assertEquals(1,waiting.size());assertEquals("worklist_unavailable",waiting.getFirst().get("lastReason"));
   assertEquals("worklist_unavailable",svc.syncModalityWorklist(rg()).get("reason"));
   peers.worklistStatus=200;
   assertEquals(1,svc.syncModalityWorklist(rg()).get("confirmed"));assertEquals(2,peers.worklist.size());
   svc.acquire(rg(),UUID.randomUUID(),b.request(),acquisition("CT","2.25."+System.nanoTime(),s.now),2,s.now);svc.afterScheduleChange(rg(),b.request());
   var rq=s.who(s.requester,REQUESTER);
   var ward=new ImagingJdbc(s.scoped(rq),OPEN,s.scheduling,new RefusingPacsViewerPort(),new DicomModalityWorklist(peers.worklistSettings()::get,s.tenant,peers.client));
   ward.cancel(rq,UUID.randomUUID(),second.request(),"SYN_CANCEL",2,s.now);ward.afterScheduleChange(rq,second.request());
   assertTrue(peers.worklist.isEmpty(),"performed and cancelled examinations leave the scanner");
   assertEquals(1L,s.count("SELECT count(*) FROM imaging_events WHERE request_id=? AND event_type='WORKLIST_WITHDRAWN'",b.request()));
   var other=s.who(s.tenant,s.fac2,UUID.randomUUID(),EVERYTHING);assertTrue(s.svc(other).list(other,"modality-worklist").isEmpty());
  }
 }
 @Test void withoutAWorklistServerBookingStillWorksAndSaysWhy()throws Exception{
  var svc=s.svc(rg());var b=booked(svc);svc.afterScheduleChange(rg(),b.request());
  assertEquals("worklist_adapter_not_configured",svc.list(rg(),"modality-worklist").getFirst().get("lastReason"));
  refused("permission_denied",()->s.svc(checker()).syncModalityWorklist(checker()));
  assertInstanceOf(RefusingModalityWorklistPort.class,DicomModalityWorklist.configured(Map.of("MEDICURIA_M12_WORKLIST_URL","https://worklist.invalid")::get,s.tenant));
 }
}
