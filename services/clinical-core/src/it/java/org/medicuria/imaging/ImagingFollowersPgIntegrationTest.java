package org.medicuria.imaging;

import java.sql.Connection;
import java.time.Clock;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.safety.ServiceReader;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** After a handover the report and the critical finding reach the doctor now responsible, also without a bed, and the doctor who asked; one message each. M37 is a double. */
final class ImagingFollowersPgIntegrationTest {
 private final ImagingPgSupport s=new ImagingPgSupport();
 private final Map<Object,Object> told=new LinkedHashMap<>();private int posts;private boolean loseAnswer;
 private final ServiceReader m37=new ServiceReader(){
  @Override public Optional<Object> get(TrustedAccessContext a,String path){throw new AssertionError("the relay never reads");}
  @Override public Reply post(TrustedAccessContext a,String path,Map<String,Object> body){
   posts++;told.putIfAbsent(body.get("commandId"),body.get("recipientRef"));
   if(loseAnswer&&posts==2)throw new IllegalStateException("the answer was lost");
   return new Reply(201,Map.of("id",UUID.randomUUID().toString(),"module","M37","recordType","MESSAGE","facility",a.facilityId().toString()));
  }
 };

 @Test void theNewDoctorAndTheDoctorWhoAskedGetOneMessageEachAlsoAfterARetry()throws Exception{
  Assumptions.assumeTrue("1".equals(ImagingPgSupport.env("MEDICURIA_CC_PG_TEST")));
  s.fixtures();s.seedConfiguration("DX");
  UUID patient=s.patient(),first=UUID.randomUUID(),now=UUID.randomUUID();
  var asks=s.who(s.requester,ImagingPgSupport.REQUESTER);
  UUID request=s.svc(asks).createRequest(asks,UUID.randomUUID(),ImagingPgSupport.request(patient,"DX","CLEARED"),s.now).id();
  UUID visit=UUID.fromString(s.str("SELECT encounter_id::text FROM imaging_requests WHERE request_id=?",request));
  try(Connection c=ImagingPgSupport.admin()){
   s.exec(c,"INSERT INTO medicuria_longitudinal_cases_quarantine(tenant_id,facility_id,patient_id,encounter_id,revision,key_id,encrypted_snapshot,audit_head) VALUES(?,?,?,?,0,'test-key',?,?)",s.tenant,s.fac,patient,visit,new byte[32],"0".repeat(64));
   s.exec(c,"INSERT INTO encounter_worklist_index(tenant_id,facility_id,patient_id,encounter_id,stage,revision,updated_at,responsible_clinician) VALUES(?,?,?,?,'ACTIVE',1,now(),?)",s.tenant,s.fac,patient,visit,first);
   // the visit is handed over after the request; no bed is held
   s.exec(c,"UPDATE encounter_worklist_index SET responsible_clinician=? WHERE tenant_id=? AND encounter_id=?",now,s.tenant,visit);
  }
  var relay=new ImagingAlertRelay(m37,s::scoped,Clock.systemUTC());
  for(String type:List.of(ImagingAlertRelay.VERIFIED,ImagingAlertRelay.AMENDED,ImagingAlertRelay.FINDING)){
   told.clear();posts=0;loseAnswer=true;
   var event=new ClinicalOutboxDispatcher.Event(s.tenant,s.fac,UUID.randomUUID(),"imaging",request,1,type,1,UUID.randomUUID(),
    "{\"requestId\":\""+request+"\",\"reportVersionId\":\""+UUID.randomUUID()+"\",\"patientId\":\""+patient+"\",\"requestingClinicianId\":\""+s.requester+"\"}",1);
   assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->relay.publish(event),type);
   loseAnswer=false;relay.publish(event);
   assertEquals(List.of(s.requester.toString(),now.toString()),List.copyOf(told.values()),type+": two people, one message each");
   assertEquals(4,posts,"the retry repeats the same two commands");
  }
  // A critical report sent back: both doctors, one message each; a report that was not critical, or an event from before the field, tells nobody.
  for(String critical:List.of(",\"criticalFinding\":true",",\"criticalFinding\":false","")){
   told.clear();
   relay.publish(new ClinicalOutboxDispatcher.Event(s.tenant,s.fac,UUID.randomUUID(),"imaging",request,2,ImagingAlertRelay.WITHDRAWN,1,UUID.randomUUID(),
    "{\"requestId\":\""+request+"\",\"reportVersionId\":\""+UUID.randomUUID()+"\",\"patientId\":\""+patient+"\",\"requestingClinicianId\":\""+s.requester+"\""+critical+"}",1));
   assertEquals(critical.contains("true")?List.of(s.requester.toString(),now.toString()):List.of(),List.copyOf(told.values()),critical);
  }
  // Imaging sends the request back: the doctor who asked and the doctor who answers for the patient now, one message each; an approval tells nobody.
  var checks=s.who(UUID.randomUUID(),ImagingPgSupport.REVIEWER);
  s.svc(checks).vet(checks,UUID.randomUUID(),request,new ImagingJdbc.VetInput("RETURN",null,null,null,"UNCLEAR_INDICATION"),java.time.Instant.now());
  for(var back:Map.of(ImagingAlertRelay.RETURNED,"\"reasonCode\":\"UNCLEAR_INDICATION\"",ImagingAlertRelay.REVIEWED,"\"decision\":\"DECLINED\"").entrySet()){
   told.clear();posts=0;loseAnswer=true;
   var event=new ClinicalOutboxDispatcher.Event(s.tenant,s.fac,UUID.randomUUID(),"imaging",request,2,back.getKey(),1,UUID.randomUUID(),"{\"requestId\":\""+request+"\","+back.getValue()+"}",1);
   assertThrows(ClinicalOutboxDispatcher.Unavailable.class,()->relay.publish(event),back.getKey());
   loseAnswer=false;relay.publish(event);
   assertEquals(List.of(s.requester.toString(),now.toString()),List.copyOf(told.values()),back.getKey());
  }
  told.clear();
  relay.publish(new ClinicalOutboxDispatcher.Event(s.tenant,s.fac,UUID.randomUUID(),"imaging",request,3,ImagingAlertRelay.REVIEWED,1,UUID.randomUUID(),"{\"requestId\":\""+request+"\",\"decision\":\"CLEARED\"}",1));
  assertTrue(told.isEmpty());
 }

 /** V1535: a scan without a report is told once, after the time of the setting; a report sent meanwhile, or the setting 0, tells nobody. */
 @Test void aScanWithoutAReportIsToldOnce()throws Exception{
  Assumptions.assumeTrue("1".equals(ImagingPgSupport.env("MEDICURIA_CC_PG_TEST")));
  s.fixtures();s.seedConfiguration("DX");
  UUID request=s.acquiredRequest("DX",s.patient());
  var sweep=s.who(UUID.randomUUID(),Set.of(ImagingEscalationWorker.CAPABILITY));
  String count="SELECT count(*)::text FROM clinical_outbox WHERE event_type='imaging.images_unreported' AND aggregate_id=?";
  s.svc(sweep).tellUnreported(sweep,s.now.plusSeconds(59*60));assertEquals("0",s.str(count,request),"not before the time of the setting");
  s.svc(sweep).tellUnreported(sweep,s.now.plusSeconds(61*60));s.svc(sweep).tellUnreported(sweep,s.now.plusSeconds(62*60));
  assertEquals("1",s.str(count,request),"told once");
  var event=new ClinicalOutboxDispatcher.Event(s.tenant,s.fac,UUID.randomUUID(),"imaging",request,1,ImagingAlertRelay.UNREPORTED,1,UUID.randomUUID(),s.str("SELECT payload::text FROM clinical_outbox WHERE event_type='imaging.images_unreported' AND aggregate_id=?",request),1);
  new ImagingAlertRelay(m37,s::scoped,Clock.systemUTC()).publish(event);
  assertEquals(List.of(s.requester.toString()),List.copyOf(told.values()));
  UUID other=s.acquiredRequest("DX",s.patient());
  var admin=s.who(s.checker,ImagingPgSupport.CONFIG_CHECKER);
  s.svc(admin).changeImagingSettings(admin,UUID.randomUUID(),30,null,false,"SYN_NO_MESSAGE",new ImagingJdbc.WorkflowRules(false,false,false,true,true,false,false,"",0),s.now);
  s.svc(sweep).tellUnreported(sweep,s.now.plusSeconds(90*60));assertEquals("0",s.str(count,other),"switched off");
  // V1620: two days after the scan the default (one day) leaves it alone; three days still tell it.
  s.svc(admin).changeImagingSettings(admin,UUID.randomUUID(),30,null,false,"SYN_ONE_DAY",new ImagingJdbc.WorkflowRules(false,false,false,true,true,false,false,"",60),s.now);
  s.svc(sweep).tellUnreported(sweep,s.now.plusSeconds(48*3600));assertEquals("0",s.str(count,other),"older than a day");
  s.svc(admin).changeImagingSettings(admin,UUID.randomUUID(),30,null,false,"SYN_THREE_DAYS",new ImagingJdbc.WorkflowRules(false,false,false,true,true,false,false,"",60,3),s.now);
  assertEquals(3,s.svc(admin).imagingSettingsView(admin).get("unreportedLookBackDays"));
  s.svc(sweep).tellUnreported(sweep,s.now.plusSeconds(48*3600));assertEquals("1",s.str(count,other),"within three days");
 }

 /** The price request of imaging reaches finance with what was asked, once, also when the reason was pasted with a tab. One from long before the first start is not announced;
  * one that was tried before is, however long the messages did not answer. */
 @Test void aPriceRequestReachesFinance()throws Exception{
  String body=String.valueOf(ImagingAlertRelay.message(UUID.randomUUID(),ImagingAlertRelay.PRICE,Map.of("chargeCode","SYN-CT","proposedMinor",25000L,"reason","Synthetic\treason\nnew line")).get("body"));
  assertTrue(body.contains("SYN-CT")&&body.contains("25000")&&body.endsWith("Synthetic reason new line"),body);
  assertTrue(body.chars().noneMatch(c->c<32),"M37 refuses control characters");
  Assumptions.assumeTrue("1".equals(ImagingPgSupport.env("MEDICURIA_CC_PG_TEST")));
  s.fixtures();
  var asks=s.who(s.maker,ImagingPgSupport.CONFIG_MAKER);var relay=new ImagingAlertRelay(m37,s::scoped,Clock.systemUTC());
  UUID today=s.svc(asks).requestPriceChange(asks,UUID.randomUUID(),"SYN-CT",25000L,"Synthetic\treason",java.time.Instant.now()).id(),
   old=s.svc(asks).requestPriceChange(asks,UUID.randomUUID(),"SYN-MR",26000L,"Synthetic old reason",java.time.Instant.now().minus(java.time.Duration.ofDays(3))).id();
  relay.publish(price(today,1));relay.publish(price(today,1));
  assertEquals(List.of("role:IMAGING_PRICE_REVIEWER"),List.copyOf(told.values()),"a retry is the same message");
  relay.publish(price(old,1));assertEquals(1,told.size(),"old at the first start: not announced");
  relay.publish(price(old,2));assertEquals(2,told.size(),"tried before: still told");
 }
 private final Map<UUID,UUID> events=new HashMap<>();
 /** The event the service wrote, read back from the outbox. */
 private ClinicalOutboxDispatcher.Event price(UUID id,int attempt)throws Exception{
  return new ClinicalOutboxDispatcher.Event(s.tenant,s.fac,events.computeIfAbsent(id,k->UUID.randomUUID()),"imaging",id,1,ImagingAlertRelay.PRICE,1,UUID.randomUUID(),
   s.str("SELECT payload::text FROM clinical_outbox WHERE aggregate_id=? AND event_type='"+ImagingAlertRelay.PRICE+"'",id),attempt);
 }
}
