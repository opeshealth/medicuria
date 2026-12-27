package org.medicuria.operations.devices;

import java.time.Instant;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.operations.devices.M36Models.*;

/**
 * M36 domain on real PostgreSQL as the restricted non-owner runtime role (FORCE RLS). Synthetic opaque references only;
 * no real device, protocol, patient or vendor. Skipped unless MEDICURIA_OPS_PG_TEST=1.
 */
final class M36PgIntegrationTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),otherFac=UUID.randomUUID();
 private final UUID eng=UUID.randomUUID(),appr=UUID.randomUUID(),appr2=UUID.randomUUID(),gw=UUID.randomUUID();
 private static void pgOnly(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private DataSource runtime(){return new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));}
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private M36Service svc(){
  var ds=runtime();
  return new M36Service(new JdbcTemplate(ds),new DataSourceTransactionManager(ds),JsonMapper.builder().build(),"medicuria_operations_runtime");
 }
 private OperationWorkflow.Actor engineer(){
  return new OperationWorkflow.Actor(eng,cell,fac,Set.of("m36:read","m36:model_propose","m36:policy_propose","m36:enrol","m36:map_propose",
   "m36:lifecycle","m36:associate","m36:gateway"));
 }
 private OperationWorkflow.Actor approver(UUID id){
  return new OperationWorkflow.Actor(id,cell,fac,Set.of("m36:read","m36:model_decide","m36:policy_decide","m36:map_decide","m36:activate",
   "m36:verify","m36:review","m36:audit","m36:lifecycle","m36:enrol"));
 }
 private OperationWorkflow.Actor gateway(){return new OperationWorkflow.Actor(gw,cell,fac,Set.of("m36:ingest","m36:gateway","m36:read"));}
 private static UUID cmd(){return UUID.randomUUID();}
 private static UUID id(Map<String,Object> m,String k){return (UUID)m.get(k);}
 private static String digest(){return String.format("%064x",new java.math.BigInteger(250,new Random()));}
 private static void denied(String code,Runnable r){
  var ex=assertThrows(WorkflowViolation.class,r::run);
  assertEquals(code,ex.getMessage());
 }
 private record Fleet(M36Service s,UUID model,UUID device,UUID mapping){}

 private UUID approvedModel(M36Service s){
  var m=s.proposeModel(engineer(),new ModelReq("VENDOR-SYN","MODEL-"+UUID.randomUUID().toString().substring(0,8),"PROTO-SYN",cmd()));
  s.decideModel(approver(appr),id(m,"model_id"),new DecisionReq("APPROVE",cmd()));
  return id(m,"model_id");
 }
 /** model approved, device enrolled+mapped(with approved mapping 'SRC-A'->'OBS-A' unit 'u1')+ACTIVE, policy approved (skew 120s). */
 private Fleet activeDevice(M36Service s,boolean withPolicy){
  UUID model=approvedModel(s);
  var d=s.enrol(engineer(),new EnrolReq(model,"SER-"+UUID.randomUUID().toString().substring(0,8),"LOC-SYN",null,null,"CRED-REF-1",cmd()));
  UUID dev=id(d,"device_id");
  var mp=s.proposeMapping(engineer(),dev,new MappingReq("SRC-A","OBS-A","u1",cmd()));
  s.decideMapping(approver(appr),id(mp,"mapping_id"),new DecisionReq("APPROVE",cmd()));
  s.deviceAction(engineer(),dev,new DeviceActionReq("MARK_MAPPED",1,null,null,cmd()));
  s.deviceAction(approver(appr),dev,new DeviceActionReq("ACTIVATE",2,null,null,cmd()));
  if(withPolicy&&s.policies(approver(appr)).stream().noneMatch(p->"APPROVED".equals(p.get("decision")))){
   var p=s.proposePolicy(engineer(),new PolicyReq(120,600,cmd()));
   s.decidePolicy(approver(appr),id(p,"policy_id"),new DecisionReq("APPROVE",cmd()));
  }
  return new Fleet(s,model,dev,id(mp,"mapping_id"));
 }
 private UUID verifiedAssociation(M36Service s,UUID dev,Instant start){
  var a=s.associate(engineer(),new AssociationReq(dev,UUID.randomUUID(),"BED-SYN-1",start,cmd()));
  s.associationAction(approver(appr),id(a,"association_id"),new AssociationActionReq("VERIFY",cmd()));
  return id(a,"association_id");
 }
 private Map<String,Object> reading(M36Service s,UUID dev,String src,String unit,Instant t){
  return s.ingest(gateway(),new IngestReq(dev,src,"12.5",unit,t,"RAW-SYN-1",digest(),cmd()));
 }

 @Test void configurationShipsEmptyAndUnconfiguredWorkflowsFailClosed(){
  pgOnly();var s=svc();
  assertTrue(s.policies(approver(appr)).isEmpty());
  for(String right:List.of("m36:policy_propose","m36:policy_decide"))assertTrue(s.policies(new OperationWorkflow.Actor(appr,cell,fac,Set.of(right))).isEmpty(),right);
  denied("capability_denied",()->s.policies(new OperationWorkflow.Actor(appr,cell,fac,Set.of("m36:enrol"))));
  // no approved model => no enrolment
  denied("not_found",()->s.enrol(engineer(),new EnrolReq(UUID.randomUUID(),"SER-X",null,null,null,null,cmd())));
  var pending=s.proposeModel(engineer(),new ModelReq("V","M-"+UUID.randomUUID().toString().substring(0,6),"P",cmd()));
  denied("model_not_approved",()->s.enrol(engineer(),new EnrolReq(id(pending,"model_id"),"SER-Y",null,null,null,null,cmd())));
  // a fleet with no approved clock policy quarantines instead of assuming a tolerance
  var f=activeDevice(s,false);
  var r=reading(s,f.device(),"SRC-A","u1",Instant.now());
  assertEquals("QUARANTINED",r.get("status"));
  assertEquals("CLOCK_POLICY_MISSING",r.get("quarantine_reason"));
  assertEquals("UNKNOWN",s.devices(approver(appr),"ACTIVE",200).stream().filter(d->f.device().equals(d.get("device_id"))).findFirst().get().get("connectivity"));
 }

 @Test void fullLifecycleAcceptedReadingAuditAndOutbox(){
  pgOnly();var s=svc();var f=activeDevice(s,true);
  denied("not_found",()->s.associate(engineer(),new AssociationReq(UUID.randomUUID(),UUID.randomUUID(),"BED",Instant.now(),cmd())));
  UUID assoc=verifiedAssociation(s,f.device(),Instant.now().minusSeconds(3600));
  var r=reading(s,f.device(),"SRC-A","u1",Instant.now().minusSeconds(5));
  assertEquals("ACCEPTED",r.get("status"));
  assertEquals(assoc,r.get("association_id"));
  assertEquals("OBS-A",r.get("observation_code"));
  var adm=admin();
  assertEquals(1,adm.queryForObject("SELECT count(*) FROM medicuria_operations.m36_outbox WHERE entity_id=? AND event_type='m36.reading.accepted' AND payload->>'patientRef' IS NOT NULL",Integer.class,id(r,"reading_id")));
  assertEquals(1,s.audit(approver(appr),id(r,"reading_id"),50).size());
  assertEquals("CONNECTED",s.devices(approver(appr),"ACTIVE",200).stream().filter(d->f.device().equals(d.get("device_id"))).findFirst().get().get("connectivity"));
  // gateway redelivery of the same raw payload returns the original reading and writes no second row
  String dg=digest();
  Instant sent=Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
  var a1=s.ingest(gateway(),new IngestReq(f.device(),"SRC-A","1.0","u1",sent,"RAW-D",dg,cmd()));
  var a2=s.ingest(gateway(),new IngestReq(f.device(),"SRC-A","1.0","u1",sent,"RAW-D",dg,cmd()));
  assertEquals(a1.get("reading_id"),a2.get("reading_id"));
  // the same caller-supplied digest with a different value is refused, never silently dropped as a redelivery
  denied("raw_digest_conflict",()->s.ingest(gateway(),new IngestReq(f.device(),"SRC-A","1.5","u1",sent,"RAW-D",dg,cmd())));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.m36_readings WHERE device_id=? AND raw_digest=?",Integer.class,f.device(),dg));
  // command replay is idempotent; same command with a different body collides
  UUID c=cmd();String d2=digest();var ing=new IngestReq(f.device(),"SRC-A","2.0","u1",Instant.now(),"RAW-E",d2,c);
  assertEquals(s.ingest(gateway(),ing).get("reading_id"),s.ingest(gateway(),ing).get("reading_id"));
  denied("idempotency_collision",()->s.ingest(gateway(),new IngestReq(f.device(),"SRC-A","3.0","u1",Instant.now(),"RAW-E",d2,c)));
 }

 // H01 wrong patient: readings attribute by verified association at device time.
 private UUID patientOf(UUID assoc){return admin().queryForObject("SELECT patient_ref FROM medicuria_operations.m36_associations WHERE association_id=?",UUID.class,assoc);}

 @Test void h01DeviceReassignmentAttributesEachReadingToThePatientAssociatedAtDeviceTime(){
  pgOnly();var s=svc();var f=activeDevice(s,true);
  UUID first=verifiedAssociation(s,f.device(),Instant.now().minusSeconds(3600));
  denied("association_overlap",()->s.associate(engineer(),new AssociationReq(f.device(),UUID.randomUUID(),"BED-SYN-2",Instant.now(),cmd())));
  var before=reading(s,f.device(),"SRC-A","u1",Instant.now().minusSeconds(30));
  assertEquals(first,before.get("association_id"));
  s.associationAction(engineer(),first,new AssociationActionReq("END",cmd()));
  // ended, not yet reassigned: nothing is charted to anyone
  var gap=reading(s,f.device(),"SRC-A","u1",Instant.now().plusSeconds(1));
  assertEquals("QUARANTINED",gap.get("status"));assertEquals("NO_ASSOCIATION",gap.get("quarantine_reason"));
  UUID other=UUID.randomUUID();
  var pending=s.associate(engineer(),new AssociationReq(f.device(),other,"BED-SYN-2",Instant.now().plusSeconds(2),cmd()));
  // proposed but unverified: still quarantined, the new patient gets nothing
  var unverified=reading(s,f.device(),"SRC-A","u1",Instant.now().plusSeconds(3));
  assertEquals("NO_ASSOCIATION",unverified.get("quarantine_reason"));
  s.associationAction(approver(appr),id(pending,"association_id"),new AssociationActionReq("VERIFY",cmd()));
  var after=reading(s,f.device(),"SRC-A","u1",Instant.now().plusSeconds(4));
  assertEquals("ACCEPTED",after.get("status"));assertEquals(id(pending,"association_id"),after.get("association_id"));assertEquals(other,patientOf(id(after,"association_id")));
  // reassignment never moves the earlier reading to the new patient
  assertEquals(first,admin().queryForObject("SELECT association_id FROM medicuria_operations.m36_readings WHERE reading_id=?",UUID.class,id(before,"reading_id")));
  assertNotEquals(other,patientOf(first));
 }

 @Test void h01WrongIdAssociationRejectedChartsNothing(){
  pgOnly();var s=svc();var f=activeDevice(s,true);
  var a=s.associate(engineer(),new AssociationReq(f.device(),UUID.randomUUID(),"BED-SYN-1",Instant.now().minusSeconds(60),cmd()));
  s.associationAction(approver(appr),id(a,"association_id"),new AssociationActionReq("REJECT",cmd()));
  var r=reading(s,f.device(),"SRC-A","u1",Instant.now().minusSeconds(5));
  assertEquals("QUARANTINED",r.get("status"));assertEquals("NO_ASSOCIATION",r.get("quarantine_reason"));assertNull(r.get("association_id"));
 }

 /** M01 owns merge/unmerge. M36 keeps the patient_ref verified at association time, so neither direction may rewrite it. */
 @Test void h01MergeAndUnmergeCannotRewriteDeviceAttribution(){
  pgOnly();var s=svc();var f=activeDevice(s,true);
  UUID assoc=verifiedAssociation(s,f.device(),Instant.now().minusSeconds(3600));
  UUID source=patientOf(assoc);
  var r=reading(s,f.device(),"SRC-A","u1",Instant.now().minusSeconds(5));
  assertTrue(java.util.Arrays.stream(M36Service.class.getMethods()).noneMatch(m->m.getName().toLowerCase(java.util.Locale.ROOT).contains("merge")),"M36 exposes no merge path");
  // scoped runtime session: RLS admits the row, so only the immutability guard can refuse the rewrite
  var refused=assertThrows(java.sql.SQLException.class,()->{
   try(var c=runtime().getConnection()){
    c.setAutoCommit(false);
    try(var st=c.createStatement()){
     st.execute("SELECT set_config('medicuria.cell','"+cell+"',true),set_config('medicuria.facility','"+fac+"',true)");
     st.executeUpdate("UPDATE medicuria_operations.m36_associations SET patient_ref='"+UUID.randomUUID()+"' WHERE association_id='"+assoc+"'");
    }finally{c.rollback();}
   }
  });
  assertTrue(refused.getMessage().contains("m36_association_content_immutable"),refused.getMessage());
  assertEquals(source,patientOf(assoc));assertEquals(assoc,r.get("association_id"));
 }

 @Test void makerCheckerIsEnforcedAtServiceAndDatabase(){
  pgOnly();var s=svc();
  var m=s.proposeModel(engineer(),new ModelReq("V","M-"+UUID.randomUUID().toString().substring(0,6),"P",cmd()));
  var selfApprove=new OperationWorkflow.Actor(eng,cell,fac,Set.of("m36:model_decide"));
  denied("maker_checker_denied",()->s.decideModel(selfApprove,id(m,"model_id"),new DecisionReq("APPROVE",cmd())));
  assertThrows(DataAccessException.class,()->admin().update("UPDATE medicuria_operations.m36_device_models SET decision='APPROVED',decided_by=proposed_by,decided_at=now() WHERE model_id=?",id(m,"model_id")));
  s.decideModel(approver(appr),id(m,"model_id"),new DecisionReq("APPROVE",cmd()));
  denied("decision_already_made",()->s.decideModel(approver(appr2),id(m,"model_id"),new DecisionReq("REJECT",cmd())));
  // creator cannot activate their own enrolment
  var d=s.enrol(engineer(),new EnrolReq(id(m,"model_id"),"SER-"+UUID.randomUUID().toString().substring(0,8),"LOC",null,null,null,cmd()));
  var mp=s.proposeMapping(engineer(),id(d,"device_id"),new MappingReq("S","O","u",cmd()));
  denied("maker_checker_denied",()->s.decideMapping(new OperationWorkflow.Actor(eng,cell,fac,Set.of("m36:map_decide")),id(mp,"mapping_id"),new DecisionReq("APPROVE",cmd())));
  denied("approved_mapping_required",()->s.deviceAction(engineer(),id(d,"device_id"),new DeviceActionReq("MARK_MAPPED",1,null,null,cmd())));
  s.decideMapping(approver(appr),id(mp,"mapping_id"),new DecisionReq("APPROVE",cmd()));
  s.deviceAction(engineer(),id(d,"device_id"),new DeviceActionReq("MARK_MAPPED",1,null,null,cmd()));
  var engActivate=new OperationWorkflow.Actor(eng,cell,fac,Set.of("m36:activate"));
  denied("maker_checker_denied",()->s.deviceAction(engActivate,id(d,"device_id"),new DeviceActionReq("ACTIVATE",2,null,null,cmd())));
  denied("stale_version",()->s.deviceAction(approver(appr),id(d,"device_id"),new DeviceActionReq("ACTIVATE",1,null,null,cmd())));
  assertEquals("ACTIVE",s.deviceAction(approver(appr),id(d,"device_id"),new DeviceActionReq("ACTIVATE",2,null,null,cmd())).get("state"));
 }

 /** V1672, V1675: one person puts a device in service where the hospital chose it; the link, a held reading and the release each have a rule of their own. */
 @Test void onePersonMayEnrolADeviceWhereTheHospitalChoseIt(){
  pgOnly();var s=svc();oneMay("device_enrolment_needs_second_person");
  var alone=new OperationWorkflow.Actor(eng,cell,fac,Set.of("m36:model_decide","m36:map_decide","m36:activate","m36:verify","m36:ingest","m36:review","m36:lifecycle"));
  var m=s.proposeModel(engineer(),new ModelReq("V","M-"+UUID.randomUUID().toString().substring(0,6),"P",cmd()));
  s.decideModel(alone,id(m,"model_id"),new DecisionReq("APPROVE",cmd()));
  var d=s.enrol(engineer(),new EnrolReq(id(m,"model_id"),"SER-"+UUID.randomUUID().toString().substring(0,8),"LOC",null,null,null,cmd()));
  var mp=s.proposeMapping(engineer(),id(d,"device_id"),new MappingReq("S","O","u",cmd()));
  s.decideMapping(alone,id(mp,"mapping_id"),new DecisionReq("APPROVE",cmd()));
  s.deviceAction(engineer(),id(d,"device_id"),new DeviceActionReq("MARK_MAPPED",1,null,null,cmd()));
  assertEquals("ACTIVE",s.deviceAction(alone,id(d,"device_id"),new DeviceActionReq("ACTIVATE",2,null,null,cmd())).get("state"));
  for(String t:List.of("m36_device_models","m36_mappings","m36_devices"))
   assertEquals(0L,admin().queryForObject("SELECT count(*) FROM medicuria_operations."+t+" WHERE facility_id=? AND NOT single_person_allowed",Long.class,fac),t);
  assertEquals(3L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.m36_audit_events WHERE facility_id=? AND action='DEVICE_DECIDED_WITHOUT_SECOND_PERSON'",Long.class,fac),"the audit says it for each step");
  var a=s.associate(engineer(),new AssociationReq(id(d,"device_id"),UUID.randomUUID(),"BED-1",Instant.now().minusSeconds(600),cmd()));
  denied("maker_checker_denied",()->s.associationAction(alone,id(a,"association_id"),new AssociationActionReq("VERIFY",cmd())));
  assertThrows(DataAccessException.class,()->admin().update("UPDATE medicuria_operations.m36_associations SET state='ACTIVE',verified_by=created_by,verified_at=now(),single_person_allowed=true WHERE association_id=?",id(a,"association_id")),"the stamp follows the setting, not the writer");
  oneMay("device_patient_link_needs_second_person");
  assertEquals("ACTIVE",s.associationAction(alone,id(a,"association_id"),new AssociationActionReq("VERIFY",cmd())).get("state"));
  // no clock rule is approved here, so the reading is held; it is refused or released under its own rule
  var held=s.ingest(alone,new IngestReq(id(d,"device_id"),"S","12","u",Instant.now(),"RAW",UUID.randomUUID().toString().replace("-","").repeat(2),cmd()));
  assertEquals("QUARANTINED",held.get("status"));
  var release=new ReviewReq("RELEASE",id(a,"association_id"),"CHECKED",cmd());
  denied("reviewer_must_be_independent",()->s.review(alone,id(held,"reading_id"),release));
  oneMay("device_reading_needs_second_person");
  assertEquals("RELEASED",s.review(alone,id(held,"reading_id"),release).get("status"));
  s.deviceAction(alone,id(d,"device_id"),new DeviceActionReq("QUARANTINE",3,"CHECK",null,cmd()));
  denied("maker_checker_denied",()->s.deviceAction(alone,id(d,"device_id"),new DeviceActionReq("RELEASE",4,null,null,cmd())));
  assertThrows(DataAccessException.class,()->admin().update("UPDATE medicuria_operations.m36_devices SET state='ACTIVE',version=version+1,state_reason=NULL WHERE device_id=?",id(d,"device_id")),"the database asks for another person too");
  oneMay("device_release_needs_second_person");
  assertEquals("ACTIVE",s.deviceAction(alone,id(d,"device_id"),new DeviceActionReq("RELEASE",4,null,null,cmd())).get("state"));
  assertEquals(6L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.m36_audit_events WHERE facility_id=? AND action='DEVICE_DECIDED_WITHOUT_SECOND_PERSON'",Long.class,fac));
 }
 /** Switches one rule off, as the migration or an earlier agreed change left it. */
 private void oneMay(String key){
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M29',?,'0'::jsonb,?)",cell,fac,key,UUID.randomUUID());
 }

 @Test void associationNeedsIndependentVerifierOneOpenPerDeviceAndNoOverlap(){
  pgOnly();var s=svc();var f=activeDevice(s,true);
  var a=s.associate(engineer(),new AssociationReq(f.device(),UUID.randomUUID(),"BED-1",Instant.now().minusSeconds(600),cmd()));
  var engVerify=new OperationWorkflow.Actor(eng,cell,fac,Set.of("m36:verify"));
  denied("maker_checker_denied",()->s.associationAction(engVerify,id(a,"association_id"),new AssociationActionReq("VERIFY",cmd())));
  denied("association_overlap",()->s.associate(engineer(),new AssociationReq(f.device(),UUID.randomUUID(),"BED-2",Instant.now(),cmd())));
  s.associationAction(approver(appr),id(a,"association_id"),new AssociationActionReq("VERIFY",cmd()));
  denied("invalid_state_transition",()->s.associationAction(approver(appr),id(a,"association_id"),new AssociationActionReq("VERIFY",cmd())));
  // retire is blocked while a patient is associated
  denied("open_association_must_end_first",()->s.deviceAction(approver(appr),f.device(),new DeviceActionReq("RETIRE",3,"END_OF_LIFE",null,cmd())));
  var ended=s.associationAction(engineer(),id(a,"association_id"),new AssociationActionReq("END",cmd()));
  assertEquals("ENDED",ended.get("state"));
  // a new association may not start before the previous one ended
  denied("association_overlap",()->s.associate(engineer(),new AssociationReq(f.device(),UUID.randomUUID(),"BED-3",Instant.now().minusSeconds(1200),cmd())));
  // database refuses a second open association directly (partial unique + overlap trigger)
  var b=s.associate(engineer(),new AssociationReq(f.device(),UUID.randomUUID(),"BED-4",Instant.now().plusSeconds(1),cmd()));
  assertEquals("PENDING_VERIFICATION",b.get("state"));
  assertThrows(DataAccessException.class,()->admin().update("UPDATE medicuria_operations.m36_associations SET verified_by=created_by,state='ACTIVE',verified_at=now() WHERE association_id=?",id(b,"association_id")));
 }

 @Test void unsafeReadingsQuarantineAndReviewRulesHold(){
  pgOnly();var s=svc();var f=activeDevice(s,true);
  UUID assoc=verifiedAssociation(s,f.device(),Instant.now().minusSeconds(3600));
  var unit=reading(s,f.device(),"SRC-A","other-unit",Instant.now());
  assertEquals("UNIT_MISMATCH",unit.get("quarantine_reason"));
  var nomap=reading(s,f.device(),"SRC-UNMAPPED","u1",Instant.now());
  assertEquals("NO_MAPPING",nomap.get("quarantine_reason"));
  var skew=reading(s,f.device(),"SRC-A","u1",Instant.now().minusSeconds(3600));
  assertEquals("CLOCK_SKEW_EXCEEDED",skew.get("quarantine_reason"));
  var future=reading(s,f.device(),"SRC-A","u1",Instant.now().plusSeconds(3600));
  assertEquals("CLOCK_SKEW_EXCEEDED",future.get("quarantine_reason"));
  assertEquals("CLOCK_SKEW_EXCEEDED",reading(s,f.device(),"SRC-A","u1",Instant.now().minusSeconds(7200)).get("quarantine_reason"));
  // unit/mapping faults can only be rejected; no invented conversion
  denied("reading_reason_not_releasable",()->s.review(approver(appr),id(unit,"reading_id"),new ReviewReq("RELEASE",assoc,"OK_NOTE",cmd())));
  denied("reading_reason_not_releasable",()->s.review(approver(appr),id(nomap,"reading_id"),new ReviewReq("RELEASE",assoc,"OK_NOTE",cmd())));
  // ingester cannot review their own reading
  var gwReview=new OperationWorkflow.Actor(gw,cell,fac,Set.of("m36:review"));
  denied("reviewer_must_be_independent",()->s.review(gwReview,id(skew,"reading_id"),new ReviewReq("REJECT",null,"SELF_NOTE",cmd())));
  // release needs a verified association covering the device time
  denied("verified_association_required",()->s.review(approver(appr),id(skew,"reading_id"),new ReviewReq("RELEASE",null,"CHECKED",cmd())));
  denied("verified_association_required",()->s.review(approver(appr),id(skew,"reading_id"),new ReviewReq("RELEASE",UUID.randomUUID(),"CHECKED",cmd())));
  var released=s.review(approver(appr),id(skew,"reading_id"),new ReviewReq("RELEASE",assoc,"CLOCK_CHECKED_BY_ENGINEER",cmd()));
  assertEquals("RELEASED",released.get("status"));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.m36_outbox WHERE entity_id=? AND event_type='m36.reading.released'",Integer.class,id(skew,"reading_id")));
  denied("invalid_state_transition",()->s.review(approver(appr),id(skew,"reading_id"),new ReviewReq("REJECT",null,"AGAIN",cmd())));
  assertEquals("REJECTED",s.review(approver(appr),id(unit,"reading_id"),new ReviewReq("REJECT",null,"UNIT_NOT_APPROVED",cmd())).get("status"));
  assertEquals(3,s.readings(approver(appr),"QUARANTINED",f.device(),50).size());
 }

 @Test void readingWithoutVerifiedAssociationQuarantinesAndCanBeReleasedOnlyAgainstACoveringOne(){
  pgOnly();var s=svc();var f=activeDevice(s,true);
  var r=reading(s,f.device(),"SRC-A","u1",Instant.now().minusSeconds(10));
  assertEquals("NO_ASSOCIATION",r.get("quarantine_reason"));
  assertNull(r.get("association_id"));
  // an UNVERIFIED association does not count
  var pending=s.associate(engineer(),new AssociationReq(f.device(),UUID.randomUUID(),"BED-1",Instant.now().minusSeconds(60),cmd()));
  denied("verified_association_required",()->s.review(approver(appr),id(r,"reading_id"),new ReviewReq("RELEASE",id(pending,"association_id"),"NOTE_A",cmd())));
  s.associationAction(approver(appr),id(pending,"association_id"),new AssociationActionReq("VERIFY",cmd()));
  var rel=s.review(approver(appr),id(r,"reading_id"),new ReviewReq("RELEASE",id(pending,"association_id"),"NOTE_A",cmd()));
  assertEquals("RELEASED",rel.get("status"));
  // a reading older than the association start can never be bound to it
  var old=reading(s,f.device(),"SRC-A","u1",Instant.now().minusSeconds(100));
  assertEquals("NO_ASSOCIATION",old.get("quarantine_reason"));
  denied("verified_association_required",()->s.review(approver(appr),id(old,"reading_id"),new ReviewReq("RELEASE",id(pending,"association_id"),"NOTE_B",cmd())));
  // the database independently refuses an out-of-window release
  assertThrows(DataAccessException.class,()->admin().update("UPDATE medicuria_operations.m36_readings SET status='RELEASED',association_id=?,reviewed_by=?,reviewed_at=now(),review_note_code='X' WHERE reading_id=?",id(pending,"association_id"),appr,id(old,"reading_id")));
 }

 @Test void quarantinedOrRetiredDevicesNeverProduceAcceptedReadings(){
  pgOnly();var s=svc();var f=activeDevice(s,true);
  verifiedAssociation(s,f.device(),Instant.now().minusSeconds(3600));
  denied("reason_required",()->s.deviceAction(engineer(),f.device(),new DeviceActionReq("QUARANTINE",3,null,null,cmd())));
  var q=s.deviceAction(engineer(),f.device(),new DeviceActionReq("QUARANTINE",3,"SUSPECT_DRIFT",null,cmd()));
  assertEquals("QUARANTINED",q.get("state"));
  assertEquals("DEVICE_NOT_ACTIVE",reading(s,f.device(),"SRC-A","u1",Instant.now()).get("quarantine_reason"));
  // the actor who quarantined cannot also release; an independent one can
  var sameRelease=new OperationWorkflow.Actor(eng,cell,fac,Set.of("m36:activate"));
  denied("maker_checker_denied",()->s.deviceAction(sameRelease,f.device(),new DeviceActionReq("RELEASE",4,null,null,cmd())));
  assertEquals("ACTIVE",s.deviceAction(approver(appr),f.device(),new DeviceActionReq("RELEASE",4,null,null,cmd())).get("state"));
  assertEquals("ACCEPTED",reading(s,f.device(),"SRC-A","u1",Instant.now()).get("status"));
  // retiring the model fails closed for ingest even while the device is ACTIVE
  s.decideModel(approver(appr),f.model(),new DecisionReq("RETIRE",cmd()));
  assertEquals("DEVICE_NOT_ACTIVE",reading(s,f.device(),"SRC-A","u1",Instant.now()).get("quarantine_reason"));
  // terminal retire
  var assocId=s.associations(approver(appr),f.device(),10).getFirst().get("association_id");
  s.associationAction(engineer(),(UUID)assocId,new AssociationActionReq("END",cmd()));
  var cur=s.device(approver(appr),f.device());
  var retired=s.deviceAction(approver(appr),f.device(),new DeviceActionReq("RETIRE",((Number)cur.get("version")).longValue(),"END_OF_LIFE",null,cmd()));
  assertEquals("RETIRED",retired.get("state"));
  denied("invalid_state_transition",()->s.deviceAction(approver(appr),f.device(),new DeviceActionReq("RELEASE",((Number)retired.get("version")).longValue(),null,null,cmd())));
  denied("device_retired",()->reading(s,f.device(),"SRC-A","u1",Instant.now()));
  assertThrows(DataAccessException.class,()->admin().update("UPDATE medicuria_operations.m36_devices SET state='ACTIVE',version=version+1 WHERE device_id=?",f.device()));
 }

 @Test void gatewayDiagnosticsAreInsertOnlyAndConnectivityIsPolicyDriven(){
  pgOnly();var s=svc();
  var g=s.createGateway(engineer(),new GatewayReq("GW-"+UUID.randomUUID().toString().substring(0,8),"LOC-WARD",cmd()));
  UUID gid=id(g,"gateway_id");
  denied("invalid_gateway_report",()->s.reportGateway(gateway(),gid,new GatewayReportReq("ERROR",3,1,null,null,null,null,cmd())));
  denied("not_found",()->s.reportGateway(gateway(),UUID.randomUUID(),new GatewayReportReq("OK",0,0,null,null,null,null,cmd())));
  var rep=s.reportGateway(gateway(),gid,new GatewayReportReq("DEGRADED",7,2,Instant.now().minusSeconds(30),-4,"FW-1.2","LINK_FLAP",cmd()));
  assertEquals("DEGRADED",rep.get("status_code"));
  var row=s.gateways(approver(appr),200).stream().filter(x->gid.equals(x.get("gateway_id"))).findFirst().get();
  assertEquals(7,row.get("queue_depth"));
  assertTrue(Set.of("UNKNOWN","CONNECTED").contains(row.get("connectivity")));
  assertThrows(DataAccessException.class,()->new JdbcTemplate(runtime()).update("UPDATE medicuria_operations.m36_gateway_reports SET queue_depth=0"));
 }

 // ---------- M36-S05 "Run authorized diagnostic" ----------
 private final UUID op=UUID.randomUUID();
 private OperationWorkflow.Actor operator(){return new OperationWorkflow.Actor(op,cell,fac,Set.of("m36:read","m36:diagnose"));}
 /** SYNTHETIC gateway: a fresh Ed25519 key pair that exists only in this test. */
 private record Gw(UUID id,UUID key,java.security.KeyPair pair){}
 private M36Service svc(int timeoutSeconds){
  var ds=runtime();
  return new M36Service(new JdbcTemplate(ds),new DataSourceTransactionManager(ds),JsonMapper.builder().build(),"medicuria_operations_runtime",timeoutSeconds);
 }
 private static java.security.KeyPair pair(){
  try{return java.security.KeyPairGenerator.getInstance("Ed25519").generateKeyPair();}catch(java.security.GeneralSecurityException e){throw new IllegalStateException(e);}
 }
 private Gw keyedGateway(M36Service s){
  UUID gid=id(s.createGateway(engineer(),new GatewayReq("GW-"+UUID.randomUUID().toString().substring(0,8),"LOC-WARD",cmd())),"gateway_id");
  var kp=pair();
  var k=s.proposeGatewayKey(gateway(),gid,new GatewayKeyReq(Base64.getEncoder().encodeToString(kp.getPublic().getEncoded()),cmd()));
  s.decideGatewayKey(approver(appr),id(k,"key_id"),new DecisionReq("APPROVE",cmd()));
  return new Gw(gid,id(k,"key_id"),kp);
 }
 private GatewayReportReq signed(Gw g,UUID signedFor,UUID diagnostic,String challenge,String status,java.security.KeyPair with,UUID command){
  Instant last=Instant.ofEpochMilli(System.currentTimeMillis()-30_000);String err="OK".equals(status)?null:"LINK_FLAP";
  var r=new GatewayReportReq(status,7,2,last,-4,"FW-1.2",err,command,diagnostic,g.key(),null);
  try{
   var s=java.security.Signature.getInstance("Ed25519");s.initSign(with.getPrivate());
   s.update(M36Service.diagnosticSigningText(cell,fac,signedFor,challenge,r).getBytes(java.nio.charset.StandardCharsets.UTF_8));
   return new GatewayReportReq(status,7,2,last,-4,"FW-1.2",err,command,diagnostic,g.key(),Base64.getEncoder().encodeToString(s.sign()));
  }catch(java.security.GeneralSecurityException e){throw new IllegalStateException(e);}
 }
 private GatewayReportReq signed(Gw g,Map<String,Object> claim,String status){
  return signed(g,g.id(),id(claim,"diagnostic_id"),(String)claim.get("challenge"),status,g.pair(),cmd());
 }
 private String diagState(M36Service s,UUID gateway,UUID diagnostic){
  return (String)s.diagnostics(operator(),gateway,50).stream().filter(x->diagnostic.equals(x.get("diagnostic_id"))).findFirst().orElseThrow().get("state");
 }
 private List<String> actions(String table,String column,UUID entity){
  return admin().queryForList("SELECT "+column+" FROM medicuria_operations."+table+" WHERE entity_id=? ORDER BY "+(table.endsWith("outbox")?"created_at":"occurred_at"),String.class,entity);
 }

 @Test void diagnosticRequestIsNotAResultUntilTheGatewayReturnsACorrelatedSignedReport(){
  pgOnly();var s=svc();var g=keyedGateway(s);UUID request=cmd();
  var d=s.requestDiagnostic(operator(),g.id(),new DiagnosticReq(request));UUID did=id(d,"diagnostic_id");
  assertEquals("REQUESTED",d.get("state"));assertNull(d.get("report_id"));
  assertFalse(d.containsKey("challenge"));
  assertTrue(s.gatewayReports(operator(),g.id(),50).isEmpty());                         // a request stores no report
  assertEquals(did,id(s.requestDiagnostic(operator(),g.id(),new DiagnosticReq(request)),"diagnostic_id")); // same command, same request
  denied("diagnostic_already_open",()->s.requestDiagnostic(operator(),g.id(),new DiagnosticReq(cmd())));
  var claim=s.claimDiagnostic(gateway(),g.id(),new DiagnosticReq(cmd()));
  assertEquals(did,id(claim,"diagnostic_id"));
  assertEquals(claim.get("challenge"),s.claimDiagnostic(gateway(),g.id(),new DiagnosticReq(cmd())).get("challenge")); // lost pickup response
  assertEquals("PICKED_UP",diagState(s,g.id(),did));
  // an ordinary heartbeat never answers a diagnostic
  s.reportGateway(gateway(),g.id(),new GatewayReportReq("OK",0,0,null,null,null,null,cmd()));
  assertEquals("PICKED_UP",diagState(s,g.id(),did));
  var result=signed(g,claim,"DEGRADED");
  var rep=s.reportGateway(gateway(),g.id(),result);
  assertEquals(did,rep.get("diagnostic_id"));
  assertEquals(rep.get("report_id"),s.reportGateway(gateway(),g.id(),result).get("report_id"));        // same command replay
  var redelivered=new GatewayReportReq(result.statusCode(),result.queueDepth(),result.retryCount(),result.lastDeliveryAt(),result.clockDriftSeconds(),
   result.firmwareRef(),result.errorCode(),cmd(),did,g.key(),result.signature());
  assertEquals(rep.get("report_id"),s.reportGateway(gateway(),g.id(),redelivered).get("report_id"));   // redelivery under a new command
  denied("diagnostic_closed",()->s.reportGateway(gateway(),g.id(),signed(g,claim,"OK")));              // a different result cannot replace it
  var seen=s.diagnostics(operator(),g.id(),50).getFirst();
  assertEquals("OBSERVED",seen.get("state"));assertEquals("DEGRADED",seen.get("status_code"));assertEquals(7,seen.get("queue_depth"));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.m36_gateway_reports WHERE diagnostic_id=?",Integer.class,did));
  assertEquals(List.of("REQUEST","PICK_UP","RESULT"),actions("m36_audit_events","action",did));
  assertEquals(List.of("m36.diagnostic.requested","m36.diagnostic.picked_up","m36.diagnostic.observed"),actions("m36_outbox","event_type",did));
  assertTrue(s.claimDiagnostic(gateway(),g.id(),new DiagnosticReq(cmd())).isEmpty());
  // a gateway-reported error closes the next request as FAILED, distinct from a timeout
  UUID second=id(s.requestDiagnostic(operator(),g.id(),new DiagnosticReq(cmd())),"diagnostic_id");
  s.reportGateway(gateway(),g.id(),signed(g,s.claimDiagnostic(gateway(),g.id(),new DiagnosticReq(cmd())),"ERROR"));
  assertEquals("FAILED",diagState(s,g.id(),second));
 }
 @Test void offlineGatewayTimesOutAndALateSignedResultIsRefused()throws Exception{
  pgOnly();var s=svc(1);var g=keyedGateway(s);
  UUID never=id(s.requestDiagnostic(operator(),g.id(),new DiagnosticReq(cmd())),"diagnostic_id");
  Thread.sleep(1200);
  assertEquals("TIMED_OUT",diagState(s,g.id(),never));                                  // read model, before anything touches the row
  assertTrue(s.claimDiagnostic(gateway(),g.id(),new DiagnosticReq(cmd())).isEmpty());   // an expired request is never run
  assertEquals(List.of("REQUEST","TIME_OUT"),actions("m36_audit_events","action",never));
  assertEquals(List.of("m36.diagnostic.requested","m36.diagnostic.timed_out"),actions("m36_outbox","event_type",never));
  var slow=svc(3);UUID late=id(slow.requestDiagnostic(operator(),g.id(),new DiagnosticReq(cmd())),"diagnostic_id");
  var claim=slow.claimDiagnostic(gateway(),g.id(),new DiagnosticReq(cmd()));assertEquals(late,id(claim,"diagnostic_id"));
  Thread.sleep(3200);
  denied("diagnostic_expired",()->slow.reportGateway(gateway(),g.id(),signed(g,claim,"OK")));
  assertTrue(slow.gatewayReports(operator(),g.id(),50).isEmpty());
  assertEquals("TIMED_OUT",admin().queryForObject("SELECT state FROM medicuria_operations.m36_gateway_diagnostics WHERE diagnostic_id=?",String.class,late));
  assertEquals(List.of("REQUEST","PICK_UP","TIME_OUT"),actions("m36_audit_events","action",late));
 }
 @Test void ineligibleActorsUnapprovedKeysAndForgedResultsAreRefused(){
  pgOnly();var s=svc();var g=keyedGateway(s);var other=keyedGateway(s);
  denied("capability_denied",()->s.requestDiagnostic(engineer(),g.id(),new DiagnosticReq(cmd())));   // enrols devices, may not run diagnostics
  denied("capability_denied",()->s.requestDiagnostic(gateway(),g.id(),new DiagnosticReq(cmd())));    // a gateway cannot ask itself
  denied("capability_denied",()->s.claimDiagnostic(operator(),g.id(),new DiagnosticReq(cmd())));
  denied("idempotency_key_required",()->s.requestDiagnostic(operator(),g.id(),new DiagnosticReq(null)));
  var foreign=new OperationWorkflow.Actor(UUID.randomUUID(),cell,otherFac,Set.of("m36:read","m36:diagnose","m36:gateway"));
  denied("not_found",()->s.requestDiagnostic(foreign,g.id(),new DiagnosticReq(cmd())));
  UUID unkeyed=id(s.createGateway(engineer(),new GatewayReq("GW-"+UUID.randomUUID().toString().substring(0,8),"LOC-WARD",cmd())),"gateway_id");
  denied("gateway_key_required",()->s.requestDiagnostic(operator(),unkeyed,new DiagnosticReq(cmd())));
  denied("invalid_gateway_key",()->s.proposeGatewayKey(gateway(),unkeyed,new GatewayKeyReq("not-a-key",cmd())));
  var selfApproved=s.proposeGatewayKey(gateway(),unkeyed,new GatewayKeyReq(Base64.getEncoder().encodeToString(pair().getPublic().getEncoded()),cmd()));
  denied("maker_checker_denied",()->s.decideGatewayKey(new OperationWorkflow.Actor(gw,cell,fac,Set.of("m36:policy_decide")),id(selfApproved,"key_id"),new DecisionReq("APPROVE",cmd())));
  denied("gateway_key_required",()->s.requestDiagnostic(operator(),unkeyed,new DiagnosticReq(cmd())));
  // the requester may not also act as the gateway, even when holding both permissions
  var both=new OperationWorkflow.Actor(UUID.randomUUID(),cell,fac,Set.of("m36:read","m36:diagnose","m36:gateway"));
  UUID own=id(s.requestDiagnostic(both,other.id(),new DiagnosticReq(cmd())),"diagnostic_id");
  denied("requester_cannot_report",()->s.claimDiagnostic(both,other.id(),new DiagnosticReq(cmd())));
  var otherClaim=s.claimDiagnostic(gateway(),other.id(),new DiagnosticReq(cmd()));
  denied("requester_cannot_report",()->s.reportGateway(both,other.id(),signed(other,otherClaim,"OK")));

  UUID did=id(s.requestDiagnostic(operator(),g.id(),new DiagnosticReq(cmd())),"diagnostic_id");
  String stored=admin().queryForObject("SELECT challenge FROM medicuria_operations.m36_gateway_diagnostics WHERE diagnostic_id=?",String.class,did);
  denied("diagnostic_not_picked_up",()->s.reportGateway(gateway(),g.id(),signed(g,g.id(),did,stored,"OK",g.pair(),cmd())));
  var claim=s.claimDiagnostic(gateway(),g.id(),new DiagnosticReq(cmd()));
  denied("diagnostic_signature_rejected",()->s.reportGateway(gateway(),g.id(),signed(g,g.id(),did,stored,"OK",pair(),cmd())));                 // wrong private key
  denied("diagnostic_signature_rejected",()->s.reportGateway(gateway(),g.id(),signed(g,g.id(),did,"0".repeat(64),"OK",g.pair(),cmd())));       // wrong challenge
  denied("diagnostic_signature_rejected",()->s.reportGateway(gateway(),g.id(),signed(g,other.id(),did,stored,"OK",g.pair(),cmd())));           // signed for another gateway
  var ok=signed(g,claim,"OK");
  denied("diagnostic_signature_rejected",()->s.reportGateway(gateway(),g.id(),new GatewayReportReq("OK",0,ok.retryCount(),ok.lastDeliveryAt(),
   ok.clockDriftSeconds(),ok.firmwareRef(),null,cmd(),did,g.key(),ok.signature())));                                                            // altered content
  denied("diagnostic_signature_rejected",()->s.reportGateway(gateway(),g.id(),new GatewayReportReq("OK",7,2,ok.lastDeliveryAt(),
   -4,"FW-1.2",null,cmd(),did,other.key(),ok.signature())));                                                                                    // another gateway's key id
  denied("not_found",()->s.reportGateway(gateway(),g.id(),signed(g,g.id(),own,stored,"OK",g.pair(),cmd())));                                    // another gateway's request
  denied("invalid_gateway_report",()->s.reportGateway(gateway(),g.id(),new GatewayReportReq("OK",0,0,null,null,null,null,cmd(),did,null,null)));// correlated but unsigned
  assertEquals("PICKED_UP",diagState(s,g.id(),did));
  assertTrue(s.gatewayReports(operator(),g.id(),50).isEmpty());
  // retiring the key stops results signed by it
  s.decideGatewayKey(approver(appr),g.key(),new DecisionReq("RETIRE",cmd()));
  denied("diagnostic_signature_rejected",()->s.reportGateway(gateway(),g.id(),ok));
  // the runtime role cannot close a diagnostic without a signed report, extend its deadline or delete it
  var ds=runtime();var j=new JdbcTemplate(ds);var tx=new org.springframework.transaction.support.TransactionTemplate(new DataSourceTransactionManager(ds));
  for(String sql:List.of("UPDATE medicuria_operations.m36_gateway_diagnostics SET state='OBSERVED',closed_at=clock_timestamp() WHERE diagnostic_id='"+did+"'",
    "UPDATE medicuria_operations.m36_gateway_diagnostics SET state='TIMED_OUT',closed_at=clock_timestamp() WHERE diagnostic_id='"+did+"'",
    "UPDATE medicuria_operations.m36_gateway_diagnostics SET expires_at=expires_at+interval '1 minute' WHERE diagnostic_id='"+did+"'",
    "DELETE FROM medicuria_operations.m36_gateway_diagnostics WHERE diagnostic_id='"+did+"'"))
   assertThrows(DataAccessException.class,()->tx.execute(x->{
    j.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,cell.toString());
    j.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,fac.toString());
    return j.update(sql);}),sql);
 }
 @Test void concurrentDiagnosticRequestsOpenExactlyOne()throws Exception{
  pgOnly();var s=svc();var g=keyedGateway(s);
  var pool=java.util.concurrent.Executors.newFixedThreadPool(4);
  try{
   var all=new ArrayList<java.util.concurrent.Future<String>>();
   for(int i=0;i<4;i++)all.add(pool.submit(()->{
    try{s.requestDiagnostic(operator(),g.id(),new DiagnosticReq(cmd()));return "opened";}catch(WorkflowViolation e){return e.getMessage();}}));
   var results=new ArrayList<String>();for(var f:all)results.add(f.get());
   assertEquals(1,Collections.frequency(results,"opened"));assertEquals(3,Collections.frequency(results,"diagnostic_already_open"));
  }finally{pool.shutdownNow();}
 }

 @Test void tenantAndFacilityIsolationAndRuntimeRoleLimits(){
  pgOnly();var s=svc();var f=activeDevice(s,true);
  var foreign=new OperationWorkflow.Actor(UUID.randomUUID(),cell,otherFac,Set.of("m36:read","m36:lifecycle","m36:review","m36:ingest"));
  assertTrue(s.devices(foreign,null,200).isEmpty());
  denied("not_found",()->s.device(foreign,f.device()));
  denied("not_found",()->s.deviceAction(foreign,f.device(),new DeviceActionReq("RETIRE",3,"X_REASON",null,cmd())));
  denied("not_found",()->s.ingest(foreign,new IngestReq(f.device(),"SRC-A","1","u1",Instant.now(),"R",digest(),cmd())));
  denied("capability_denied",()->s.devices(new OperationWorkflow.Actor(eng,cell,fac,Set.of("m36:ingest")),null,10));
  // no row of this module can be deleted by the runtime role
  var ds=runtime();var j=new JdbcTemplate(ds);
  assertThrows(DataAccessException.class,()->j.update("DELETE FROM medicuria_operations.m36_devices"));
  // FORCE RLS: without a scope the runtime role sees nothing
  assertEquals(0,j.queryForObject("SELECT count(*) FROM medicuria_operations.m36_devices",Integer.class));
  assertEquals(0,admin().queryForObject("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_operations' AND c.relname LIKE 'm36_%' AND c.relkind='r' AND NOT(c.relrowsecurity AND c.relforcerowsecurity)",Integer.class));
  assertEquals(13,admin().queryForObject("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_operations' AND c.relname LIKE 'm36_%' AND c.relkind='r'",Integer.class));
 }
}
