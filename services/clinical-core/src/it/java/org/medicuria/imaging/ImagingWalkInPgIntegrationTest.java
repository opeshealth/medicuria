package org.medicuria.imaging;

import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.imaging.ImagingPgSupport.*;

/** Order-flow setting (V498): a cleared imaging request reaches the radiographer and is performed without an appointment unless the hospital turned that off. Synthetic data only. */
final class ImagingWalkInPgIntegrationTest {
 private final ImagingPgSupport s=new ImagingPgSupport();
 private TrustedAccessContext rq(){return s.who(s.requester,REQUESTER);}
 private TrustedAccessContext rg(){return s.who(s.radiographer,RADIOGRAPHER);}
 private UUID create(UUID patient,String screening){return s.svc(rq()).createRequest(rq(),UUID.randomUUID(),request(patient,"CT",screening),s.now).id();}
 private void setting(long version,boolean walkIn)throws Exception{
  try(var c=admin()){s.exec(c,"INSERT INTO clinical_order_flow_settings(tenant_id,facility_id,version,command_id,lab_auto_accept,imaging_walk_in,reason_code,changed_by,changed_at) VALUES(?,?,?,gen_random_uuid(),true,?,'HOSPITAL_CHOICE',gen_random_uuid(),now())",s.tenant,s.fac,version,walkIn);}
 }
 private boolean listed(UUID req){return s.svc(rg()).list(rg(),"acquisition").stream().anyMatch(r->req.toString().equals(String.valueOf(r.get("requestId"))));}

 @Test void aClearedRequestReachesTheRadiographerAndIsPerformedWithoutAnAppointment()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));
  s.fixtures();s.activate("SCREENING_PROTOCOL","CT");
  UUID p=s.patient();
  // The fixture starts with walk-in off: the request is not on the acquisition list and cannot be performed unbooked.
  UUID booked=create(p,"CLEARED");
  assertFalse(listed(booked));
  refused("illegal_state",()->s.svc(rg()).acquire(rg(),UUID.randomUUID(),booked,acquisition("CT","1.2.3.1",s.now),1,s.now));

  // The hospital allows walk-in (the product default when no setting was ever saved).
  setting(2,true);
  UUID req=create(p,"CLEARED");
  assertTrue(listed(req));assertTrue(listed(booked));
  UUID cmd=UUID.randomUUID();
  assertFalse(s.svc(rg()).acquire(rg(),cmd,req,acquisition("CT","1.2.3.2",s.now),1,s.now).replayed());
  assertTrue(s.svc(rg()).acquire(rg(),cmd,req,acquisition("CT","1.2.3.2",s.now),1,s.now).replayed());
  assertEquals("ACQUIRED",s.str("SELECT lifecycle_state FROM imaging_requests WHERE request_id=?",req));
  assertEquals(1L,s.count("SELECT count(*) FROM imaging_acquisitions WHERE request_id=?",req));
  assertEquals(0L,s.count("SELECT count(*) FROM imaging_bookings WHERE request_id=?",req));
  assertEquals("WALK_IN",s.str("SELECT detail->>'appointmentCheck' FROM imaging_events WHERE request_id=? AND event_type='ACQUIRED'",req));
  assertFalse(listed(req));

  // Screening is not a setting: a request referred for review is neither listed nor performed until an independent reviewer approves it.
  UUID pending=create(p,"REFERRED_TO_REVIEWER");
  assertFalse(listed(pending));
  refused("screening_pending",()->s.svc(rg()).acquire(rg(),UUID.randomUUID(),pending,acquisition("CT","1.2.3.3",s.now),1,s.now));
  // The database holds the same line whatever the application does.
  try(var c=admin()){
   assertThrows(java.sql.SQLException.class,()->s.exec(c,"UPDATE imaging_requests SET lifecycle_state='ACQUIRED',version=version+1 WHERE request_id=?",pending));
   // No acquisition record: still refused for a cleared request.
   assertThrows(java.sql.SQLException.class,()->s.exec(c,"UPDATE imaging_requests SET lifecycle_state='ACQUIRED',version=version+1 WHERE request_id=?",booked));
  }
  // The requester holds no acquisition right.
  assertThrows(RuntimeException.class,()->s.svc(rq()).acquire(rq(),UUID.randomUUID(),booked,acquisition("CT","1.2.3.4",s.now),1,s.now));

  // Off again: the unbooked request leaves the list and is refused.
  setting(3,false);
  assertFalse(listed(booked));
  refused("illegal_state",()->s.svc(rg()).acquire(rg(),UUID.randomUUID(),booked,acquisition("CT","1.2.3.5",s.now),1,s.now));
  // Nor is that patient checked in: they could not be scanned afterwards. A booked one is.
  var here=new ImagingJdbc.CheckInInput(true,true,true,"NOT_NEEDED");
  refused("walk_in_not_allowed",()->s.svc(rg()).checkIn(rg(),UUID.randomUUID(),booked,1,here,s.now));
  s.svc(rg()).book(rg(),UUID.randomUUID(),booked,s.scheduling.add(p,true),1,s.now);
  s.svc(rg()).checkIn(rg(),UUID.randomUUID(),booked,2,here,s.now);

  // Walk-ins on and vetting required: the radiologist comes before the check-in, as before the scan.
  setting(4,true);
  UUID unvetted=create(p,"CLEARED");
  var k=s.who(s.checker,CONFIG_CHECKER);
  s.svc(k).changeImagingSettings(k,UUID.randomUUID(),30,null,true,"SYN_VETTING",s.now);
  refused("vetting_required",()->s.svc(rg()).checkIn(rg(),UUID.randomUUID(),unvetted,1,here,s.now));
  s.svc(k).changeImagingSettings(k,UUID.randomUUID(),30,null,false,"SYN_VETTING",s.now);
  s.svc(rg()).checkIn(rg(),UUID.randomUUID(),unvetted,1,here,s.now);
 }

 /** V1690: an order sent back to the doctor is not booked, checked in, listed or scanned before the doctor answers, also where vetting is not asked for. */
 @Test void anOrderSentBackToTheDoctorIsNotScannedUntilItIsAnswered()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));
  s.fixtures();s.activate("SCREENING_PROTOCOL","CT");setting(2,true);
  UUID p=s.patient(),req=create(p,"CLEARED");
  assertTrue(listed(req));
  var rv=s.who(s.reviewer,REVIEWER);
  s.svc(rv).vet(rv,UUID.randomUUID(),req,new ImagingJdbc.VetInput("RETURN",null,null,null,"UNCLEAR_INDICATION"),s.now);
  assertFalse(listed(req));
  refused("order_returned",()->s.svc(rg()).checkIn(rg(),UUID.randomUUID(),req,2,new ImagingJdbc.CheckInInput(true,true,true,"NOT_NEEDED"),s.now));
  refused("order_returned",()->s.svc(rg()).book(rg(),UUID.randomUUID(),req,s.scheduling.add(p,true),2,s.now));
  refused("order_returned",()->s.svc(rg()).acquire(rg(),UUID.randomUUID(),req,acquisition("CT","1.2.3.8",s.now),2,s.now));
  // The database holds the same line whatever the application does.
  try(var c=admin()){
   var e=assertThrows(java.sql.SQLException.class,()->s.exec(c,"UPDATE imaging_requests SET lifecycle_state='ACQUIRED',version=version+1 WHERE request_id=?",req));
   assertTrue(e.getMessage().contains("sent back to the doctor"),e.getMessage());
  }
  s.svc(rq()).resend(rq(),UUID.randomUUID(),req,"Synthetic answer",s.now);
  assertTrue(listed(req));
  s.svc(rg()).acquire(rg(),UUID.randomUUID(),req,acquisition("CT","1.2.3.8",s.now),3,s.now);
 }

 /** V1690: answers held for the radiologist are cleared by the review only, and a pregnancy is cleared with its reason. */
 @Test void heldSafetyAnswersAreClearedByTheReviewOnly()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));
  s.fixtures();s.activate("SCREENING_PROTOCOL","CT");setting(2,true);
  UUID p=s.patient(),req=create(p,"CLEARED");
  refused("screening_reason_required",()->ask(req,1,"Yes",null,"CLEARED"));
  ask(req,1,"Yes",null,"REVIEW");
  refused("arrival_screening_not_cleared",()->ask(req,2,"No",null,"CLEARED"));
  var rv=s.who(s.reviewer,REVIEWER);
  s.svc(rv).reviewArrivalScreening(rv,UUID.randomUUID(),req,2,"DECLINED","SYN_REASON",s.now.plusSeconds(1));
  refused("arrival_screening_not_cleared",()->ask(req,3,"No",null,"CLEARED"));
  // The database refuses the same row whatever the application does.
  try(var c=admin()){
   var e=assertThrows(java.sql.SQLException.class,()->s.exec(c,"INSERT INTO imaging_arrival_screenings (tenant_id,facility_id,screening_id,command_id,request_id,kind,outcome,recorded_by,recorded_at,authorization_ref)"
    +" VALUES (?,?,gen_random_uuid(),gen_random_uuid(),?,'ARRIVAL','CLEARED',gen_random_uuid(),now(),'SYN:AUTH:V1690')",s.tenant,s.fac,req));
   assertTrue(e.getMessage().contains("only the review clears it"),e.getMessage());
  }
  // Another patient: a written reason clears it, and an answer "does not apply" needs none.
  ask(create(p,"CLEARED"),1,"Yes","Synthetic reason","CLEARED");
  ask(create(p,"CLEARED"),1,"Not applicable",null,"CLEARED");
 }
 /** V1694: an implant is cleared for an MRI with a note, by the service and by the database; another machine, or the setting off, asks for none. */
 @Test void anImplantIsClearedForAnMriWithItsReason()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));
  s.fixtures();s.activate("SCREENING_PROTOCOL","CT");s.activate("SCREENING_PROTOCOL","MR");setting(2,true);
  UUID p=s.patient(),mri=s.svc(rq()).createRequest(rq(),UUID.randomUUID(),request(p,"MR","CLEARED"),s.now).id();
  refused("implant_reason_required",()->implant(mri,null));
  try(var c=admin()){
   var e=assertThrows(java.sql.SQLException.class,()->s.exec(c,"INSERT INTO imaging_arrival_screenings (tenant_id,facility_id,screening_id,command_id,request_id,kind,outcome,answers,allergy_contrast,allergy_drugs,allergy_latex,recorded_by,recorded_at,authorization_ref)"
    +" VALUES (?,?,gen_random_uuid(),gen_random_uuid(),?,'ARRIVAL','CLEARED','{\"IMPLANT_OR_METAL\":\"Yes\"}'::jsonb,false,false,false,gen_random_uuid(),now(),'SYN:AUTH:V1694')",s.tenant,s.fac,mri));
   assertTrue(e.getMessage().contains("cleared for MRI with a note"),e.getMessage());
  }
  implant(mri,"Synthetic reason");
  implant(create(p,"CLEARED"),null);
  var k=s.who(s.checker,CONFIG_CHECKER);
  s.svc(k).changeImagingSettings(k,UUID.randomUUID(),30,null,false,"SYN_IMPLANT",new ImagingJdbc.WorkflowRules(false,false,false,true,true,false,false,"",60,1,false),s.now);
  implant(s.svc(rq()).createRequest(rq(),UUID.randomUUID(),request(p,"MR","CLEARED"),s.now).id(),null);
 }
 /** An order left on a record that was joined to another one is refused at check-in, before anything is written. */
 @Test void anOrderOnAJoinedRecordIsNotCheckedIn()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));
  s.fixtures();s.activate("SCREENING_PROTOCOL","CT");setting(2,true);
  UUID p=s.patient(),inUse=s.patient(),req=create(p,"CLEARED");
  try(var c=admin()){s.exec(c,"SET session_replication_role=replica");s.exec(c,"UPDATE patient_master_index SET identity_status='MERGED',merged_into_patient_id=? WHERE patient_id=?",inUse,p);}
  refused("patient_merged",()->s.svc(rg()).checkIn(rg(),UUID.randomUUID(),req,1,new ImagingJdbc.CheckInInput(true,true,true,"YES",null,null),s.now));
 }
 private void implant(UUID request,String note){
  s.svc(rg()).recordArrivalScreening(rg(),UUID.randomUUID(),request,1,new ImagingJdbc.ArrivalScreeningInput(Map.of("IMPLANT_OR_METAL","Yes"),false,false,false,note,"CLEARED"),s.now);
 }
 private void ask(UUID request,int version,String pregnancy,String note,String outcome){
  s.svc(rg()).recordArrivalScreening(rg(),UUID.randomUUID(),request,version,new ImagingJdbc.ArrivalScreeningInput(Map.of("PREGNANCY",pregnancy),false,false,false,note,outcome),s.now);
 }
}
