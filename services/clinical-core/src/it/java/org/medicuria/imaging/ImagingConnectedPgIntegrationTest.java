package org.medicuria.imaging;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.medicuria.imaging.ImagingPorts.*;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.imaging.ImagingPgSupport.*;

/**
 * M12 connected to its neighbours on PostgreSQL 18.6: the real packaged M02 service (HTTPS, signed facility credential, restricted FORCE RLS role), a synthetic DICOMweb PACS, and
 * delivery of verified and amended reports to the requesting clinician. Synthetic data only; no real PACS, viewer or equipment is exercised.
 */
final class ImagingConnectedPgIntegrationTest {
 @TempDir Path temp;
 private final ImagingPgSupport s=new ImagingPgSupport();
 private SchedulingReadContract scheduling=new RefusingSchedulingReadContract();
 private PacsViewerPort pacs=new RefusingPacsViewerPort();
 @BeforeEach void ready()throws Exception{Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));s.fixtures();s.seedConfiguration("CT");}

 private TrustedAccessContext rq(){return s.who(s.requester,REQUESTER);}
 private TrustedAccessContext rg(){return s.who(s.radiographer,RADIOGRAPHER);}
 private TrustedAccessContext rl(){return s.who(s.radiologist,RADIOLOGIST);}
 private TrustedAccessContext rl2(){return s.who(s.radiologist2,RADIOLOGIST);}
 private ImagingJdbc svc(TrustedAccessContext a){return new ImagingJdbc(s.scoped(a),OPEN,scheduling,pacs);}
 private UUID create(UUID patient,String code,String screening){
  return svc(rq()).createRequest(rq(),UUID.randomUUID(),new ImagingJdbc.RequestInput(patient,UUID.randomUUID(),"LOCAL",code,"Synthetic procedure","CT","ROUTINE","Synthetic indication",false,screening,new LinkedHashMap<>(Map.of("q1","a1"))),s.now).id();
 }
 private void book(UUID req,UUID appointment,int version){svc(rg()).book(rg(),UUID.randomUUID(),req,appointment,version,s.now);}
 private static String uid(){return "2.25."+new java.math.BigInteger(1,UUID.randomUUID().toString().substring(0,12).getBytes(StandardCharsets.US_ASCII));}
 private void acquire(UUID req,int version){svc(rg()).acquire(rg(),UUID.randomUUID(),req,acquisition("CT",uid(),s.now),version,s.now);}

 @Test void theNativeM02AppointmentIsReadLiveForTheSamePatientProcedureStatusAndFacility()throws Exception{
  try(var peers=new ImagingTestPeers(temp)){
   peers.start();peers.startM02();
   scheduling=new M02AppointmentReader(peers.schedulingSettings()::get,s.cell,s.tenant,Clock.systemUTC(),peers.client);
   s.activate("SCHEDULING_RESOURCE","CT_ROOM_1",new LinkedHashMap<>(Map.of("CT",Map.of("LOCAL",List.of("SYN-1")))));
   var m02=peers.new Scheduler(s.cell,s.fac);
   String room=m02.resource("CT_ROOM_1","IMAGING"),unmapped=m02.resource("CT_ROOM_2","IMAGING"),clinic=m02.resource("CLINIC_1","CLINIC");
   UUID p=s.patient(),other=s.patient(),req=create(p,"SYN-1","CLEARED");
   UUID good=m02.confirmed(p,room,1);

   // the facility credential: absent, of another cell/facility/reader/permission/audience, expired, or not signed by the issuer
   refused("scheduling_unavailable",()->book(req,good,1));
   for(Map<String,Object> bad:List.<Map<String,Object>>of(Map.of("medicuria_cell",s.tenant.toString()),Map.of("medicuria_facility",s.fac2.toString()),Map.of("sub",s.requester.toString()),Map.of("aud","another"),
     Map.of("medicuria_permissions",List.of("m02:read")),Map.of("medicuria_permissions",List.of("m02:read","m02:read_patient","m02:book")),Map.of("medicuria_grant_expires",Instant.now().getEpochSecond()-1))){
    peers.readerToken(s.fac,s.cell,s.fac,bad,peers.signing.getPrivate());
    refused("scheduling_unavailable",()->book(req,good,1));
   }
   peers.readerToken(s.fac,s.cell,s.fac,Map.of(),peers.launch.getPrivate());
   refused("scheduling_unavailable",()->book(req,good,1));
   peers.readerToken(s.fac,s.cell,s.fac,Map.of(),peers.signing.getPrivate());

   refused("appointment_not_found",()->book(req,UUID.randomUUID(),1));
   refused("appointment_patient_mismatch",()->{try{book(req,m02.confirmed(other,room,2),1);}catch(RuntimeException e){throw e;}catch(Exception e){throw new IllegalStateException(e);}});
   UUID requested=m02.request(p,room,3);
   refused("appointment_not_active",()->book(req,requested,1));
   UUID cancelled=m02.confirmed(p,room,4);m02.act(cancelled,"cancel",2);
   refused("appointment_not_active",()->book(req,cancelled,1));
   UUID clinicVisit=m02.confirmed(p,clinic,5);
   refused("appointment_not_usable",()->book(req,clinicVisit,1));
   UUID elsewhere=m02.confirmed(p,unmapped,6);
   refused("imaging_resource_not_configured",()->book(req,elsewhere,1));
   UUID wrong=create(p,"SYN-2","CLEARED");
   refused("appointment_procedure_mismatch",()->book(wrong,good,1));
   UUID screening=create(p,"SYN-1","REFERRED_TO_REVIEWER");
   refused("screening_pending",()->book(screening,good,1));
   var reviewer=s.who(s.reviewer,REVIEWER);svc(reviewer).reviewScreening(reviewer,UUID.randomUUID(),screening,"DECLINED","SYN_NO",s.now);
   refused("screening_declined",()->book(screening,good,2));
   // staff of another facility of the same hospital has neither the request nor a credential for it
   var foreign=s.who(s.tenant,s.fac2,s.radiographer,RADIOGRAPHER);
   refused("scheduling_unavailable",()->scheduling.appointment(foreign,good));
   peers.readerToken(s.fac2,s.cell,s.fac2,Map.of(),peers.signing.getPrivate());
   assertTrue(scheduling.appointment(foreign,good).isEmpty(),"M02 hides an appointment of another facility");
   refused("scheduling_unavailable",()->scheduling.appointment(s.who(s.tenant2,s.fac3,s.radiographer,RADIOGRAPHER),good));
   assertEquals(0L,s.count("SELECT count(*) FROM imaging_bookings WHERE tenant_id=?",s.tenant),"no refusal left a link");

   book(req,good,1);
   assertEquals("CT_ROOM_1",s.str("SELECT resource_ref FROM imaging_bookings WHERE request_id=? AND status='ACTIVE'",req));
   assertEquals(s.str("SELECT s.starts_at::text FROM medicuria_schedule.appointments a JOIN medicuria_schedule.slots s ON s.id=a.slot_id WHERE a.id=?",good),
    s.str("SELECT starts_at::text FROM imaging_bookings WHERE request_id=? AND status='ACTIVE'",req),"the window is the native M02 slot");

   // cancelled in M02 after it was linked: the examination cannot be recorded until it has a live appointment
   m02.act(good,"cancel",2);
   refused("appointment_not_active",()->acquire(req,2));
   UUID replacement=m02.confirmed(p,room,7);
   book(req,replacement,2);
   m02.act(replacement,"arrive",2);m02.act(replacement,"fulfil",3);
   acquire(req,3);
   assertEquals("CURRENT",s.str("SELECT detail->>'appointmentCheck' FROM imaging_events WHERE request_id=? AND event_type='ACQUIRED'",req));

   // M02 outage: nothing new is linked, and an examination that already took place is still recorded with the check marked
   UUID second=create(p,"SYN-1","CLEARED"),third=create(p,"SYN-1","CLEARED");
   UUID a2=m02.confirmed(p,room,8),a3=m02.confirmed(p,room,9);
   book(second,a2,1);peers.stopM02();
   refused("scheduling_unavailable",()->book(third,a3,1));
   acquire(second,2);
   assertEquals("UNAVAILABLE",s.str("SELECT detail->>'appointmentCheck' FROM imaging_events WHERE request_id=? AND event_type='ACQUIRED'",second));
  }
 }

 @Test void theDatabaseItselfRefusesABookingOnAResourceNotApprovedForTheProcedure()throws Exception{
  s.activate("SCHEDULING_RESOURCE","CT_ROOM_1",new LinkedHashMap<>(Map.of("CT",Map.of("LOCAL",List.of("SYN-1")))));
  UUID p=s.patient(),wrong=create(p,"SYN-2","CLEARED");var a=rg();
  String sql="INSERT INTO imaging_bookings (tenant_id,facility_id,booking_id,command_id,request_id,appointment_ref,resource_ref,starts_at,ends_at,status,booked_by,booked_at,authorization_ref) VALUES (?,?,gen_random_uuid(),gen_random_uuid(),?,gen_random_uuid(),'CT_ROOM_1',now(),now()+interval '1 hour','ACTIVE',?,now(),'"+REF+"')";
  try(Connection c=s.scoped(a).open()){
   var e=assertThrows(SQLException.class,()->s.exec(c,sql,s.tenant,s.fac,wrong,a.actorId()));
   assertEquals("23514",e.getSQLState());assertTrue(e.getMessage().contains("not approved for the requested examination"),e.getMessage());c.rollback();
  }
  var m=s.who(s.maker,CONFIG_MAKER);
  for(Map<String,Object> bad:List.<Map<String,Object>>of(Map.of("CT",List.of("SYN-1")),Map.of("CT",Map.of("MADE-UP",List.of("SYN-1"))),Map.of("ct",Map.of("LOCAL",List.of("SYN-1"))),Map.of("CT",Map.of("LOCAL",List.of()))))
   refused("invalid_configuration",()->svc(m).draftConfig(m,UUID.randomUUID(),"SCHEDULING_RESOURCE","CT_ROOM_1",bad,s.now));
 }

 @SuppressWarnings("unchecked") private static Map<String,Object> part(Map<String,Object> m,String k){return (Map<String,Object>)m.get(k);}
 @Test void theStudyViewerOpensThroughDicomwebAndInvokeImageDisplayAndSurvivesAPacsOutage()throws Exception{
  UUID p=s.patient(),req=s.acquiredRequest("CT",p);
  String study=s.str("SELECT study_instance_uid FROM imaging_acquisitions WHERE request_id=?",req),accession=s.str("SELECT accession_number FROM imaging_requests WHERE request_id=?",req);
  try(var peers=new ImagingTestPeers(temp)){
   peers.start();
   pacs=new IhePacsViewer(peers.pacsSettings()::get,s.tenant,Clock.systemUTC(),peers.client);
   java.util.function.Consumer<String> closed=reason->{
    var r=svc(rg()).launchViewer(rg(),UUID.randomUUID(),req,s.now);
    assertEquals(false,part(r,"pacs").get("available"));assertEquals(reason,part(r,"pacs").get("reason"));assertFalse(part(r,"pacs").containsKey("launchReference"));
    assertEquals(study,part(r,"study").get("studyInstanceUid"));assertEquals(accession,part(r,"study").get("accessionNumber"));assertEquals(2,part(r,"study").get("numberOfSeries"));
   };
   closed.accept("pacs_credential_unavailable");
   assertTrue(peers.pacsRequests.isEmpty(),"no credential, no contact");
   peers.pacsCredentials(s.fac);
   peers.pacsBody="["+ImagingTestPeers.study(study,accession,p.toString())+"]";
   var opened=svc(rg()).launchViewer(rg(),UUID.randomUUID(),req,s.now);
   assertEquals(true,part(opened,"pacs").get("available"),()->String.valueOf(part(opened,"pacs").get("reason")));
   assertEquals("Bearer synthetic-qido-bearer-0001",peers.pacsBearers.getLast());
   assertEquals("/dicom-web/studies?StudyInstanceUID="+study+"&limit=2",peers.pacsRequests.getLast());
   String address=(String)part(opened,"pacs").get("launchReference"),prefix="https://viewer.render.invalid/IHEInvokeImageDisplay?requestType=STUDY&studyUID="+study+"&access_token=";
   assertTrue(address.startsWith(prefix));
   String[] jwt=address.substring(prefix.length()).split("\\.");
   var verifier=Signature.getInstance("SHA256withRSA");verifier.initVerify(peers.launch.getPublic());verifier.update((jwt[0]+"."+jwt[1]).getBytes(StandardCharsets.US_ASCII));
   assertTrue(verifier.verify(Base64.getUrlDecoder().decode(jwt[2])),"the PACS verifies the launch with the public key only");
   var claims=ImagingJson.parseObject(Base64.getUrlDecoder().decode(jwt[1]));
   assertEquals(Set.of("iss","aud","sub","jti","iat","nbf","exp","scope","study_uid"),claims.keySet());
   assertEquals(study,claims.get("study_uid"));assertEquals(s.radiographer.toString(),claims.get("sub"));assertEquals("invoke-image-display",claims.get("scope"));
   assertEquals(120L,(Long)claims.get("exp")-(Long)claims.get("iat"));
   for(String seen:List.of(address,new String(Base64.getUrlDecoder().decode(jwt[1]),StandardCharsets.UTF_8),peers.pacsRequests.getLast()))assertFalse(seen.contains(p.toString())||seen.contains(accession),"no patient identifier in an address or token");
   assertEquals(0L,s.count("SELECT count(*) FROM imaging_events WHERE request_id=? AND (detail::text LIKE '%access_token%' OR detail::text LIKE '%viewer.render%')",req),"the ledger records the outcome, not the address");

   peers.pacsBody="["+ImagingTestPeers.study(study,accession,UUID.randomUUID().toString())+"]";closed.accept("pacs_study_mismatch");
   peers.pacsBody="["+ImagingTestPeers.study(study,"999999999999",p.toString())+"]";closed.accept("pacs_study_mismatch");
   peers.pacsBody="[]";closed.accept("pacs_study_not_found");
   peers.pacsStatus=204;closed.accept("pacs_study_not_found");
   peers.pacsStatus=401;closed.accept("pacs_credential_refused");
   peers.pacsStatus=302;closed.accept("pacs_unavailable");
   peers.pacsStatus=200;peers.pacsBody="<html>";closed.accept("pacs_unavailable");
   refused("permission_denied",()->svc(rl()).launchViewer(rl(),UUID.randomUUID(),req,s.now));
  }
  var down=svc(rg()).launchViewer(rg(),UUID.randomUUID(),req,s.now);
  assertEquals("pacs_unavailable",part(down,"pacs").get("reason"),"the PACS is off");assertEquals(study,part(down,"study").get("studyInstanceUid"));
  assertEquals(1L,s.count("SELECT count(*) FROM imaging_events WHERE request_id=? AND event_type='PACS_LAUNCHED'",req));
  assertEquals(9L,s.count("SELECT count(*) FROM imaging_events WHERE request_id=? AND event_type='PACS_LAUNCH_REFUSED'",req));
  assertNotNull(svc(rg()).detail(rg(),req).get("acquisition"),"stored study metadata stays readable during the outage");
 }

 private static final String LAUNCHED="SELECT count(*) FROM imaging_events WHERE event_type='PACS_LAUNCHED' AND request_id=?";
 private static String jti(Map<String,Object> answer)throws Exception{
  String address=(String)part(answer,"pacs").get("launchReference");
  return (String)ImagingJson.parseObject(Base64.getUrlDecoder().decode(address.substring(address.indexOf("access_token=")+13).split("\\.")[1])).get("jti");
 }
 private void pacsHolds(ImagingTestPeers peers,UUID patient,UUID req)throws Exception{
  peers.start();peers.pacsCredentials(s.fac);
  peers.pacsBody="["+ImagingTestPeers.study(s.str("SELECT study_instance_uid FROM imaging_acquisitions WHERE request_id=?",req),s.str("SELECT accession_number FROM imaging_requests WHERE request_id=?",req),patient.toString())+"]";
  pacs=new IhePacsViewer(peers.pacsSettings()::get,s.tenant,Clock.systemUTC(),peers.client);
 }
 @Test void aRepeatedLaunchCommandNeverHandsOutASecondToken()throws Exception{
  UUID p=s.patient(),req=s.acquiredRequest("CT",p),command=UUID.randomUUID();
  try(var peers=new ImagingTestPeers(temp)){
   pacsHolds(peers,p,req);
   String id=jti(svc(rg()).launchViewer(rg(),command,req,s.now));
   int asked=peers.pacsRequests.size();
   for(int i=0;i<3;i++)refused("viewer_launch_already_used",()->svc(rg()).launchViewer(rg(),command,req,s.now));
   assertEquals(asked,peers.pacsRequests.size(),"refused before the PACS is contacted");
   assertEquals(1L,s.count(LAUNCHED,req));
   assertEquals(id,s.str("SELECT detail->>'jti' FROM imaging_events WHERE event_type='PACS_LAUNCHED' AND request_id=?",req),"the PACS log can be matched");
   String next=jti(svc(rg()).launchViewer(rg(),UUID.randomUUID(),req,s.now));
   assertNotEquals(id,next);assertEquals(2L,s.count(LAUNCHED,req),"a new command is a new audited launch");
   assertEquals(0L,s.count("SELECT count(*) FROM imaging_events WHERE request_id=? AND detail::text LIKE '%eyJ%'",req),"never the token");
  }
 }
 @Test void concurrentCallsWithOneCommandHandOutAtMostOneToken()throws Exception{
  UUID p=s.patient(),req=s.acquiredRequest("CT",p),command=UUID.randomUUID();
  try(var peers=new ImagingTestPeers(temp);var pool=java.util.concurrent.Executors.newFixedThreadPool(2)){
   pacsHolds(peers,p,req);
   var live=pacs;var both=new java.util.concurrent.CyclicBarrier(2);
   // both calls hold a signed address before either may record it
   pacs=(actor,study)->{var out=live.launch(actor,study);try{both.await(30,java.util.concurrent.TimeUnit.SECONDS);}catch(Exception e){throw new IllegalStateException(e);}return out;};
   java.util.concurrent.Callable<String> call=()->{try{return jti(svc(rg()).launchViewer(rg(),command,req,s.now));}catch(ImagingRefusal e){return e.code();}};
   var first=pool.submit(call);var second=pool.submit(call);
   var answers=new ArrayList<>(List.of(first.get(),second.get()));
   assertTrue(answers.remove("viewer_launch_already_used"),()->"the loser is refused: "+answers);
   assertEquals(answers.get(0),s.str("SELECT detail->>'jti' FROM imaging_events WHERE event_type='PACS_LAUNCHED' AND request_id=?",req));
   assertEquals(1L,s.count(LAUNCHED,req));
  }
 }
 @Test void aRefusedLaunchCommandMaySucceedOnceAndEveryOutcomeIsAudited()throws Exception{
  UUID p=s.patient(),req=s.acquiredRequest("CT",p),command=UUID.randomUUID();
  try(var peers=new ImagingTestPeers(temp)){
   pacsHolds(peers,p,req);
   peers.pacsStatus=503;
   assertEquals("pacs_unavailable",part(svc(rg()).launchViewer(rg(),command,req,s.now),"pacs").get("reason"));
   refused("viewer_launch_already_used",()->svc(rg()).launchViewer(rg(),command,req,s.now));
   peers.pacsStatus=200;
   String id=jti(svc(rg()).launchViewer(rg(),command,req,s.now));
   assertEquals(id,s.str("SELECT detail->>'jti' FROM imaging_events WHERE event_type='PACS_LAUNCHED' AND request_id=?",req));
   refused("viewer_launch_already_used",()->svc(rg()).launchViewer(rg(),command,req,s.now));
   peers.pacsStatus=503;
   refused("viewer_launch_already_used",()->svc(rg()).launchViewer(rg(),command,req,s.now));
   assertEquals(1L,s.count(LAUNCHED,req));
   assertEquals(1L,s.count("SELECT count(*) FROM imaging_events WHERE event_type='PACS_LAUNCH_REFUSED' AND request_id=?",req));
  }
 }

 private UUID verified(UUID req,UUID amends){
  UUID v=svc(rl()).draftReport(rl(),UUID.randomUUID(),req,report(false),amends,amends==null?null:"SYN_ADDENDUM",s.now).id();
  svc(rl()).submitReport(rl(),UUID.randomUUID(),v,1,s.now);svc(rl2()).verifyReport(rl2(),UUID.randomUUID(),v,2,s.now);return v;
 }
 @Test void aVerifiedAmendmentIsDeliveredToTheRequestingClinicianAndNeedsItsOwnReceipt()throws Exception{
  UUID req=s.acquiredRequest("CT",s.patient());
  assertTrue(svc(rq()).list(rq(),"results").isEmpty(),"nothing before verification");
  UUID v1=verified(req,null);
  assertEquals(List.of(v1.toString()),svc(rq()).list(rq(),"results").stream().map(r->r.get("versionId")).toList());
  var colleague=s.who(UUID.randomUUID(),REQUESTER);
  assertTrue(svc(colleague).list(colleague,"results").isEmpty(),"another clinician's results are not listed");
  // A colleague who has the patient in care sees the report and may read it; the doctor who asked keeps it on the own list.
  UUID patient=UUID.fromString(s.str("SELECT patient_id::text FROM imaging_requests WHERE request_id=?",req));
  var covering=new org.medicuria.security.TrustedAccessContext(s.tenant,s.fac,UUID.randomUUID(),REQUESTER,Set.of(patient));
  assertEquals(List.of(false),svc(covering).list(covering,"results").stream().map(r->r.get("requestedByMe")).toList());
  assertFalse(svc(covering).acknowledgeReport(covering,UUID.randomUUID(),v1,s.now).replayed());
  assertTrue(svc(covering).list(covering,"results").isEmpty());
  assertEquals(List.of(true),svc(rq()).list(rq(),"results").stream().map(r->r.get("requestedByMe")).toList());
  refused("permission_denied",()->svc(colleague).acknowledgeReport(colleague,UUID.randomUUID(),v1,s.now));
  refused("permission_denied",()->svc(rl()).acknowledgeReport(rl(),UUID.randomUUID(),v1,s.now));
  UUID command=UUID.randomUUID();
  assertFalse(svc(rq()).acknowledgeReport(rq(),command,v1,s.now).replayed());assertTrue(svc(rq()).acknowledgeReport(rq(),command,v1,s.now).replayed());
  assertTrue(svc(rq()).acknowledgeReport(rq(),UUID.randomUUID(),v1,s.now).replayed(),"one receipt per version");
  assertTrue(svc(rq()).list(rq(),"results").isEmpty());

  UUID draft=svc(rl()).draftReport(rl(),UUID.randomUUID(),req,report(false),v1,"SYN_ADDENDUM",s.now).id();
  refused("illegal_state",()->svc(rq()).acknowledgeReport(rq(),UUID.randomUUID(),draft,s.now));
  svc(rl()).submitReport(rl(),UUID.randomUUID(),draft,1,s.now);svc(rl2()).verifyReport(rl2(),UUID.randomUUID(),draft,2,s.now);
  var again=svc(rq()).list(rq(),"results");
  assertEquals(1,again.size());assertEquals(draft.toString(),again.get(0).get("versionId"));assertEquals("AMENDMENT",again.get(0).get("kind"));assertEquals("SYN_ADDENDUM",again.get(0).get("amendmentReasonCode"));
  assertEquals(1L,s.count("SELECT count(*) FROM clinical_outbox WHERE event_type='imaging.report_amended' AND payload->>'reportVersionId'=? AND payload->>'requestingClinicianId'=?",draft.toString(),s.requester.toString()));
  refused("stale_version",()->svc(rq()).acknowledgeReport(rq(),UUID.randomUUID(),v1,s.now));
  svc(rq()).acknowledgeReport(rq(),UUID.randomUUID(),draft,s.now);
  assertTrue(svc(rq()).list(rq(),"results").isEmpty());
  assertEquals(3L,s.count("SELECT count(*) FROM imaging_events WHERE request_id=? AND event_type='REPORT_ACKNOWLEDGED'",req));
  // direct SQL as another clinician cannot forge the receipt
  try(Connection c=s.scoped(colleague).open()){
   var e=assertThrows(SQLException.class,()->s.exec(c,"INSERT INTO imaging_events (tenant_id,facility_id,event_id,request_id,command_id,event_type,actor_id,authorization_ref,occurred_at,detail) VALUES (?,?,gen_random_uuid(),?,gen_random_uuid(),'REPORT_ACKNOWLEDGED',?,'"+REF+"',now(),jsonb_build_object('versionId',?::text))",s.tenant,s.fac,req,colleague.actorId(),draft.toString()));
   assertTrue(e.getMessage().contains("only the requesting clinician"),e.getMessage());c.rollback();
  }
 }
 @Test void anOverdueFindingIsEscalatedWithoutAnyoneOpeningTheListAndTheCareTeamMayAcknowledge()throws Exception{
  UUID patient=s.patient(),first=s.acquiredRequest("CT",patient),second=s.acquiredRequest("CT",patient);
  for(UUID req:List.of(first,second)){
   UUID v=svc(rl()).draftReport(rl(),UUID.randomUUID(),req,report(true),null,null,s.now).id();
   svc(rl()).submitReport(rl(),UUID.randomUUID(),v,1,s.now);
  }
  var covering=new org.medicuria.security.TrustedAccessContext(s.tenant,s.fac,UUID.randomUUID(),REQUESTER,Set.of(patient));
  var stranger=s.who(UUID.randomUUID(),REQUESTER);
  UUID alert=UUID.fromString(s.str("SELECT alert_id::text FROM imaging_critical_alerts WHERE request_id=?",first));
  refused("not_found",()->svc(stranger).acknowledgeCritical(stranger,UUID.randomUUID(),alert,true,1,null,s.now));
  svc(covering).acknowledgeCritical(covering,UUID.randomUUID(),alert,true,1,null,s.now);
  assertEquals(covering.actorId().toString(),s.str("SELECT acknowledged_by::text FROM imaging_critical_alerts WHERE alert_id=?",alert));
  var worker=s.who(UUID.randomUUID(),Set.of(ImagingEscalationWorker.CAPABILITY));
  svc(worker).escalateOverdue(worker,s.now.plusSeconds(1700));
  assertEquals(0L,s.count("SELECT count(*) FROM imaging_critical_alerts WHERE request_id=? AND escalated_at IS NOT NULL",second),"30 minutes are not over");
  svc(worker).escalateOverdue(worker,s.now.plusSeconds(1801));svc(worker).escalateOverdue(worker,s.now.plusSeconds(1900));
  assertEquals(1L,s.count("SELECT count(*) FROM clinical_outbox WHERE event_type='imaging.critical_finding_escalated' AND payload->>'requestId'=?",second.toString()));
  UUID late=UUID.fromString(s.str("SELECT alert_id::text FROM imaging_critical_alerts WHERE request_id=?",second));
  svc(stranger).acknowledgeCritical(stranger,UUID.randomUUID(),late,true,2,null,s.now.plusSeconds(2000));
 }
 @Test void aPossiblePregnancyIsClearedOnlyWithTheDoctorsReason()throws Exception{
  s.activate("SCREENING_PROTOCOL","MG",new LinkedHashMap<>(Map.of("questions",List.of(Map.of("code","PREGNANCY","en","Could the patient be pregnant?")))));
  UUID patient=s.patient();
  java.util.function.BiFunction<String,String,ImagingJdbc.RequestInput> in=(answer,outcome)->new ImagingJdbc.RequestInput(patient,UUID.randomUUID(),"LOCAL","SYN-1","Synthetic procedure","MG","ROUTINE","Synthetic indication",false,outcome,new LinkedHashMap<>(Map.of("PREGNANCY",answer)));
  refused("screening_reason_required",()->svc(rq()).createRequest(rq(),UUID.randomUUID(),in.apply("YES","CLEARED"),s.now));
  refused("screening_reason_required",()->svc(rq()).createRequest(rq(),UUID.randomUUID(),in.apply("UNKNOWN","CLEARED"),s.now));
  UUID id=svc(rq()).createRequest(rq(),UUID.randomUUID(),in.apply("YES","CLEARED"),"Synthetic reason",s.now).id();
  assertEquals("Synthetic reason",s.str("SELECT screening_confirm_reason FROM imaging_requests WHERE request_id=?",id));
  svc(rq()).createRequest(rq(),UUID.randomUUID(),in.apply("NO","CLEARED"),s.now);
  svc(rq()).createRequest(rq(),UUID.randomUUID(),in.apply("YES","REFERRED_TO_REVIEWER"),s.now);
 }

 /** After "No answer" the next call is recorded too, also when two people call at the same moment; each call has its own outbox event. */
 @Test void everyCallAboutACriticalFindingIsRecorded()throws Exception{
  UUID patient=s.patient(),req=s.acquiredRequest("CT",patient);
  UUID v=svc(rl()).draftReport(rl(),UUID.randomUUID(),req,report(true),null,null,s.now).id();
  svc(rl()).submitReport(rl(),UUID.randomUUID(),v,1,s.now);
  UUID alert=UUID.fromString(s.str("SELECT alert_id::text FROM imaging_critical_alerts WHERE request_id=?",req));
  var caller=new TrustedAccessContext(s.tenant,s.fac,s.radiologist,RADIOLOGIST,Set.of(patient));
  var other=new TrustedAccessContext(s.tenant,s.fac,s.radiologist2,RADIOLOGIST,Set.of(patient));
  svc(caller).recordCriticalAttempt(caller,UUID.randomUUID(),alert,"PHONE","NO_ANSWER",null,s.now);
  try(var pool=java.util.concurrent.Executors.newFixedThreadPool(2)){
   var calls=new ArrayList<java.util.concurrent.Future<?>>();
   for(var who:List.of(caller,other))calls.add(pool.submit(()->svc(who).recordCriticalAttempt(who,UUID.randomUUID(),alert,"PHONE","LEFT_MESSAGE",null,s.now)));
   for(var f:calls)f.get(30,java.util.concurrent.TimeUnit.SECONDS);
  }
  UUID reached=UUID.randomUUID();
  svc(caller).recordCriticalAttempt(caller,reached,alert,"PHONE","REACHED",s.requester,s.now);
  assertTrue(svc(caller).recordCriticalAttempt(caller,reached,alert,"PHONE","REACHED",s.requester,s.now).replayed(),"a retry after a lost reply is the same call");
  assertEquals(4L,s.count("SELECT count(*) FROM imaging_critical_attempts WHERE alert_id=?",alert));
  assertEquals("1,2,3,4",s.str("SELECT string_agg(aggregate_revision::text,',' ORDER BY aggregate_revision) FROM clinical_outbox WHERE event_type='imaging.critical_finding_attempted' AND aggregate_id=?",alert));
  // The calls do not stand in the way of the escalation and the acknowledgement of the same alert.
  var worker=s.who(UUID.randomUUID(),Set.of(ImagingEscalationWorker.CAPABILITY));
  svc(worker).escalateOverdue(worker,s.now.plusSeconds(1801));
  svc(rq()).acknowledgeCritical(rq(),UUID.randomUUID(),alert,true,2,null,s.now.plusSeconds(1900));
  assertEquals("ACKNOWLEDGED",s.str("SELECT status FROM imaging_critical_alerts WHERE alert_id=?",alert));
 }
 /** R1399: the outbox accepts the events of the arrival questions, their review and a price request; before, each command was refused. */
 @Test void arrivalQuestionsTheirReviewAndAPriceRequestAreKept()throws Exception{
  UUID req=create(s.patient(),"SYN-1","CLEARED");
  var in=new ImagingJdbc.ArrivalScreeningInput(Map.of("q1","a1"),false,false,false,null,"REVIEW");
  svc(rg()).recordArrivalScreening(rg(),UUID.randomUUID(),req,1,in,s.now);
  var reviewer=s.who(s.reviewer,REVIEWER);
  svc(reviewer).reviewArrivalScreening(reviewer,UUID.randomUUID(),req,2,"CLEARED","SYN_REASON",s.now.plusSeconds(1));
  var maker=s.who(s.maker,CONFIG_MAKER);
  UUID price=svc(maker).requestPriceChange(maker,UUID.randomUUID(),"SYN-CT",1000L,"Synthetic reason",s.now).id();
  assertEquals("imaging.arrival_screened,imaging.arrival_screening_reviewed",
   s.str("SELECT string_agg(event_type,',' ORDER BY aggregate_revision) FROM clinical_outbox WHERE aggregate_id=? AND event_type LIKE 'imaging.arrival_%'",req));
  assertEquals(1L,s.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='imaging.price_change_requested'",price));
 }
}
