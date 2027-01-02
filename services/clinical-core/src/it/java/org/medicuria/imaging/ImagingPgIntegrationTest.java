package org.medicuria.imaging;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.imaging.ImagingPorts.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.ServicePayment;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.imaging.ImagingPgSupport.*;

/**
 * M12 imaging workflow (V100-V104 + R100-R104) on a REAL PostgreSQL 18.6 as the restricted NON-OWNER NOBYPASSRLS runtime role.
 * Covers: empty configuration refuses, maker-checker configuration, the five-state lifecycle with amendment and cancellation history, screening referral, the M02 booking link and
 * its double-booking race, concurrency on verification, replay, crash atomicity, scope isolation (IDOR) and outbox payloads that carry identifiers only. Synthetic data only.
 */
final class ImagingPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private final ImagingPgSupport s=new ImagingPgSupport();

 private TrustedAccessContext rq(){return s.who(s.requester,REQUESTER);}
 private TrustedAccessContext rg(){return s.who(s.radiographer,RADIOGRAPHER);}
 private TrustedAccessContext rl(){return s.who(s.radiologist,RADIOLOGIST);}
 private TrustedAccessContext rl2(){return s.who(s.radiologist2,RADIOLOGIST);}
 private TrustedAccessContext rv(){return s.who(s.reviewer,REVIEWER);}
 private UUID create(UUID patient,String modality,String screening){return s.svc(rq()).createRequest(rq(),UUID.randomUUID(),request(patient,modality,screening),s.now).id();}
 private UUID book(UUID req,UUID patient,int version){UUID appt=s.scheduling.add(patient,true);return s.svc(rg()).book(rg(),UUID.randomUUID(),req,appt,version,s.now).id();}
 private String events(UUID req)throws Exception{return s.str("SELECT string_agg(event_type,',' ORDER BY seq) FROM imaging_events WHERE request_id=?",req);}

 @Test void emptyGovernedConfigurationMakesTheModuleRefuseToAct()throws Exception{
  ready();s.fixtures();UUID p=s.patient();
  refused("screening_protocol_not_configured",()->create(p,"CT","CLEARED"));
  assertEquals(0L,s.count("SELECT count(*) FROM imaging_requests WHERE tenant_id=?",s.tenant));
  assertEquals(0L,s.count("SELECT count(*) FROM imaging_config_items WHERE tenant_id=?",s.tenant),"nothing is shipped as a default");
  s.activate("SCREENING_PROTOCOL","CT");
  refused("screening_protocol_not_configured",()->create(p,"MR","CLEARED"));
  UUID req=create(p,"CT","CLEARED");
  book(req,p,1);
  s.svc(rg()).acquire(rg(),UUID.randomUUID(),req,acquisition("CT","1.2.3.4.5",s.now),2,s.now);
  refused("report_template_not_configured",()->s.svc(rl()).draftReport(rl(),UUID.randomUUID(),req,report(false),null,null,s.now));
  assertEquals(0L,s.count("SELECT count(*) FROM imaging_report_versions WHERE request_id=?",req));
  var list=s.svc(rq()).listConfig(rq(),"REPORT_TEMPLATE");assertTrue(list.isEmpty());
 }

 @Test void configurationIsMakerCheckerVersionedAndImmutable()throws Exception{
  ready();s.fixtures();var m=s.who(s.maker,CONFIG_MAKER);var k=s.who(s.checker,CONFIG_CHECKER);
  UUID cmd=UUID.randomUUID();var content=new LinkedHashMap<String,Object>(Map.of("synthetic","fixture-only"));
  var d1=s.svc(m).draftConfig(m,cmd,"SCREENING_PROTOCOL","CT",content,s.now);assertFalse(d1.replayed());
  assertTrue(s.svc(m).draftConfig(m,cmd,"SCREENING_PROTOCOL","CT",content,s.now).replayed());
  refused("command_id_reused",()->s.svc(m).draftConfig(m,cmd,"SCREENING_PROTOCOL","MR",content,s.now));
  refused("permission_denied",()->s.svc(k).draftConfig(k,UUID.randomUUID(),"SCREENING_PROTOCOL","CT",content,s.now));
  refused("permission_denied",()->s.svc(m).approveConfig(m,d1.id(),s.now));
  var both=s.who(s.maker,Set.of("imaging:config-draft","imaging:config-approve","imaging:read"));
  refused("separation_of_duties",()->s.svc(both).approveConfig(both,d1.id(),s.now));
  assertEquals("DRAFT",s.str("SELECT status FROM imaging_config_items WHERE config_id=?",d1.id()));
  refused("invalid_configuration",()->s.svc(m).draftConfig(m,UUID.randomUUID(),"MADE_UP","CT",content,s.now));
  refused("invalid_configuration",()->s.svc(m).draftConfig(m,UUID.randomUUID(),"SCREENING_PROTOCOL","CT",new LinkedHashMap<>(),s.now));
  s.svc(k).approveConfig(k,d1.id(),s.now);
  assertTrue(s.svc(k).approveConfig(k,d1.id(),s.now).replayed());
  assertEquals("ACTIVE",s.str("SELECT status FROM imaging_config_items WHERE config_id=?",d1.id()));
  assertEquals(32,Integer.parseInt(s.str("SELECT octet_length(content_digest)::text FROM imaging_config_items WHERE config_id=?",d1.id())));
  var d2=s.svc(m).draftConfig(m,UUID.randomUUID(),"SCREENING_PROTOCOL","CT",new LinkedHashMap<>(Map.of("synthetic","fixture-v2")),s.now);
  assertEquals("2",s.str("SELECT version::text FROM imaging_config_items WHERE config_id=?",d2.id()));
  s.svc(k).approveConfig(k,d2.id(),s.now);
  assertEquals("RETIRED",s.str("SELECT status FROM imaging_config_items WHERE config_id=?",d1.id()));
  assertEquals(1L,s.count("SELECT count(*) FROM imaging_config_items WHERE config_kind='SCREENING_PROTOCOL' AND config_key='CT' AND status='ACTIVE' AND tenant_id=?",s.tenant));
  try(Connection c=ImagingPgSupport.admin()){
   assertThrows(SQLException.class,()->s.exec(c,"UPDATE imaging_config_items SET content='{\"x\":1}'::jsonb WHERE config_id=?",d2.id()),"content of a version is immutable even for the owner");
   assertThrows(SQLException.class,()->s.exec(c,"DELETE FROM imaging_config_items WHERE config_id=?",d2.id()));
   assertThrows(SQLException.class,()->s.exec(c,"UPDATE imaging_config_items SET status='ACTIVE' WHERE config_id=?",d1.id()),"a retired version is final");
  }
  s.svc(k).retireConfig(k,d2.id(),s.now);
  assertEquals(0L,s.count("SELECT count(*) FROM imaging_config_items WHERE status='ACTIVE' AND tenant_id=?",s.tenant));
  assertEquals("m12.config.propose "+s.maker+",m12.config.approve "+s.checker,s.str("SELECT string_agg(operation||' '||actor_id,',' ORDER BY audit_seq) FROM safety_command_audit WHERE command_id=?",cmd),"each step is audited once, a retry and a refusal add nothing");
  assertEquals(1L,s.count("SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND actor_id=? AND operation='m12.config.retire'",s.tenant,s.checker));
 }

 /** The hospital's own choice for one rule, in one facility: two administrators, because switching off a second-person rule takes both. */
 private void onePersonAllowed(UUID facility,String rule)throws Exception{
  for(var admin:List.of(s.who(s.tenant,facility,UUID.randomUUID(),Set.of("clinical:workflow_rules")),s.who(s.tenant,facility,UUID.randomUUID(),Set.of("clinical:workflow_rules"))))try(Connection c=s.scoped(admin).open()){
   org.medicuria.workflowrules.WorkflowRules.change(c,admin,UUID.randomUUID(),rule,null,false,"STAFFING",s.now);c.commit();}
 }

 /** Rule imaging.lists_second_person (V1541): on until the hospital chooses; off, one person drafts and approves a list. The archive connection keeps two people. */
 @Test void onePersonMayApproveAListOnlyWhenTheHospitalAllowsIt()throws Exception{
  ready();s.fixtures();var me=s.who(s.maker,Set.of("imaging:config-draft","imaging:config-approve","imaging:read"));
  UUID id=s.svc(me).draftConfig(me,UUID.randomUUID(),"REPORT_TEMPLATE","CT",new LinkedHashMap<>(Map.of("synthetic","fixture-only")),s.now).id();
  UUID archive=s.svc(me).draftConfig(me,UUID.randomUUID(),"PACS_CONNECTION","default",new LinkedHashMap<>(Map.of("launchSeconds",60L)),s.now).id();
  String forged="UPDATE imaging_config_items SET status='ACTIVE',approved_by=drafted_by,approved_at=now(),approve_authorization_ref='SYNTH-AUTH-REF-0001',single_person_allowed=true WHERE config_id=?";
  // While the rule is on the database refuses it too, even when the writer claims the stamp.
  try(Connection c=ImagingPgSupport.admin()){assertTrue(assertThrows(SQLException.class,()->s.exec(c,forged,id)).getMessage().contains("maker-checker"));}
  // The choice of another facility changes nothing here.
  onePersonAllowed(s.fac2,"imaging.lists_second_person");
  refused("separation_of_duties",()->s.svc(me).approveConfig(me,id,s.now));
  onePersonAllowed(s.fac,"imaging.lists_second_person");
  s.svc(me).approveConfig(me,id,s.now);
  assertEquals("ACTIVE true",s.str("SELECT status||' '||single_person_allowed FROM imaging_config_items WHERE config_id=?",id));
  assertEquals(1L,s.count("SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND actor_id=? AND operation='m12.config.one_person'",s.tenant,s.maker));
  refused("separation_of_duties",()->s.svc(me).approveConfig(me,archive,s.now));
  try(Connection c=ImagingPgSupport.admin()){assertTrue(assertThrows(SQLException.class,()->s.exec(c,forged,archive)).getMessage().contains("maker-checker"));}
 }

 @Test void fiveStateLifecycleWithVerifiedReportAndHashChainedHistory()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();
  UUID cmd=UUID.randomUUID();var first=s.svc(rq()).createRequest(rq(),cmd,request(p,"CT","CLEARED"),s.now);
  assertFalse(first.replayed());
  assertTrue(s.svc(rq()).createRequest(rq(),cmd,request(p,"CT","CLEARED"),s.now).replayed());
  UUID stranger=s.patient();
  refused("command_id_reused",()->s.svc(rq()).createRequest(rq(),cmd,request(stranger,"CT","CLEARED"),s.now));
  UUID req=first.id();
  assertTrue(s.str("SELECT accession_number FROM imaging_requests WHERE request_id=?",req).matches("^[0-9]{12}$"));
  assertEquals("REQUESTED",s.str("SELECT lifecycle_state FROM imaging_requests WHERE request_id=?",req));
  refused("illegal_state",()->s.svc(rg()).acquire(rg(),UUID.randomUUID(),req,acquisition("CT","1.2.3",s.now),1,s.now));
  refused("stale_version",()->s.svc(rg()).book(rg(),UUID.randomUUID(),req,s.scheduling.add(p,true),9,s.now));
  UUID bookCmd=UUID.randomUUID();UUID appt=s.scheduling.add(p,true);
  var booked=s.svc(rg()).book(rg(),bookCmd,req,appt,1,s.now);
  assertTrue(s.svc(rg()).book(rg(),bookCmd,req,appt,1,s.now).replayed(),"replay after the version moved on");
  assertEquals("SCHEDULED",s.str("SELECT lifecycle_state FROM imaging_requests WHERE request_id=?",req));
  UUID acqCmd=UUID.randomUUID();
  s.svc(rg()).acquire(rg(),acqCmd,req,acquisition("CT","1.2.826.0.1.3680043.10.1",s.now),2,s.now);
  assertTrue(s.svc(rg()).acquire(rg(),acqCmd,req,acquisition("CT","1.2.826.0.1.3680043.10.1",s.now),2,s.now).replayed());
  assertEquals("ACQUIRED",s.str("SELECT lifecycle_state FROM imaging_requests WHERE request_id=?",req));
  UUID v1=s.svc(rl()).draftReport(rl(),UUID.randomUUID(),req,report(false),null,null,s.now).id();
  refused("permission_denied",()->s.svc(rl2()).editDraft(rl2(),UUID.randomUUID(),v1,report(false),1,s.now));
  s.svc(rl()).editDraft(rl(),UUID.randomUUID(),v1,new ImagingJdbc.ReportInput("Synthetic findings v2","Synthetic impression","c",false,null),1,s.now);
  UUID subCmd=UUID.randomUUID();
  s.svc(rl()).submitReport(rl(),subCmd,v1,2,s.now);
  assertTrue(s.svc(rl()).submitReport(rl(),subCmd,v1,2,s.now).replayed());
  assertEquals("REPORTED",s.str("SELECT lifecycle_state FROM imaging_requests WHERE request_id=?",req));
  // V1219: a second person is asked for only where the hospital switched the rule on.
  try(Connection on=ImagingPgSupport.admin()){s.exec(on,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'imaging.report_second_reader',1,gen_random_uuid(),true,'HOSPITAL_POLICY',gen_random_uuid(),now())",s.tenant,s.fac);}
  refused("separation_of_duties",()->s.svc(rl()).verifyReport(rl(),UUID.randomUUID(),v1,3,s.now));
  refused("stale_version",()->s.svc(rl2()).verifyReport(rl2(),UUID.randomUUID(),v1,1,s.now));
  UUID verCmd=UUID.randomUUID();
  s.svc(rl2()).verifyReport(rl2(),verCmd,v1,3,s.now);
  assertTrue(s.svc(rl2()).verifyReport(rl2(),verCmd,v1,3,s.now).replayed());
  assertEquals("VERIFIED",s.str("SELECT lifecycle_state FROM imaging_requests WHERE request_id=?",req));
  assertEquals(s.radiologist2.toString(),s.str("SELECT verified_by::text FROM imaging_report_versions WHERE version_id=?",v1));
  assertEquals("REQUESTED,BOOKED,ACQUIRED,REPORT_DRAFTED,REPORT_EDITED,REPORT_SUBMITTED,REPORT_VERIFIED",events(req));
  assertEquals(0L,s.count("SELECT count(*) FROM imaging_events WHERE request_id=? AND authorization_ref<>?",req,REF),"the authorization reference is on every ledger row");
  assertEquals(REF,s.str("SELECT authorization_ref FROM imaging_requests WHERE request_id=?",req));
  // nothing but identifiers in events: no findings text, no study bytes
  assertEquals(5L,s.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='imaging' AND payload->>'requestId'=?",req.toString()));
  assertEquals(0L,s.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='imaging' AND payload::text ILIKE '%findings%'"));
  assertEquals(0L,s.count("SELECT count(*) FROM imaging_events WHERE request_id=? AND detail::text ILIKE '%Synthetic findings%'",req));
  // the ledger is a chain: recompute every digest
  assertEquals(0L,s.count("""
   WITH RECURSIVE c AS (
     SELECT e.*, sha256(convert_to(concat_ws('|',e.tenant_id,e.facility_id,e.event_id,e.request_id,e.seq,COALESCE(e.command_id::text,''),e.event_type,e.actor_id,e.authorization_ref,
       to_char(e.occurred_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US'),e.detail::text),'UTF8')) AS expected
     FROM imaging_events e WHERE e.request_id=? AND e.seq=1
     UNION ALL
     SELECT n.*, sha256(n.prev_digest || convert_to(concat_ws('|',n.tenant_id,n.facility_id,n.event_id,n.request_id,n.seq,COALESCE(n.command_id::text,''),n.event_type,n.actor_id,n.authorization_ref,
       to_char(n.occurred_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US'),n.detail::text),'UTF8'))
     FROM imaging_events n JOIN c ON n.request_id=c.request_id AND n.seq=c.seq+1 AND n.prev_digest=c.digest)
   SELECT count(*) FROM c WHERE digest<>expected""",req));
  assertEquals(7L,s.count("SELECT count(*) FROM imaging_events WHERE request_id=?",req));
  var d=s.svc(rq()).detail(rq(),req);
  assertEquals("VERIFIED",d.get("lifecycleState"));assertEquals(7,((List<?>)d.get("events")).size());
 }

 private int version(UUID req){try{return Integer.parseInt(s.str("SELECT version::text FROM imaging_requests WHERE request_id=?",req));}catch(Exception e){throw new AssertionError(e);}}
 @Test void amendmentPreservesTheVerifiedReportAndIsVerifiedByADifferentPerson()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();UUID req=s.acquiredRequest("CT",p);
  UUID v1=s.svc(rl()).draftReport(rl(),UUID.randomUUID(),req,report(false),null,null,s.now).id();
  refused("report_already_open",()->s.svc(rl()).draftReport(rl(),UUID.randomUUID(),req,report(false),null,null,s.now));
  s.svc(rl()).submitReport(rl(),UUID.randomUUID(),v1,1,s.now);
  // returned for correction: the returned version stays, a new original is drafted
  s.svc(rl2()).returnReport(rl2(),UUID.randomUUID(),v1,"SYN_CLARIFY",2,s.now);
  assertEquals("RETURNED",s.str("SELECT status FROM imaging_report_versions WHERE version_id=?",v1));
  refused("report_already_decided",()->s.svc(rl2()).verifyReport(rl2(),UUID.randomUUID(),v1,2,s.now));
  UUID v2=s.svc(rl()).draftReport(rl(),UUID.randomUUID(),req,new ImagingJdbc.ReportInput("Synthetic findings corrected","Synthetic impression","c",false,null),null,null,s.now).id();
  s.svc(rl()).submitReport(rl(),UUID.randomUUID(),v2,1,s.now);s.svc(rl2()).verifyReport(rl2(),UUID.randomUUID(),v2,2,s.now);
  assertEquals("VERIFIED",s.str("SELECT lifecycle_state FROM imaging_requests WHERE request_id=?",req));
  refused("invalid_report",()->s.svc(rl()).draftReport(rl(),UUID.randomUUID(),req,report(false),v2,null,s.now));
  refused("constraint_violation",()->s.svc(rl()).draftReport(rl(),UUID.randomUUID(),req,report(false),UUID.randomUUID(),"SYN_FIX",s.now));
  UUID a1=s.svc(rl()).draftReport(rl(),UUID.randomUUID(),req,new ImagingJdbc.ReportInput("Synthetic amended findings","Synthetic amended impression","c",false,null),v2,"SYN_ADDENDUM",s.now).id();
  assertEquals("AMENDMENT",s.str("SELECT kind FROM imaging_report_versions WHERE version_id=?",a1));
  s.svc(rl()).submitReport(rl(),UUID.randomUUID(),a1,1,s.now);
  // V1219: a second person is asked for only where the hospital switched the rule on.
  try(Connection on=ImagingPgSupport.admin()){s.exec(on,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'imaging.report_second_reader',1,gen_random_uuid(),true,'HOSPITAL_POLICY',gen_random_uuid(),now())",s.tenant,s.fac);}
  refused("separation_of_duties",()->s.svc(rl()).verifyReport(rl(),UUID.randomUUID(),a1,2,s.now));
  // V1692: the patient took version 2 before the correction. The same version is not given out twice.
  var give=new ImagingJdbc.ReleaseInput("ORDERING_DOCTOR_AND_PATIENT","Synthetic Collector",true);
  s.svc(rl2()).release(rl2(),UUID.randomUUID(),req,version(req),give,s.now);
  refused("already_released",()->s.svc(rl2()).release(rl2(),UUID.randomUUID(),req,version(req),give,s.now));
  s.svc(rl2()).verifyReport(rl2(),UUID.randomUUID(),a1,2,s.now);
  assertEquals("true",s.str("SELECT payload->>'patientHoldsOlderReport' FROM clinical_outbox WHERE event_type='imaging.report_amended' AND payload->>'requestId'=?",req.toString()),"the doctor is told with the correction");
  var held=s.svc(rl2()).detail(rl2(),req);
  assertEquals("2",String.valueOf(held.get("patientReportVersion")));assertEquals("3",String.valueOf(held.get("currentReportVersion")));
  try(Connection on=ImagingPgSupport.admin()){
   var e=assertThrows(java.sql.SQLException.class,()->s.exec(on,"INSERT INTO imaging_report_handovers(tenant_id,facility_id,handover_id,command_id,request_id,version_id,version_no,released_to_code,identity_checked,handed_by,handed_at,authorization_ref) VALUES(?,?,gen_random_uuid(),gen_random_uuid(),?,?,2,'ORDERING_DOCTOR',true,gen_random_uuid(),now(),'SYN:AUTH:V1692')",s.tenant,s.fac,req,v2));
   assertTrue(e.getMessage().contains("only the verified report in force"),e.getMessage());}
  UUID again=UUID.randomUUID();int at=version(req);
  s.svc(rl2()).release(rl2(),again,req,at,give,s.now);assertTrue(s.svc(rl2()).release(rl2(),again,req,at,give,s.now).replayed());
  var now=s.svc(rl2()).detail(rl2(),req);
  assertEquals("3",String.valueOf(now.get("patientReportVersion")));assertEquals(2,((List<?>)now.get("handovers")).size(),"both handovers stay");
  assertEquals("VERIFIED",s.str("SELECT status FROM imaging_report_versions WHERE version_id=?",v2));
  assertEquals("Synthetic findings corrected",s.str("SELECT findings FROM imaging_report_versions WHERE version_id=?",v2),"the verified original is untouched");
  assertEquals("VERIFIED",s.str("SELECT lifecycle_state FROM imaging_requests WHERE request_id=?",req));
  assertEquals(1L,s.count("SELECT count(*) FROM clinical_outbox WHERE event_type='imaging.report_amended' AND payload->>'requestId'=?",req.toString()));
  assertEquals(3L,s.count("SELECT count(*) FROM imaging_report_versions WHERE request_id=?",req),"full version history kept");
 }

 @Test void criticalFindingsAreEscalatedThroughTheOutboxWithIdentifiersOnly()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();UUID req=s.acquiredRequest("CT",p);
  UUID defn=s.activate("CRITICAL_FINDING_DEFINITION","SYN-DEF-1");
  var bad=new ImagingJdbc.ReportInput("Synthetic findings","Synthetic impression","c",true,UUID.randomUUID());
  refused("configuration_not_active",()->s.svc(rl()).draftReport(rl(),UUID.randomUUID(),req,bad,null,null,s.now));
  refused("invalid_report",()->s.svc(rl()).draftReport(rl(),UUID.randomUUID(),req,new ImagingJdbc.ReportInput("f","i","c",false,defn),null,null,s.now));
  UUID v=s.svc(rl()).draftReport(rl(),UUID.randomUUID(),req,new ImagingJdbc.ReportInput("Synthetic findings","Synthetic impression","c",true,defn),null,null,s.now).id();
  assertEquals(0L,s.count("SELECT count(*) FROM clinical_outbox WHERE event_type='imaging.critical_finding' AND payload->>'requestId'=?",req.toString()),"nothing before submission");
  s.svc(rl()).submitReport(rl(),UUID.randomUUID(),v,1,s.now);
  assertEquals(1L,s.count("SELECT count(*) FROM clinical_outbox WHERE event_type='imaging.critical_finding' AND payload->>'requestId'=? AND payload->>'definitionId'=?",req.toString(),defn.toString()));
  assertEquals(0L,s.count("SELECT count(*) FROM clinical_outbox WHERE event_type='imaging.critical_finding' AND (payload::text ILIKE '%Synthetic findings%' OR payload::text ILIKE '%impression%')"));
  assertTrue(events(req).contains("CRITICAL_FINDING_FLAGGED"));
  // an unflagged report raises no critical event
  UUID req2=s.acquiredRequest("CT",p);UUID v2=s.svc(rl()).draftReport(rl(),UUID.randomUUID(),req2,report(false),null,null,s.now).id();
  s.svc(rl()).submitReport(rl(),UUID.randomUUID(),v2,1,s.now);
  assertEquals(0L,s.count("SELECT count(*) FROM clinical_outbox WHERE event_type='imaging.critical_finding' AND payload->>'requestId'=?",req2.toString()));
 }

 /** A critical report sent back, then a report that is not critical: the first finding says so, stays open, and the doctors can be told. */
 @Test void aCriticalFindingSentBackSaysThatItWasReplaced()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID req=s.acquiredRequest("CT",s.patient());
  UUID v1=s.svc(rl()).draftReport(rl(),UUID.randomUUID(),req,report(true),null,null,s.now).id();
  s.svc(rl()).submitReport(rl(),UUID.randomUUID(),v1,1,s.now);
  assertEquals("STANDS|null",finding(req,v1));
  s.svc(rl2()).returnReport(rl2(),UUID.randomUUID(),v1,"SYN_CLARIFY",2,s.now);
  assertEquals("RETURNED|null",finding(req,v1));
  assertEquals(1L,s.count("SELECT count(*) FROM clinical_outbox WHERE event_type='imaging.report_returned' AND payload->>'reportVersionId'=? AND payload->>'criticalFinding'='true' AND payload->>'requestingClinicianId'=? AND payload->>'patientId' IS NOT NULL",v1.toString(),s.requester.toString()));
  UUID v2=s.svc(rl()).draftReport(rl(),UUID.randomUUID(),req,report(false),null,null,s.now).id();
  assertEquals("RETURNED|null",finding(req,v1),"a draft replaces nothing");
  s.svc(rl()).submitReport(rl(),UUID.randomUUID(),v2,1,s.now);
  assertEquals("REPLACED|false",finding(req,v1));
  assertEquals("OPEN",s.str("SELECT status FROM imaging_critical_alerts WHERE report_version_id=?",v1),"still waits for a doctor's acknowledgement");
 }
 /** The same words on the request and on the doctor's list. */
 private String finding(UUID req,UUID version)throws Exception{
  var listed=s.svc(rq()).listCriticalAlerts(rq(),"open",s.now).stream().filter(a->version.toString().equals(String.valueOf(a.get("reportVersionId")))).findFirst().orElseThrow();
  var shown=((List<?>)s.svc(rq()).detail(rq(),req).get("criticalAlerts")).stream().map(a->(Map<?,?>)a).filter(a->version.toString().equals(String.valueOf(a.get("reportVersionId")))).findFirst().orElseThrow();
  assertEquals(listed.get("findingState"),shown.get("findingState"));
  return listed.get("findingState")+"|"+listed.get("laterCriticalFinding");
 }

 @Test void theSonographerIsToldWhenOnlyTheRadiologistWritesUltrasoundReports()throws Exception{
  ready();s.fixtures();s.seedConfiguration("US");UUID p=s.patient(),req=s.acquiredRequest("US",p);
  var echo=s.who(s.radiographer,Set.of("imaging:report","imaging:read"));var k=s.who(s.checker,CONFIG_CHECKER);
  s.svc(k).changeImagingSettings(k,UUID.randomUUID(),30,null,false,"SYN_US_REPORTS",new ImagingJdbc.WorkflowRules(false,false,false,false,true),s.now);
  refused("sonographer_reports_off",()->s.svc(echo).draftReport(echo,UUID.randomUUID(),req,report(false),null,null,s.now));
  s.svc(rl()).draftReport(rl(),UUID.randomUUID(),req,report(false),null,null,s.now);
 }
 @Test void questionsAndReportTemplatesAreNamedByTheModalityCode()throws Exception{
  ready();s.fixtures();var m=s.who(s.maker,CONFIG_MAKER);
  for(String kind:List.of("SCREENING_PROTOCOL","REPORT_TEMPLATE"))
   refused("modality_code_required",()->s.svc(m).draftConfig(m,UUID.randomUUID(),kind,"chest-xray",new LinkedHashMap<>(Map.of("synthetic","fixture")),s.now));
 }

 @Test void screeningReferralRoutesToAReviewerWhoIsNotTheRequester()throws Exception{
  ready();s.fixtures();s.seedConfiguration("US");UUID p=s.patient();
  UUID req=create(p,"US","REFERRED_TO_REVIEWER");
  assertEquals("PENDING_REVIEW",s.str("SELECT screening_state FROM imaging_requests WHERE request_id=?",req));
  refused("screening_pending",()->s.svc(rg()).book(rg(),UUID.randomUUID(),req,s.scheduling.add(p,true),1,s.now));
  var self=s.who(s.requester,Set.of("imaging:screening-review","imaging:request","imaging:read"));
  // Off by default (V1232): the clinician who asked reviews alone, and the review keeps the rule it was made under.
  UUID alone=create(p,"US","REFERRED_TO_REVIEWER");s.svc(self).reviewScreening(self,UUID.randomUUID(),alone,"APPROVED","SYN_OK",s.now);
  assertEquals("false",s.str("SELECT second_person_required::text FROM imaging_screening_reviews WHERE request_id=?",alone));
  s.secondReviewOn();
  assertEquals("false",s.str("SELECT second_person_required::text FROM imaging_screening_reviews WHERE request_id=?",alone));
  refused("separation_of_duties",()->s.svc(self).reviewScreening(self,UUID.randomUUID(),req,"APPROVED","SYN_OK",s.now));
  refused("permission_denied",()->s.svc(rq()).reviewScreening(rq(),UUID.randomUUID(),req,"APPROVED","SYN_OK",s.now));
  refused("invalid_review",()->s.svc(rv()).reviewScreening(rv(),UUID.randomUUID(),req,"MAYBE","SYN_OK",s.now));
  UUID cmd=UUID.randomUUID();s.svc(rv()).reviewScreening(rv(),cmd,req,"APPROVED","SYN_OK",s.now);
  assertTrue(s.svc(rv()).reviewScreening(rv(),cmd,req,"APPROVED","SYN_OK",s.now).replayed());
  refused("illegal_state",()->s.svc(rv()).reviewScreening(rv(),UUID.randomUUID(),req,"DECLINED","SYN_NO",s.now));
  assertEquals("REVIEW_APPROVED",s.str("SELECT screening_state FROM imaging_requests WHERE request_id=?",req));
  book(req,p,2);
  assertEquals("SCHEDULED",s.str("SELECT lifecycle_state FROM imaging_requests WHERE request_id=?",req));
  // declined: can never be booked, can be cancelled
  UUID req2=create(p,"US","REFERRED_TO_REVIEWER");s.svc(rv()).reviewScreening(rv(),UUID.randomUUID(),req2,"DECLINED","SYN_NO",s.now);
  refused("screening_declined",()->s.svc(rg()).book(rg(),UUID.randomUUID(),req2,s.scheduling.add(p,true),2,s.now));
  s.svc(rq()).cancel(rq(),UUID.randomUUID(),req2,"SYN_DECLINED",2,s.now);
  assertEquals("REQUESTED,SCREENING_REVIEWED,CANCELLED",events(req2));
 }

 @Test void bookingIsAReadContractLinkWithRescheduleAndAnExclusiveAppointment()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient(),other=s.patient();
  UUID req=create(p,"CT","CLEARED");
  refused("appointment_not_found",()->s.svc(rg()).book(rg(),UUID.randomUUID(),req,UUID.randomUUID(),1,s.now));
  refused("appointment_not_active",()->s.svc(rg()).book(rg(),UUID.randomUUID(),req,s.scheduling.add(p,false),1,s.now));
  refused("appointment_patient_mismatch",()->s.svc(rg()).book(rg(),UUID.randomUUID(),req,s.scheduling.add(other,true),1,s.now));
  refused("permission_denied",()->{var x=s.who(s.requester,Set.of("imaging:read"));s.svc(x).book(x,UUID.randomUUID(),req,s.scheduling.add(p,true),1,s.now);});
  // with the refusing default adapter nothing can be booked
  var refusing=new ImagingJdbc(s.scoped(rg()),OPEN,new RefusingSchedulingReadContract(),new RefusingPacsViewerPort());
  refused("scheduling_unavailable",()->refusing.book(rg(),UUID.randomUUID(),req,UUID.randomUUID(),1,s.now));
  UUID b1=book(req,p,1);
  UUID b2=book(req,p,2);
  assertEquals("RELEASED",s.str("SELECT status FROM imaging_bookings WHERE booking_id=?",b1));
  assertEquals("ACTIVE",s.str("SELECT status FROM imaging_bookings WHERE booking_id=?",b2));
  assertEquals("RESCHEDULED",s.str("SELECT release_reason_code FROM imaging_bookings WHERE booking_id=?",b1));
  assertEquals("REQUESTED,BOOKED,BOOKING_RELEASED,BOOKED",events(req));
  assertEquals(1L,s.count("SELECT count(*) FROM imaging_bookings WHERE request_id=? AND status='ACTIVE'",req));
  // the one M02 appointment cannot be linked to two requests
  UUID appt=s.scheduling.add(p,true);UUID r1=create(p,"CT","CLEARED"),r2=create(p,"CT","CLEARED");
  var pool=Executors.newFixedThreadPool(2);var go=new CountDownLatch(1);List<Future<String>> fs=new ArrayList<>();
  for(UUID r:List.of(r1,r2))fs.add(pool.submit(()->{go.await();try{s.svc(rg()).book(rg(),UUID.randomUUID(),r,appt,1,s.now);return "ok";}catch(ImagingRefusal e){return e.code();}}));
  go.countDown();List<String> out=new ArrayList<>();for(var f:fs)out.add(f.get(60,TimeUnit.SECONDS));pool.shutdown();
  Collections.sort(out);assertEquals(List.of("appointment_already_linked","ok"),out);
  assertEquals(1L,s.count("SELECT count(*) FROM imaging_bookings WHERE appointment_ref=? AND status='ACTIVE'",appt));
  assertEquals(1L,s.count("SELECT count(*) FROM imaging_requests WHERE request_id IN (?,?) AND lifecycle_state='SCHEDULED'",r1,r2));
 }

 @Test void acquisitionRecordsAReferenceAndRefusesWhatDoesNotMatch()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();
  UUID req=create(p,"CT","CLEARED");book(req,p,1);
  refused("invalid_acquisition",()->s.svc(rg()).acquire(rg(),UUID.randomUUID(),req,new ImagingJdbc.AcquisitionInput("not-a-uid","COMPLETED","CT",1,1,s.now,true),2,s.now));
  refused("invalid_acquisition",()->s.svc(rg()).acquire(rg(),UUID.randomUUID(),req,new ImagingJdbc.AcquisitionInput("1.2.3","COMPLETED","CT",1,1,s.now,false),2,s.now));
  refused("invalid_acquisition",()->s.svc(rg()).acquire(rg(),UUID.randomUUID(),req,new ImagingJdbc.AcquisitionInput("1.2.3","COMPLETED","CT",1,1,s.now.plusSeconds(3600),true),2,s.now));
  refused("constraint_violation",()->s.svc(rg()).acquire(rg(),UUID.randomUUID(),req,new ImagingJdbc.AcquisitionInput("1.2.3","COMPLETED","MR",1,1,s.now,true),2,s.now));
  refused("stale_version",()->s.svc(rg()).acquire(rg(),UUID.randomUUID(),req,acquisition("CT","1.2.3",s.now),1,s.now));
  refused("permission_denied",()->s.svc(rq()).acquire(rq(),UUID.randomUUID(),req,acquisition("CT","1.2.3",s.now),2,s.now));
  s.svc(rg()).acquire(rg(),UUID.randomUUID(),req,acquisition("CT","1.2.3.9",s.now),2,s.now);
  UUID req2=create(p,"CT","CLEARED");book(req2,p,1);
  refused("study_already_recorded",()->s.svc(rg()).acquire(rg(),UUID.randomUUID(),req2,acquisition("CT","1.2.3.9",s.now),2,s.now));
  assertEquals("SCHEDULED",s.str("SELECT lifecycle_state FROM imaging_requests WHERE request_id=?",req2),"a refused acquisition changes nothing");
  assertEquals(1L,s.count("SELECT count(*) FROM imaging_acquisitions WHERE tenant_id=? AND study_instance_uid='1.2.3.9'",s.tenant));
  // a patient merged after the request is not acquired against
  UUID req3=create(p,"CT","CLEARED");book(req3,p,1);
  UUID survivor=s.patient();
  try(Connection c=ImagingPgSupport.admin()){s.exec(c,"SET session_replication_role=replica");/* fixture only: the M01 merge workflow is not under test here */ s.exec(c,"UPDATE patient_master_index SET identity_status='MERGED',merged_into_patient_id=?,revision=revision+1 WHERE patient_id=?",survivor,p);}
  refused("patient_merged",()->s.svc(rg()).acquire(rg(),UUID.randomUUID(),req3,acquisition("CT","1.2.3.77",s.now),2,s.now));
  // REG-01: the chart of the record in use still lists what was asked for on the closed one, and names the record it was filed under
  var reader=new TrustedAccessContext(s.tenant,s.fac,s.requester,REQUESTER,Set.of(survivor));
  var chart=s.svc(reader).patientList(reader,survivor,"requests");
  assertTrue(chart.stream().anyMatch(r->req3.toString().equals(r.get("requestId"))&&p.toString().equals(r.get("patientId"))&&survivor.toString().equals(r.get("chartPatientId"))),chart.toString());
 }

 @Test void cancellationKeepsHistoryAndIsOnlyPossibleBeforeAcquisition()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();
  UUID req=create(p,"CT","CLEARED");UUID b=book(req,p,1);
  refused("invalid_reason",()->s.svc(rq()).cancel(rq(),UUID.randomUUID(),req,"x",2,s.now));
  refused("stale_version",()->s.svc(rq()).cancel(rq(),UUID.randomUUID(),req,"SYN_CHANGED_MIND",1,s.now));
  UUID cmd=UUID.randomUUID();s.svc(rq()).cancel(rq(),cmd,req,"SYN_CHANGED_MIND",2,s.now);
  assertTrue(s.svc(rq()).cancel(rq(),cmd,req,"SYN_CHANGED_MIND",2,s.now).replayed());
  assertEquals("RELEASED",s.str("SELECT status FROM imaging_bookings WHERE booking_id=?",b));
  assertEquals("REQUESTED,BOOKED,BOOKING_RELEASED,CANCELLED",events(req));
  assertEquals("SCHEDULED",s.str("SELECT lifecycle_state FROM imaging_requests WHERE request_id=?",req),"the lifecycle state is not rewritten; the cancellation is recorded beside it");
  refused("request_cancelled",()->s.svc(rg()).book(rg(),UUID.randomUUID(),req,s.scheduling.add(p,true),3,s.now));
  refused("request_cancelled",()->s.svc(rq()).cancel(rq(),UUID.randomUUID(),req,"SYN_AGAIN",3,s.now));
  UUID done=s.acquiredRequest("CT",p);
  refused("illegal_state",()->s.svc(rq()).cancel(rq(),UUID.randomUUID(),done,"SYN_TOO_LATE",3,s.now));
  assertEquals(1L,s.count("SELECT count(*) FROM clinical_outbox WHERE event_type='imaging.cancelled' AND payload->>'requestId'=?",req.toString()));
 }

 @Test void aMissedAppointmentIsRecordedFreesTheRoomAndIsClearedByBookingAgain()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();
  UUID req=create(p,"CT","CLEARED");UUID b1=book(req,p,1);
  java.time.Instant after=java.time.Instant.parse("2030-01-01T10:00:00Z");
  refused("illegal_state",()->s.svc(rg()).noShow(rg(),UUID.randomUUID(),req,2,"DID_NOT_ATTEND",s.now));
  refused("invalid_reason",()->s.svc(rg()).noShow(rg(),UUID.randomUUID(),req,2,"x",after));
  refused("stale_version",()->s.svc(rg()).noShow(rg(),UUID.randomUUID(),req,1,"DID_NOT_ATTEND",after));
  refused("permission_denied",()->{var x=s.who(s.requester,Set.of("imaging:read"));s.svc(x).noShow(x,UUID.randomUUID(),req,2,"DID_NOT_ATTEND",after);});
  UUID cmd=UUID.randomUUID();s.svc(rg()).noShow(rg(),cmd,req,2,"DID_NOT_ATTEND",after);
  assertTrue(s.svc(rg()).noShow(rg(),cmd,req,2,"DID_NOT_ATTEND",after).replayed());
  assertEquals("RELEASED",s.str("SELECT status FROM imaging_bookings WHERE booking_id=?",b1));
  assertEquals("NO_SHOW",s.str("SELECT release_reason_code FROM imaging_bookings WHERE booking_id=?",b1));
  assertEquals("DID_NOT_ATTEND",s.str("SELECT no_show_reason_code FROM imaging_requests WHERE request_id=?",req));
  assertEquals(1L,s.count("SELECT no_show_count FROM imaging_requests WHERE request_id=?",req));
  assertEquals("REQUESTED,BOOKED,BOOKING_RELEASED,NO_SHOW",events(req));
  assertEquals("SCHEDULED",s.str("SELECT lifecycle_state FROM imaging_requests WHERE request_id=?",req),"a request never goes backwards");
  assertEquals(1L,s.count("SELECT count(*) FROM clinical_outbox WHERE event_type='imaging.no_show' AND payload->>'requestId'=?",req.toString()));
  refused("illegal_state",()->s.svc(rg()).noShow(rg(),UUID.randomUUID(),req,3,"DID_NOT_ATTEND",after));
  var checkIn=new ImagingJdbc.CheckInInput(true,true,true,"NOT_NEEDED");
  refused("illegal_state",()->s.svc(rg()).checkIn(rg(),UUID.randomUUID(),req,3,checkIn,after));
  UUID b2=book(req,p,3);
  assertEquals("ACTIVE",s.str("SELECT status FROM imaging_bookings WHERE booking_id=?",b2));
  assertEquals(1L,s.count("SELECT count(*) FROM imaging_requests WHERE request_id=? AND no_show_at IS NULL AND no_show_count=1",req),"booking again clears the current record and keeps the count");
  s.svc(rg()).checkIn(rg(),UUID.randomUUID(),req,4,checkIn,after);
  refused("already_arrived",()->s.svc(rg()).noShow(rg(),UUID.randomUUID(),req,5,"DID_NOT_ATTEND",after));
 }

 @Test void concurrentVerificationAdmitsExactlyOneVerifier()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();UUID req=s.acquiredRequest("CT",p);
  UUID v=s.svc(rl()).draftReport(rl(),UUID.randomUUID(),req,report(false),null,null,s.now).id();s.svc(rl()).submitReport(rl(),UUID.randomUUID(),v,1,s.now);
  int n=6;var pool=Executors.newFixedThreadPool(n);var go=new CountDownLatch(1);List<Future<String>> fs=new ArrayList<>();
  for(int i=0;i<n;i++){var verifier=s.who(UUID.randomUUID(),RADIOLOGIST);
   fs.add(pool.submit(()->{go.await();try{s.svc(verifier).verifyReport(verifier,UUID.randomUUID(),v,2,s.now);return "ok";}catch(ImagingRefusal e){return e.code();}}));}
  go.countDown();int ok=0;Set<String> others=new HashSet<>();for(var f:fs){String r=f.get(60,TimeUnit.SECONDS);if(r.equals("ok"))ok++;else others.add(r);}pool.shutdown();
  assertEquals(1,ok);assertTrue(Set.of("report_already_decided","stale_version").containsAll(others),others.toString());
  assertEquals(1L,s.count("SELECT count(*) FROM imaging_events WHERE request_id=? AND event_type='REPORT_VERIFIED'",req));
  assertEquals(1L,s.count("SELECT count(*) FROM imaging_report_versions WHERE request_id=? AND status='VERIFIED'",req));
  assertEquals("VERIFIED",s.str("SELECT lifecycle_state FROM imaging_requests WHERE request_id=?",req));
 }

 @Test void concurrentRequestsReceiveDistinctAccessionNumbers()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();
  int n=8;var pool=Executors.newFixedThreadPool(n);var go=new CountDownLatch(1);List<Future<UUID>> fs=new ArrayList<>();
  for(int i=0;i<n;i++)fs.add(pool.submit(()->{go.await();return create(p,"CT","CLEARED");}));
  go.countDown();for(var f:fs)f.get(60,TimeUnit.SECONDS);pool.shutdown();
  assertEquals((long)n,s.count("SELECT count(DISTINCT accession_number) FROM imaging_requests WHERE tenant_id=?",s.tenant));
 }

 @Test void aCrashBeforeCommitLeavesNothingAndTheRetrySucceeds()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();var a=rq();
  BedOccupancyJdbc.Connections crashing=()->{
   Connection real=runtime();real.setAutoCommit(false);ScopedDbTransaction.bind(real,a);
   return (Connection)Proxy.newProxyInstance(Connection.class.getClassLoader(),new Class<?>[]{Connection.class},(proxy,m,args)->{
    if(m.getName().equals("commit")){real.rollback();throw new SQLException("simulated crash before commit");}
    try{return m.invoke(real,args);}catch(InvocationTargetException e){throw e.getCause();}});
  };
  UUID cmd=UUID.randomUUID();var input=request(p,"CT","CLEARED");
  refused("unavailable",()->new ImagingJdbc(crashing,OPEN,s.scheduling,new RefusingPacsViewerPort()).createRequest(a,cmd,input,s.now));
  assertEquals(0L,s.count("SELECT count(*) FROM imaging_requests WHERE command_id=?",cmd));
  assertEquals(0L,s.count("SELECT count(*) FROM imaging_events WHERE command_id=?",cmd));
  assertEquals(0L,s.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='imaging' AND correlation_id=?",cmd));
  assertEquals(0L,s.count("SELECT count(*) FROM imaging_accession_counters WHERE tenant_id=? AND next_value>1",s.tenant),"the accession counter rolled back with it");
  var retry=s.svc(a).createRequest(a,cmd,input,s.now);
  assertFalse(retry.replayed());
  assertEquals(1L,s.count("SELECT count(*) FROM imaging_requests WHERE command_id=?",cmd));
  assertEquals("000000000001",s.str("SELECT accession_number FROM imaging_requests WHERE request_id=?",retry.id()));
 }

 @Test void scopeIsDerivedFromTheVerifiedIdentityAndOtherFacilitiesAndTenantsSeeNothing()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();
  UUID req=create(p,"CT","CLEARED");UUID appt=s.scheduling.add(p,true);
  for(var other:List.of(s.who(s.tenant,s.fac2,UUID.randomUUID(),EVERYTHING),s.who(s.tenant2,s.fac3,UUID.randomUUID(),EVERYTHING))){
   refused("not_found",()->s.svc(other).detail(other,req));
   assertTrue(s.svc(other).list(other,"requests").isEmpty());
   refused("not_found",()->s.svc(other).book(other,UUID.randomUUID(),req,appt,1,s.now));
   refused("not_found",()->s.svc(other).cancel(other,UUID.randomUUID(),req,"SYN_IDOR",1,s.now));
   refused("not_found",()->s.svc(other).launchViewer(other,UUID.randomUUID(),req,s.now));
   refused("not_found",()->s.svc(other).createRequest(other,UUID.randomUUID(),request(p,"CT","CLEARED"),s.now));
   assertTrue(s.svc(other).listConfig(other,"SCREENING_PROTOCOL").isEmpty());
  }
  assertEquals("REQUESTED",s.str("SELECT lifecycle_state FROM imaging_requests WHERE request_id=?",req));
  UUID acquired=s.acquiredRequest("CT",p);
  UUID v=s.svc(rl()).draftReport(rl(),UUID.randomUUID(),acquired,report(false),null,null,s.now).id();s.svc(rl()).submitReport(rl(),UUID.randomUUID(),v,1,s.now);
  var other=s.who(s.tenant,s.fac2,UUID.randomUUID(),EVERYTHING);
  refused("not_found",()->s.svc(other).verifyReport(other,UUID.randomUUID(),v,2,s.now));
  refused("not_found",()->s.svc(other).editDraft(other,UUID.randomUUID(),v,report(false),1,s.now));
  assertEquals("SUBMITTED",s.str("SELECT status FROM imaging_report_versions WHERE version_id=?",v));
 }

 @Test void viewerLaunchIsAFailClosedSeamThatPreservesStudyMetadataAndAuditsTheRefusal()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();
  UUID early=create(p,"CT","CLEARED");
  refused("study_not_acquired",()->s.svc(rg()).launchViewer(rg(),UUID.randomUUID(),early,s.now));
  UUID req=s.acquiredRequest("CT",p);
  refused("permission_denied",()->s.svc(rq()).launchViewer(rq(),UUID.randomUUID(),req,s.now));
  UUID cmd=UUID.randomUUID();
  var out=s.svc(rg()).launchViewer(rg(),cmd,req,s.now);
  @SuppressWarnings("unchecked") var pacs=(Map<String,Object>)out.get("pacs");
  assertEquals(Boolean.FALSE,pacs.get("available"));assertEquals("pacs_adapter_not_configured",pacs.get("reason"));assertFalse(pacs.containsKey("launchReference"));
  @SuppressWarnings("unchecked") var study=(Map<String,Object>)out.get("study");
  assertEquals(2,((Number)study.get("numberOfSeries")).intValue());assertNotNull(study.get("studyInstanceUid"));assertNotNull(study.get("accessionNumber"));
  refused("viewer_launch_already_used",()->s.svc(rg()).launchViewer(rg(),cmd,req,s.now));
  assertEquals(1L,s.count("SELECT count(*) FROM imaging_events WHERE request_id=? AND event_type='PACS_LAUNCH_REFUSED'",req),"the same command is audited once");
  // a hypothetical working adapter returns only an opaque reference and the launch is audited
  PacsViewerPort fake=(actor,ref)->new PacsViewerPort.Outcome(true,"ok",Optional.of("opaque-ref-1"),Optional.of("00000000-0000-4000-8000-000000000001"));
  var ok=new ImagingJdbc(s.scoped(rg()),OPEN,s.scheduling,fake).launchViewer(rg(),UUID.randomUUID(),req,s.now);
  @SuppressWarnings("unchecked") var okPacs=(Map<String,Object>)ok.get("pacs");assertEquals("opaque-ref-1",okPacs.get("launchReference"));
  assertEquals(1L,s.count("SELECT count(*) FROM imaging_events WHERE request_id=? AND event_type='PACS_LAUNCHED'",req));
 }

 /** V1421: a corrected name marks the scanner entry as changed; a change of language does not, and a finished examination stays off the scanner. */
 @Test void aCorrectedNameIsSentToTheScannerAgain()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();UUID waiting=create(p,"CT","CLEARED"),done=create(p,"CT","CLEARED");
  try(Connection c=ImagingPgSupport.admin()){s.exec(c,"INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,legal_name,date_of_birth,birth_information_status,preferred_language,recorded_at) VALUES(?,?,?,'Synthetic Before',DATE '1990-01-01','KNOWN','en',now())",s.tenant,p,s.fac);}
  book(waiting,p,1);book(done,p,1);s.svc(rg()).acquire(rg(),UUID.randomUUID(),done,acquisition("CT","1.2.3.93.1",s.now),2,s.now);
  String entry="SELECT revision FROM imaging_worklist_entries WHERE request_id=?";long before=s.count(entry,waiting),finished=s.count(entry,done);
  var clerk=rg();
  try(Connection c=s.scoped(clerk).open()){s.exec(c,"UPDATE patient_registration_demographics SET preferred_language='fr' WHERE patient_id=?",p);c.commit();}
  assertEquals(before,s.count(entry,waiting));
  try(Connection c=s.scoped(clerk).open()){s.exec(c,"UPDATE patient_registration_demographics SET legal_name='Synthetic After' WHERE patient_id=?",p);c.commit();}
  assertEquals(before+1,s.count(entry,waiting),"the same rights as the correction are enough");assertEquals(finished,s.count(entry,done));
 }

 /** V1420: a colleague closes a draft its author left, once, with the text and the author unchanged, and writes the next version; the author cannot close their own. */
 @Test void aColleagueTakesOverADraftLeftBehind()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();UUID req=create(p,"CT","CLEARED");book(req,p,1);
  s.svc(rg()).acquire(rg(),UUID.randomUUID(),req,acquisition("CT","1.2.3.92.1",s.now),2,s.now);
  UUID draft=s.svc(rl()).draftReport(rl(),UUID.randomUUID(),req,ImagingPgSupport.report(false),null,null,s.now).id(),cmd=UUID.randomUUID();
  var text=s.str("SELECT findings||'|'||author_id FROM imaging_report_versions WHERE version_id=?",draft);
  assertThrows(ImagingRefusal.class,()->s.svc(rl()).returnReport(rl(),UUID.randomUUID(),draft,"AUTHOR_AWAY",1,s.now),"the author has nothing to take over");
  s.svc(rl2()).returnReport(rl2(),cmd,draft,"AUTHOR_AWAY",1,s.now);
  assertTrue(s.svc(rl2()).returnReport(rl2(),cmd,draft,"AUTHOR_AWAY",1,s.now).replayed(),"a retry after a lost reply is the same step");
  assertEquals(text,s.str("SELECT findings||'|'||author_id FROM imaging_report_versions WHERE version_id=?",draft));
  assertNotNull(s.svc(rl2()).draftReport(rl2(),UUID.randomUUID(),req,ImagingPgSupport.report(false),null,null,s.now).id());
 }

 /** 11-3: more than 200 newer requests of a colleague do not push the doctor's own request out of the list. */
 @Test void theDoctorsOwnRequestStaysInAFullList()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();UUID own=create(p,"CT","CLEARED");
  var colleague=s.who(s.reviewer,REQUESTER);var service=s.svc(colleague);
  for(int i=1;i<=205;i++)service.createRequest(colleague,UUID.randomUUID(),request(p,"CT","CLEARED"),s.now.plusSeconds(i));
  var mine=s.svc(rq()).list(rq(),"requests");
  assertEquals(200,mine.size());assertEquals(own.toString(),mine.getFirst().get("requestId"));assertEquals(true,mine.getFirst().get("requestedByMe"));
  assertTrue(service.list(colleague,"requests").stream().allMatch(r->Boolean.TRUE.equals(r.get("requestedByMe"))));
 }

 @Test void worklistsFollowTheLifecycle()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();
  UUID r1=create(p,"CT","CLEARED"),r2=create(p,"CT","REFERRED_TO_REVIEWER"),r3=create(p,"CT","CLEARED");book(r3,p,1);
  var all=s.svc(rq()).list(rq(),"requests");assertEquals(3,all.size());
  assertEquals(List.of(r2.toString()),s.svc(rv()).list(rv(),"screening").stream().map(m->(String)m.get("requestId")).toList());
  var sched=s.svc(rg()).list(rg(),"schedule").stream().map(m->(String)m.get("requestId")).toList();assertTrue(sched.contains(r1.toString())&&sched.contains(r3.toString())&&!sched.contains(r2.toString()));
  assertEquals(List.of(r3.toString()),s.svc(rg()).list(rg(),"acquisition").stream().map(m->(String)m.get("requestId")).toList());
  assertTrue(s.svc(rl()).list(rl(),"verification").isEmpty());
  // A finished request, even a newer one, never pushes work out of the list; the row says how the arrival questions stand.
  assertNull(all.get(0).get("arrivalScreening"));
  s.svc(rg()).recordArrivalScreening(rg(),UUID.randomUUID(),r1,1,new ImagingJdbc.ArrivalScreeningInput(Map.of("PREGNANCY","Yes"),false,false,false,null,"REVIEW"),s.now);
  s.svc(rq()).cancel(rq(),UUID.randomUUID(),r3,"SYN_REASON",2,s.now);
  // The counts of the home page follow their lists: r2 (order) and r1 (arrival) wait for the safety review; only r1 waits for a radiologist to accept it.
  var counts=new HashMap<Object,Object>();s.svc(rv()).list(rv(),"summary").forEach(q->counts.put(q.get("queue"),q.get("count")));
  assertEquals(2L,counts.get("screening"));assertEquals((long)s.svc(rv()).list(rv(),"screening").size(),counts.get("screening"));assertEquals(1L,counts.get("toVet"));
  var order=s.svc(rq()).list(rq(),"requests");assertEquals(r3.toString(),order.get(2).get("requestId"));
  assertEquals("REVIEW",order.stream().filter(m->r1.toString().equals(m.get("requestId"))).findFirst().orElseThrow().get("arrivalScreening"));
  refused("not_found",()->s.svc(rq()).list(rq(),"everything"));
  var nobody=s.who(UUID.randomUUID(),Set.of());refused("permission_denied",()->s.svc(nobody).list(nobody,"requests"));
 }

 /** V1350: with the setting on, a scan without its machine is refused by the service; off, the default, it is recorded. */
 @Test void aScanNamesItsMachineWhenTheHospitalAsksForIt()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();UUID first=create(p,"CT","CLEARED"),second=create(p,"CT","CLEARED");book(first,p,1);book(second,p,1);
  s.svc(rg()).acquire(rg(),UUID.randomUUID(),first,acquisition("CT","1.2.3.91.1",s.now),2,s.now);
  var k=s.who(s.checker,CONFIG_CHECKER);
  s.svc(k).changeImagingSettings(k,UUID.randomUUID(),30,null,false,"SYN_MACHINE",new ImagingJdbc.WorkflowRules(false,false,false,true,true,false,true,"fr-FR"),s.now);
  refused("machine_required",()->s.svc(rg()).acquire(rg(),UUID.randomUUID(),second,acquisition("CT","1.2.3.91.2",s.now),2,s.now));
 }

 /** R1620: maintenance hears once of a repair asked for and of a machine taken out of service; a quality check and a machine back in service tell nobody. */
 @Test void maintenanceHearsOfABrokenMachine()throws Exception{
  ready();s.fixtures();
  var maker=s.who(s.maker,CONFIG_MAKER);var checker=s.who(s.checker,CONFIG_CHECKER);
  UUID machine=s.svc(maker).createMachine(maker,UUID.randomUUID(),"SYN-CT1","Synthetic scanner","Room 1","CT",null,null,null,null,s.now).id();
  String told="SELECT count(*) FROM clinical_outbox WHERE event_type='imaging.machine_fault' AND payload->>'machineId'=?";
  UUID command=UUID.randomUUID();
  for(int i=0;i<2;i++)s.svc(rg()).reportMaintenance(rg(),command,machine,"WORK_ORDER","Synthetic noise",null,null,"Synthetic note",null,s.now);
  assertEquals(1L,s.count(told,machine.toString()),"the same report again is told once");
  assertEquals(Set.of("machineId","machineCode","stateCode","authorizationRef"),new HashSet<>(List.of(s.str("SELECT string_agg(k,',') FROM clinical_outbox,jsonb_object_keys(payload) k WHERE event_type='imaging.machine_fault' AND payload->>'machineId'=?",machine.toString()).split(","))),"no note");
  s.svc(rg()).reportMaintenance(rg(),UUID.randomUUID(),machine,"QC_CHECK","Synthetic check",null,null,null,null,s.now);
  assertEquals(1L,s.count(told,machine.toString()),"a quality check is no fault");
  s.svc(rg()).reportMaintenance(rg(),UUID.randomUUID(),machine,"WORK_ORDER","Synthetic stop",null,null,null,"OUT_OF_SERVICE",s.now);
  assertEquals(2L,s.count(told,machine.toString()),"one message for the report and the stop");
  s.svc(checker).changeMachineState(checker,UUID.randomUUID(),machine,"IN_SERVICE","SYN_REPAIRED",s.now);
  assertEquals(2L,s.count(told,machine.toString()));
  s.svc(checker).changeMachineState(checker,UUID.randomUUID(),machine,"OUT_OF_SERVICE","SYN_STOPPED",s.now);
  assertEquals(3L,s.count(told,machine.toString()));
  assertEquals(1L,s.count("SELECT count(*) FROM safety_command_audit WHERE operation='m12.machine.state' AND detail_code='syn_stopped' AND tenant_id=?",s.tenant),"the reason of the person is kept");
 }

 /** V1249: an outpatient pays before the scan; the reason of a person, an urgent order and a silent billing let it go on, and each ground is kept. */
 @Test void aScanWaitsForThePayment()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();
  var state=new java.util.concurrent.atomic.AtomicReference<>("NOT_PAID");
  ServicePayment.Billing billing=(a,kind,refs,patients)->{
   if(state.get()==null)return null;
   Map<UUID,String> said=new HashMap<>();refs.forEach(r->said.put(r,state.get()));return new ServicePayment.Answer(said,Set.of());
  };
  UUID paid=create(p,"CT","CLEARED"),excused=create(p,"CT","CLEARED"),silent=create(p,"CT","CLEARED");
  for(UUID r:List.of(paid,excused,silent))book(r,p,1);
  refused("payment_required",()->scan(billing,paid,"1.2.3.90.1",null));
  state.set("NO_PRICE");refused("payment_price_missing",()->scan(billing,paid,"1.2.3.90.1",null));
  scan(billing,excused,"1.2.3.90.2","Synthetic reason of the radiographer");
  state.set("PAID");scan(billing,paid,"1.2.3.90.1",null);
  state.set(null);scan(billing,silent,"1.2.3.90.3",null);
  assertEquals("SETTLED",basis(paid));assertEquals("OVERRIDE",basis(excused));assertEquals("BILLING_SILENT",basis(silent));
 }
 private void scan(ServicePayment.Billing billing,UUID request,String uid,String reason){
  s.svc(rg()).withServicePayment(billing).acquire(rg(),UUID.randomUUID(),request,acquisition("CT",uid,s.now),2,null,reason,s.now);
 }
 private String basis(UUID request)throws Exception{return s.str("SELECT basis FROM service_payment_checks WHERE service='IMAGING' AND subject_id=?",request);}
}
