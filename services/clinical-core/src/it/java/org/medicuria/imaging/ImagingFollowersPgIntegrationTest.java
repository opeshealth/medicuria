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

 /** The price request of imaging reaches finance with what was asked, once. */
 @Test void aPriceRequestReachesFinance()throws Exception{
  UUID id=UUID.randomUUID();var relay=new ImagingAlertRelay(m37,a->{throw new AssertionError("no patient is read");},Clock.systemUTC());
  var event=new ClinicalOutboxDispatcher.Event(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),"imaging",id,1,ImagingAlertRelay.PRICE,1,UUID.randomUUID(),
   "{\"priceRequestId\":\""+id+"\",\"chargeCode\":\"SYN-CT\",\"proposedMinor\":25000,\"reason\":\"Synthetic reason\",\"requestedBy\":\""+id+"\"}",1);
  relay.publish(event);relay.publish(event);
  assertEquals(List.of("role:IMAGING_PRICE_REVIEWER"),List.copyOf(told.values()),"a retry is the same message");
  String body=String.valueOf(ImagingAlertRelay.message(event.eventId(),ImagingAlertRelay.PRICE,Map.of("chargeCode","SYN-CT","proposedMinor",25000L,"reason","Synthetic reason")).get("body"));
  assertTrue(body.contains("SYN-CT")&&body.contains("25000")&&body.contains("Synthetic reason"),body);
 }
}
