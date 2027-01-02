package org.medicuria.imaging;

import java.sql.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.imaging.ImagingPgSupport.*;

/**
 * M12 DIRECT-SQL evidence: the rules that matter for patient safety hold when the service is bypassed - as the restricted runtime role bound to an actor, and as the table owner.
 * Separation of duties (report verification, configuration approval, screening review), the lifecycle evidence rules, immutability, append-only history and FORCE RLS are
 * database properties, not service courtesies. Synthetic data only, on a disposable database.
 */
final class ImagingDirectSqlPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private final ImagingPgSupport s=new ImagingPgSupport();
 private static final List<String> TABLES=List.of("imaging_config_items","imaging_accession_counters","imaging_requests","imaging_screening_reviews","imaging_bookings","imaging_acquisitions","imaging_report_handovers","imaging_report_versions","imaging_events","imaging_viewer_launches","imaging_worklist_entries","imaging_patient_identifiers",
  // Drawn imaging department tables added since (critical alerts and attempts, dose badges, machines and maintenance, price requests,
  // repeats and rejects, settings, stock, study measurements); each is held to the same FORCE RLS and no-DELETE checks below.
  "imaging_critical_alerts","imaging_critical_attempts","imaging_dose_badges","imaging_machines","imaging_maintenance_records","imaging_price_requests",
  "imaging_repeat_rejects","imaging_settings","imaging_stock_items","imaging_stock_movements","imaging_study_measurements",
  // V1187: the safety screening asked again when the patient arrives.
  "imaging_arrival_screenings");

 private Connection as(TrustedAccessContext a)throws SQLException{Connection c=ImagingPgSupport.runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;}
 /** True when the statement is refused outright or silently matches no row (an RLS USING filter); the caller then re-checks the stored state. */
 private boolean blocked(TrustedAccessContext a,String sql,Object...binds)throws SQLException{
  try(Connection c=as(a);PreparedStatement st=c.prepareStatement(sql)){
   for(int i=0;i<binds.length;i++)st.setObject(i+1,binds[i]);
   try{int n=st.executeUpdate();c.rollback();return n==0;}catch(SQLException e){c.rollback();return true;}
  }
 }
 private boolean ownerBlocked(String sql,Object...binds)throws SQLException{
  try(Connection c=ImagingPgSupport.admin();PreparedStatement st=c.prepareStatement(sql)){
   for(int i=0;i<binds.length;i++)st.setObject(i+1,binds[i]);
   try{return st.executeUpdate()==0;}catch(SQLException e){return true;}
  }
 }
 /** The refusal text of a statement run as the table owner, so a test proves WHICH guard fired and not merely that some SQL error occurred. */
 private String ownerMsg(String sql,Object...binds)throws SQLException{
  try(Connection c=ImagingPgSupport.admin();PreparedStatement st=c.prepareStatement(sql)){
   for(int i=0;i<binds.length;i++)st.setObject(i+1,binds[i]);
   try{int n=st.executeUpdate();return n==0?"ROWS:0":"OK:"+n;}catch(SQLException e){return String.valueOf(e.getMessage());}
  }
 }
 /** Same for the restricted runtime role bound to an actor: the exception text, or ROWS:0 when a policy USING filter hid the row. */
 private String actorMsg(TrustedAccessContext a,String sql,Object...binds)throws SQLException{
  try(Connection c=as(a);PreparedStatement st=c.prepareStatement(sql)){
   for(int i=0;i<binds.length;i++)st.setObject(i+1,binds[i]);
   try{int n=st.executeUpdate();c.rollback();return n==0?"ROWS:0":"OK:"+n;}catch(SQLException e){c.rollback();return String.valueOf(e.getMessage());}
  }
 }
 private TrustedAccessContext rl(){return s.who(s.radiologist,RADIOLOGIST);}
 private TrustedAccessContext rl2(){return s.who(s.radiologist2,RADIOLOGIST);}
 private UUID submittedReport(UUID req)throws SQLException{
  UUID v=s.svc(rl()).draftReport(rl(),UUID.randomUUID(),req,report(false),null,null,s.now).id();
  s.svc(rl()).submitReport(rl(),UUID.randomUUID(),v,1,s.now);return v;
 }
 private static final String VERIFY="UPDATE imaging_report_versions SET status='VERIFIED',verified_by=?,verified_at=now(),verify_authorization_ref='SYNTH-AUTH-REF-0001',row_version=row_version+1 WHERE version_id=?";

 @Test void everyM12TableIsForceRlsAndTheRuntimeRoleIsNotAnOwnerOrBypass()throws Exception{
  ready();
  assertEquals((long)TABLES.size(),s.count("SELECT count(*) FROM pg_class WHERE relkind='r' AND relname LIKE 'imaging\\_%'"),"the table inventory is exactly the reviewed set");
  assertEquals(0L,s.count("SELECT count(*) FROM pg_class WHERE relkind='r' AND relname LIKE 'imaging\\_%' AND NOT (relrowsecurity AND relforcerowsecurity)"));
  assertEquals(0L,s.count("SELECT count(*) FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner WHERE c.relname LIKE 'imaging\\_%' AND c.relkind='r' AND r.rolname=?",System.getenv("MEDICURIA_CC_TEST_DB_USER")));
  assertEquals(0L,s.count("SELECT count(*) FROM pg_roles WHERE rolname=? AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)",System.getenv("MEDICURIA_CC_TEST_DB_USER")));
  for(String t:TABLES)assertEquals(0L,s.count("SELECT count(*) FROM information_schema.role_table_grants WHERE table_name=? AND grantee=? AND privilege_type IN ('DELETE','TRUNCATE')",t,System.getenv("MEDICURIA_CC_TEST_DB_USER")),t+" has no DELETE/TRUNCATE grant");
  assertEquals(0L,s.count("SELECT count(*) FROM information_schema.role_table_grants WHERE table_name LIKE 'imaging\\_%' AND grantee='PUBLIC'"));
 }

 @Test void reportVerificationSeparationOfDutiesHoldsInTheDatabase()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();UUID req=s.acquiredRequest("CT",p);UUID v=submittedReport(req);
  try(Connection on=ImagingPgSupport.admin()){s.exec(on,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'imaging.report_second_reader',1,gen_random_uuid(),true,'HOSPITAL_POLICY',gen_random_uuid(),now())",s.tenant,s.fac);}   // V1219: a second reader only where the hospital asks for one
  // the author, bound as themselves, cannot verify (policy filters the row) and cannot stamp someone else as verifier
  assertTrue(blocked(rl(),VERIFY,s.radiologist,v));
  assertTrue(blocked(rl(),VERIFY,s.radiologist2,v),"authors cannot impersonate a verifier");
  // another actor cannot stamp a third person as the verifier
  assertTrue(blocked(rl2(),VERIFY,s.radiologist,v),"verified_by must be the session actor");
  assertTrue(blocked(rl2(),VERIFY,UUID.randomUUID(),v));
  assertEquals("SUBMITTED",s.str("SELECT status FROM imaging_report_versions WHERE version_id=?",v));
  // even the table owner cannot record the author as the verifier
  assertTrue(ownerMsg(VERIFY,s.radiologist,v).contains("separation of duties: the verifier must differ from the author"),ownerMsg(VERIFY,s.radiologist,v));
  assertTrue(ownerMsg("UPDATE imaging_report_versions SET status='RETURNED',returned_by=?,returned_at=now(),return_reason_code='SYN_X',row_version=row_version+1 WHERE version_id=?",s.radiologist,v).contains("separation of duties: the reviewer must differ"));
  assertEquals("ROWS:0",actorMsg(rl(),VERIFY,s.radiologist,v),"the policy hides the row from its own author");
  assertTrue(actorMsg(rl2(),VERIFY,UUID.randomUUID(),v).contains("row-level security"),"verified_by must be the session actor: a WITH CHECK refusal");
  assertTrue(actorMsg(rl2(),VERIFY,s.radiologist,v).contains("separation of duties"),"stamping the author as verifier is refused by the trigger");
  assertEquals("SUBMITTED",s.str("SELECT status FROM imaging_report_versions WHERE version_id=?",v));
  // control: a different, correctly bound actor can verify through SQL (the guard is not over-blocking)
  assertFalse(blocked(rl2(),VERIFY.replace("WHERE","WHERE status='SUBMITTED' AND row_version=2 AND"),s.radiologist2,v));
  try(Connection c=as(rl2());PreparedStatement st=c.prepareStatement(VERIFY)){st.setObject(1,s.radiologist2);st.setObject(2,v);assertEquals(1,st.executeUpdate());c.commit();}
  assertEquals("VERIFIED",s.str("SELECT status FROM imaging_report_versions WHERE version_id=?",v));
  // final: no further change by anyone
  assertTrue(ownerBlocked("UPDATE imaging_report_versions SET findings='rewritten' WHERE version_id=?",v));
  assertTrue(blocked(rl2(),"UPDATE imaging_report_versions SET status='RETURNED',returned_by=?,returned_at=now(),return_reason_code='SYN_X',row_version=row_version+1 WHERE version_id=?",s.radiologist2,v));
  assertEquals("Synthetic findings",s.str("SELECT findings FROM imaging_report_versions WHERE version_id=?",v));
 }

 @Test void submittedAndVerifiedContentIsImmutableAndNothingIsDeleted()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();UUID req=s.acquiredRequest("CT",p);UUID v=submittedReport(req);
  try(Connection on=ImagingPgSupport.admin()){s.exec(on,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'imaging.report_second_reader',1,gen_random_uuid(),true,'HOSPITAL_POLICY',gen_random_uuid(),now())",s.tenant,s.fac);}   // V1219: a second reader only where the hospital asks for one
  assertTrue(blocked(rl(),"UPDATE imaging_report_versions SET findings='edited after submission',row_version=row_version+1 WHERE version_id=?",v));
  assertEquals("ROWS:0",actorMsg(rl(),"UPDATE imaging_report_versions SET findings='edited after submission',row_version=row_version+1 WHERE version_id=?",v),"policy: only DRAFT rows are editable by their author");
  assertTrue(ownerMsg("UPDATE imaging_report_versions SET findings='edited after submission',row_version=row_version+1 WHERE version_id=?",v).contains("submitted report content is immutable"));
  assertTrue(ownerMsg("UPDATE imaging_report_versions SET author_id=? WHERE version_id=?",s.radiologist2,v).contains("report identity is immutable"),"authorship cannot be reassigned to create a different verifier");
  for(String t:TABLES){
   assertTrue(blocked(s.who(UUID.randomUUID(),EVERYTHING),"DELETE FROM "+t),"runtime DELETE "+t);
   assertTrue(ownerBlocked("DELETE FROM "+t+" WHERE tenant_id=?",s.tenant),"owner DELETE "+t);
  }
  assertEquals(1L,s.count("SELECT count(*) FROM imaging_report_versions WHERE version_id=?",v));
  for(String t:TABLES)assertTrue(ownerBlocked("TRUNCATE "+t+" CASCADE"),"TRUNCATE "+t+" is refused");
 }

 @Test void configurationMakerCheckerAndImmutabilityHoldInTheDatabase()throws Exception{
  ready();s.fixtures();var m=s.who(s.maker,Set.of("imaging:config-draft","imaging:config-approve","imaging:read"));
  UUID id=s.svc(m).draftConfig(m,UUID.randomUUID(),"REPORT_TEMPLATE","CT",new LinkedHashMap<>(Map.of("synthetic","fixture")),s.now).id();
  String approve="UPDATE imaging_config_items SET status='ACTIVE',approved_by=?,approved_at=now(),approve_authorization_ref='SYNTH-AUTH-REF-0001' WHERE config_id=?";
  assertTrue(blocked(m,approve,s.maker,id),"the drafter cannot approve their own draft");
  assertTrue(ownerMsg(approve,s.maker,id).contains("maker-checker"),"nor can the owner record the drafter as the approver: "+ownerMsg(approve,s.maker,id));
  assertTrue(blocked(s.who(s.checker,CONFIG_CHECKER),approve,s.maker,id),"approved_by must be the session actor");
  assertEquals("DRAFT",s.str("SELECT status FROM imaging_config_items WHERE config_id=?",id));
  assertFalse(blocked(s.who(s.checker,CONFIG_CHECKER),approve,s.checker,id));
  // a draft cannot be inserted already ACTIVE, and not as someone else
  assertTrue(blocked(m,"INSERT INTO imaging_config_items (tenant_id,facility_id,config_id,command_id,config_kind,config_key,version,status,content,content_digest,drafted_by,drafted_at,draft_authorization_ref,approved_by,approved_at,approve_authorization_ref) "
    +"VALUES (?,?,gen_random_uuid(),gen_random_uuid(),'REPORT_TEMPLATE','MR',1,'ACTIVE','{\"a\":1}'::jsonb,'\\x00'::bytea,?,now(),'SYNTH-AUTH-REF-0001',?,now(),'SYNTH-AUTH-REF-0001')",s.tenant,s.fac,s.maker,s.checker));
  assertTrue(blocked(m,"INSERT INTO imaging_config_items (tenant_id,facility_id,config_id,command_id,config_kind,config_key,version,status,content,content_digest,drafted_by,drafted_at,draft_authorization_ref) "
    +"VALUES (?,?,gen_random_uuid(),gen_random_uuid(),'REPORT_TEMPLATE','MR',1,'DRAFT','{\"a\":1}'::jsonb,'\\x00'::bytea,?,now(),'SYNTH-AUTH-REF-0001')",s.tenant,s.fac,s.checker),"drafted_by is the session actor");
  assertTrue(blocked(m,"INSERT INTO imaging_config_items (tenant_id,facility_id,config_id,command_id,config_kind,config_key,version,status,content,content_digest,drafted_by,drafted_at,draft_authorization_ref) "
    +"VALUES (?,?,gen_random_uuid(),gen_random_uuid(),'REPORT_TEMPLATE','MR',1,'DRAFT','{\"a\":1}'::jsonb,'\\x00'::bytea,?,now(),'bad ref')",s.tenant,s.fac,s.maker),"an authorization reference of the wrong shape is refused");
  assertTrue(ownerBlocked("UPDATE imaging_config_items SET content='{\"a\":2}'::jsonb WHERE config_id=?",id));
 }

 @Test void screeningReviewSeparationAndLifecycleEvidenceRulesHoldInTheDatabase()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");s.secondReviewOn();UUID p=s.patient();
  var rq=s.who(s.requester,REQUESTER);
  UUID req=s.svc(rq).createRequest(rq,UUID.randomUUID(),request(p,"CT","REFERRED_TO_REVIEWER"),s.now).id();
  String review="INSERT INTO imaging_screening_reviews (tenant_id,facility_id,review_id,command_id,request_id,reviewer_id,decision,reason_code,reviewed_at,authorization_ref) VALUES (?,?,gen_random_uuid(),gen_random_uuid(),?,?,'APPROVED','SYN_OK',now(),'SYNTH-AUTH-REF-0001')";
  assertTrue(blocked(rq,review,s.tenant,s.fac,req,s.requester),"the requester cannot review their own screening");
  assertTrue(ownerMsg(review,s.tenant,s.fac,req,s.requester).contains("separation of duties: the screening reviewer must differ"));
  assertTrue(actorMsg(rq,review,s.tenant,s.fac,req,s.requester).contains("separation of duties: the screening reviewer"),"the trigger, not the policy, refuses the requester");
  assertTrue(blocked(s.who(s.reviewer,REVIEWER),review,s.tenant,s.fac,req,s.requester),"reviewer_id is the session actor");
  // V1232: the database writes the rule in force on the review.
  UUID stamped=s.svc(rq).createRequest(rq,UUID.randomUUID(),request(p,"CT","REFERRED_TO_REVIEWER"),s.now).id();var reviewer=s.who(s.reviewer,REVIEWER);
  s.svc(reviewer).reviewScreening(reviewer,UUID.randomUUID(),stamped,"APPROVED","SYN_OK",s.now);
  assertEquals("true",s.str("SELECT second_person_required::text FROM imaging_screening_reviews WHERE request_id=?",stamped));
  // screening state cannot be flipped without a review row; lifecycle cannot jump or skip its evidence
  assertTrue(blocked(rq,"UPDATE imaging_requests SET screening_state='REVIEW_APPROVED',version=version+1 WHERE request_id=?",req));
  assertTrue(ownerBlocked("UPDATE imaging_requests SET screening_state='REVIEW_APPROVED',version=version+1 WHERE request_id=?",req));
  assertTrue(ownerMsg("UPDATE imaging_requests SET screening_state='REVIEW_APPROVED',version=version+1 WHERE request_id=?",req).contains("screening state changes only through a recorded review"));
  UUID cleared=s.svc(rq).createRequest(rq,UUID.randomUUID(),request(p,"CT","CLEARED"),s.now).id();
  assertTrue(actorMsg(rq,"UPDATE imaging_requests SET lifecycle_state='SCHEDULED',version=version+1 WHERE request_id=?",cleared).contains("SCHEDULED requires an active booking"));
  for(String target:List.of("ACQUIRED","REPORTED","VERIFIED"))
   assertTrue(actorMsg(rq,"UPDATE imaging_requests SET lifecycle_state='"+target+"',version=version+1 WHERE request_id=?",cleared).contains("illegal lifecycle transition"),"skipping to "+target+" is illegal");
  assertTrue(actorMsg(rq,"UPDATE imaging_requests SET accession_number='999999999999',version=version+1 WHERE request_id=?",cleared).contains("permission denied"),"identifiers have no UPDATE grant");
  assertTrue(ownerMsg("UPDATE imaging_requests SET accession_number='999999999999',version=version+1 WHERE request_id=?",cleared).contains("content is immutable"));
  assertTrue(actorMsg(rq,"UPDATE imaging_requests SET lifecycle_state='REQUESTED' WHERE request_id=?",cleared).contains("optimistic version must advance by one"));
  assertEquals("REQUESTED",s.str("SELECT lifecycle_state FROM imaging_requests WHERE request_id=?",cleared));
  // evidence rows cannot be forged either: an acquisition for a request that is not scheduled, a booking for a declined or cancelled request
  assertTrue(blocked(s.who(s.radiographer,RADIOGRAPHER),"INSERT INTO imaging_acquisitions (tenant_id,facility_id,acquisition_id,command_id,request_id,performed_by,outcome,modality_code,study_instance_uid,number_of_series,number_of_instances,identity_confirmed,performed_at,recorded_at,authorization_ref) "
    +"VALUES (?,?,gen_random_uuid(),gen_random_uuid(),?,?,'COMPLETED','CT','1.2.3',1,1,true,now(),now(),'SYNTH-AUTH-REF-0001')",s.tenant,s.fac,cleared,s.radiographer));
  assertTrue(blocked(s.who(s.radiographer,RADIOGRAPHER),"INSERT INTO imaging_bookings (tenant_id,facility_id,booking_id,command_id,request_id,appointment_ref,resource_ref,starts_at,ends_at,status,booked_by,booked_at,authorization_ref) "
    +"VALUES (?,?,gen_random_uuid(),gen_random_uuid(),?,gen_random_uuid(),'SYN-R',now(),now()+interval '1 hour','ACTIVE',?,now(),'SYNTH-AUTH-REF-0001')",s.tenant,s.fac,req,s.radiographer),"screening still pending");
  assertEquals(0L,s.count("SELECT count(*) FROM imaging_bookings WHERE request_id IN (?,?)",req,cleared));
 }

 @Test void emptyConfigurationAlsoRefusesDirectInserts()throws Exception{
  ready();s.fixtures();s.activate("SCREENING_PROTOCOL","CT");UUID p=s.patient();var rq=s.who(s.requester,REQUESTER);
  UUID cfg=UUID.fromString(s.str("SELECT config_id::text FROM imaging_config_items WHERE tenant_id=? AND config_kind='SCREENING_PROTOCOL' AND status='ACTIVE'",s.tenant));
  String insert="INSERT INTO imaging_requests (tenant_id,facility_id,request_id,command_id,patient_id,encounter_id,requester_id,accession_number,procedure_system,procedure_code,procedure_display,modality_code,priority,indication,contrast_required,screening_config_id,screening_answers,screening_state,lifecycle_state,version,created_at,updated_at,authorization_ref) "
   +"VALUES (?,?,gen_random_uuid(),gen_random_uuid(),?,gen_random_uuid(),?,?,'LOCAL','SYN-1','d',?,'ROUTINE','i',false,?,'{}'::jsonb,'CLEARED','REQUESTED',1,now(),now(),'SYNTH-AUTH-REF-0001')";
  assertFalse(blocked(rq,insert,s.tenant,s.fac,p,s.requester,"700000000001","CT",cfg),"control: an ACTIVE protocol for the modality admits the row");
  assertTrue(actorMsg(rq,insert,s.tenant,s.fac,p,s.requester,"700000000002","MR",cfg).contains("refuses to act on empty configuration"),"the protocol is for another modality");
  assertTrue(actorMsg(rq,insert,s.tenant,s.fac,p,s.requester,"700000000003","CT",UUID.randomUUID()).contains("refuses to act on empty configuration")||actorMsg(rq,insert,s.tenant,s.fac,p,s.requester,"700000000003","CT",UUID.randomUUID()).contains("foreign key"),"no such configuration");
  assertTrue(blocked(rq,insert,s.tenant,s.fac,p,UUID.randomUUID(),"700000000004","CT",cfg),"requester_id is the session actor");
  assertTrue(blocked(rq,insert,s.tenant,s.fac2,p,s.requester,"700000000005","CT",cfg),"scope forged to another facility");
  assertTrue(blocked(rq,insert,s.tenant2,s.fac3,p,s.requester,"700000000006","CT",cfg),"scope forged to another tenant");
  // a report cannot be drafted without an ACTIVE template for the modality
  UUID req=s.acquiredRequest("CT",p);
  assertTrue(blocked(s.who(s.radiologist,RADIOLOGIST),"INSERT INTO imaging_report_versions (tenant_id,facility_id,version_id,command_id,request_id,version_no,kind,status,template_config_id,findings,impression,comparison,critical_finding,author_id,authored_at,row_version,authorization_ref) "
    +"VALUES (?,?,gen_random_uuid(),gen_random_uuid(),?,1,'ORIGINAL','DRAFT',?,'f','i','c',false,?,now(),1,'SYNTH-AUTH-REF-0001')",s.tenant,s.fac,req,cfg,s.radiologist),"the template must be an ACTIVE REPORT_TEMPLATE");
  assertEquals(0L,s.count("SELECT count(*) FROM imaging_report_versions WHERE request_id=?",req));
 }

 @Test void theLedgerIsAppendOnlyAuthoredByTheSessionActorAndTamperingIsDetectable()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();UUID req=s.acquiredRequest("CT",p);
  var rg=s.who(s.radiographer,RADIOGRAPHER);
  assertTrue(blocked(rg,"UPDATE imaging_events SET event_type='REQUESTED' WHERE request_id=?",req));
  assertTrue(ownerMsg("UPDATE imaging_events SET detail='{}'::jsonb WHERE request_id=?",req).contains("append-only"));
  assertTrue(ownerMsg("DELETE FROM imaging_events WHERE request_id=?",req).contains("append-only"));
  String ins="INSERT INTO imaging_events (tenant_id,facility_id,event_id,request_id,event_type,actor_id,authorization_ref,occurred_at,seq,digest) VALUES (?,?,gen_random_uuid(),?,'REQUESTED',?,'SYNTH-AUTH-REF-0001',now(),77,'\\x00'::bytea)";
  assertTrue(blocked(rg,ins,s.tenant,s.fac,req,UUID.randomUUID()),"events are attributed to the session actor only");
  assertFalse(blocked(rg,ins,s.tenant,s.fac,req,s.radiographer),"control");
  assertEquals(0L,s.count("SELECT count(*) FROM imaging_events WHERE request_id=? AND seq=77",req),"the caller cannot choose seq; the trigger assigns it");
  String chain="""
   WITH RECURSIVE c AS (
     SELECT e.*, sha256(convert_to(concat_ws('|',e.tenant_id,e.facility_id,e.event_id,e.request_id,e.seq,COALESCE(e.command_id::text,''),e.event_type,e.actor_id,e.authorization_ref,
       to_char(e.occurred_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US'),e.detail::text),'UTF8')) AS expected
     FROM imaging_events e WHERE e.request_id=? AND e.seq=1
     UNION ALL
     SELECT n.*, sha256(n.prev_digest || convert_to(concat_ws('|',n.tenant_id,n.facility_id,n.event_id,n.request_id,n.seq,COALESCE(n.command_id::text,''),n.event_type,n.actor_id,n.authorization_ref,
       to_char(n.occurred_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US'),n.detail::text),'UTF8'))
     FROM imaging_events n JOIN c ON n.request_id=c.request_id AND n.seq=c.seq+1 AND n.prev_digest=c.digest)
   SELECT count(*) FROM c WHERE digest<>expected""";
  long total=s.count("SELECT count(*) FROM imaging_events WHERE request_id=?",req);
  assertEquals(0L,s.count(chain,req));
  assertEquals(total,s.count("WITH RECURSIVE c AS (SELECT seq,digest FROM imaging_events WHERE request_id=? AND seq=1 UNION ALL SELECT n.seq,n.digest FROM imaging_events n JOIN c ON n.request_id=? AND n.seq=c.seq+1 AND n.prev_digest=c.digest) SELECT count(*) FROM c",req,req),"the chain is unbroken");
  // a superuser who disables triggers and rewrites history is detected by recomputation (the guarantee is detection, not prevention, against the owner)
  try(Connection c=ImagingPgSupport.admin()){
   s.exec(c,"SET session_replication_role=replica");
   s.exec(c,"UPDATE imaging_events SET detail='{\"tampered\":true}'::jsonb WHERE request_id=? AND seq=2",req);
  }
  assertTrue(s.count(chain,req)>0,"tampering shows as a digest mismatch");
 }

 @Test void accessionCountersOnlyAdvanceByOneAndTablesStayInScope()throws Exception{
  ready();s.fixtures();s.seedConfiguration("CT");UUID p=s.patient();var rq=s.who(s.requester,REQUESTER);
  s.svc(rq).createRequest(rq,UUID.randomUUID(),request(p,"CT","CLEARED"),s.now);
  assertTrue(blocked(rq,"UPDATE imaging_accession_counters SET next_value=next_value+5"));
  assertTrue(ownerBlocked("UPDATE imaging_accession_counters SET next_value=1 WHERE tenant_id=?",s.tenant));
  assertTrue(blocked(rq,"INSERT INTO imaging_accession_counters(tenant_id,facility_id,next_value) VALUES (?,?,1)",s.tenant,s.fac2),"cannot seed another facility's counter");
  var other=s.who(s.tenant,s.fac2,UUID.randomUUID(),EVERYTHING);
  for(String t:TABLES)try(Connection c=as(other);Statement st=c.createStatement();ResultSet r=st.executeQuery("SELECT count(*) FROM "+t)){r.next();assertEquals(0L,r.getLong(1),"another facility sees no rows of "+t);}
 }
}
