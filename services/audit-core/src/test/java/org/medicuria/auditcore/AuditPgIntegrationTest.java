package org.medicuria.auditcore;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.auditcore.Rules.*;

/** Synthetic source attestations only. No clinical records or hospital signers. */
class AuditPgIntegrationTest {
 private static final UUID CELL=UUID.fromString("34000000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("34000000-0000-4000-8000-000000000002");
 private static final UUID SOURCE=UUID.fromString("34000000-0000-4000-8000-000000000003");
 private static final UUID INGESTOR=UUID.fromString("34000000-0000-4000-8000-000000000004");
 private static final UUID REVIEWER=UUID.fromString("34000000-0000-4000-8000-000000000005");
 private static final UUID ISSUER=UUID.fromString("34000000-0000-4000-8000-000000000006");
 private static final UUID SUBJECT=UUID.fromString("34000000-0000-4000-8000-000000000007");
 private JdbcTemplate admin;private AuditStore store;
 private Actor ingest,read,search,timeline,request,review,manifest,requestRetention,reviewRetention,holds;
 private static UUID key(){return UUID.randomUUID();}
 private DriverManagerDataSource ds(String user,String password){
  return new DriverManagerDataSource(System.getenv("MEDICURIA_AUDIT_TEST_JDBC_URL"),user,password);
 }
 private JdbcTemplate runtimeJdbc;
 private Actor actor(UUID id,String permission){return new Actor(id,CELL,FAC,Set.of(permission));}
 private static Map<String,Object> body(AuditStore.Reply r){
  @SuppressWarnings("unchecked")Map<String,Object> b=(Map<String,Object>)r.body();return b;
 }
 private static UUID id(AuditStore.Reply r){return UUID.fromString((String)body(r).get("id"));}
 private Ingest event(UUID stream,long seq){
  return new Ingest(stream,SOURCE,key(),INGESTOR,SUBJECT,seq,"CLINICAL_NOTE_SIGNED","SUCCESS",
   "a".repeat(64),key(),Instant.now().truncatedTo(ChronoUnit.MICROS));
 }
 @BeforeEach void setup() throws Exception {
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_AUDIT_PG_TEST")));
  var root=ds(System.getenv("MEDICURIA_AUDIT_TEST_ADMIN_USER"),
   System.getenv("MEDICURIA_AUDIT_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(root);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_audit_runtime') "+
   "THEN CREATE ROLE medicuria_audit_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS "+
   "NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm34-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_audit CASCADE");
  try(Connection c=root.getConnection();Statement s=c.createStatement()){
   s.execute(Files.readString(Path.of("db","migration","V001__m34_audit_provenance_evidence.sql")));
   s.execute(Files.readString(Path.of("db","migration","V002__m34_attested_envelope_and_chain_guards.sql")));
   s.execute(Files.readString(Path.of("db","migration","V003__m34_evidence_admission_integrity.sql")));
   s.execute(Files.readString(Path.of("db","migration","V004__m34_legal_hold_placement.sql")));
   s.execute(Files.readString(Path.of("db","migration","V008__m34_local_sealing.sql")));
   s.execute(Files.readString(Path.of("db","migration","V009__m34_activity_log.sql")));
   s.execute(Files.readString(Path.of("db","migration","V012__m34_who_reviews_exports_holds_and_retention.sql")));
  }
  // These tests stand in for an outside proof publisher, so this hospital has switched local sealing off.
  localSealing(1,false);
  var runtime=ds("medicuria_audit_runtime","m34-ci-only");
  runtimeJdbc=new JdbcTemplate(runtime);   // one connection for both, as in the service: the scope of a transaction lives on it
  store=new AuditStore(runtimeJdbc,JsonMapper.builder().build(),
   new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_audit_runtime");
  ingest=actor(INGESTOR,"m34:ingest");read=actor(INGESTOR,"m34:read");
  search=actor(INGESTOR,"m34:search");timeline=actor(INGESTOR,"m34:timeline");
  request=actor(INGESTOR,"m34:export_request");review=actor(REVIEWER,"m34:export_review");
  manifest=actor(REVIEWER,"m34:manifest_read");
  requestRetention=actor(INGESTOR,"m34:retention_request");
  reviewRetention=actor(REVIEWER,"m34:retention_review");holds=actor(REVIEWER,"m34:hold_read");
 }
 private void localSealing(int version,boolean on){
  admin.update("INSERT INTO medicuria_audit.sealing_settings(cell_id,facility_id,version,local_sealing,changed_by,reason) VALUES(?,?,?,?,?,'synthetic setting change')",
   CELL,FAC,version,on,ISSUER);
 }
 @Test void localSealingAdmitsRecordsWithoutAnOutsidePublisherAndKeepsTheChain(){
  UUID stream=key();var waiting=event(stream,1);
  assertEquals("audit_attestation_required",assertThrows(Problem.class,()->store.ingest(ingest,key(),waiting)).code());
  var runtime=new JdbcTemplate(ds("medicuria_audit_runtime","m34-ci-only"));
  assertThrows(DataAccessException.class,()->runtime.update("INSERT INTO medicuria_audit.ingest_attestations(proof_id) VALUES(?)",key()));
  localSealing(2,true);
  UUID cmd=key();
  var first=store.ingest(ingest,cmd,waiting);
  assertEquals(id(first).toString(),String.valueOf(body(store.ingest(ingest,cmd,waiting)).get("id")),"a retry admits nothing twice");
  store.ingest(ingest,key(),event(stream,2));
  assertEquals("stale_source_sequence",assertThrows(Problem.class,()->store.ingest(ingest,key(),event(stream,5))).code());
  assertEquals(Boolean.TRUE,store.verify(timeline,stream).get("verified"));
  assertEquals(2,admin.queryForObject("SELECT count(*) FROM medicuria_audit.ingest_attestations WHERE issuer='LOCAL_SEAL'",Integer.class));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_audit.sealing_settings SET local_sealing=false"));
 }
 private void proof(Ingest e){
  admin.update("INSERT INTO medicuria_audit.ingest_attestations(proof_id,cell_id,facility_id,"+
   "source_id,source_event_id,stream_id,sequence,payload_sha256,issuer,approved_by,"+
   "valid_from,valid_until,source_actor,subject_ref,event_action,event_outcome,occurred_at,envelope_sha256) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?,"+
   "clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '2 hours',?,?,?,?,?,?)",
   e.proofId(),CELL,FAC,e.sourceId(),e.sourceEventId(),e.streamId(),e.sequence(),
   e.payloadSha256(),"synthetic-audit-issuer",ISSUER,e.sourceActor(),e.subjectRef(),
   e.action(),e.outcome(),Timestamp.from(e.occurredAt()),AuditStore.envelope(e));
 }
 private AuditStore.Reply accepted(Ingest e){
  proof(e);
  return store.ingest(ingest,key(),e);
 }
 @Test void exactAttestationAndAppendOnlyHashChainWithForcedRls(){
  UUID stream=key();var event=event(stream,1);
  assertEquals("audit_attestation_required",assertThrows(Problem.class,()->
   store.ingest(ingest,key(),event)).code());
  proof(event);
  UUID cmd=key();
  var first=store.ingest(ingest,cmd,event);
  var again=store.ingest(ingest,cmd,event);
  assertEquals(id(first).toString(),String.valueOf(body(again).get("id")));
  assertTrue(Boolean.TRUE.equals(store.verify(timeline,stream).get("verified")));
  assertEquals(1L,store.verify(timeline,stream).get("count"));
  assertEquals(1,store.list(search,"evidence_events",10).size());
  assertEquals(1L,store.timeline(timeline,stream,10).size());
  assertNotNull(store.detail(read,id(first)).get("event_sha256"));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_audit.evidence_events SET action='REWRITE' WHERE id=?",id(first)));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_audit.stream_heads SET last_hash=? WHERE stream_id=?","f".repeat(64),stream));
  assertThrows(DataAccessException.class,()->admin.update(
   "DELETE FROM medicuria_audit.evidence_events WHERE id=?",id(first)));
  assertEquals(15,admin.queryForObject(
   "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace "+
   "WHERE n.nspname='medicuria_audit' AND c.relkind='r' "+
   "AND c.relrowsecurity AND c.relforcerowsecurity",Integer.class));
  assertFalse(admin.queryForObject("SELECT has_table_privilege("+
   "'medicuria_audit_runtime','medicuria_audit.ingest_attestations','UPDATE')",Boolean.class));
  assertFalse(admin.queryForObject("SELECT has_table_privilege("+
   "'medicuria_audit_runtime','medicuria_audit.evidence_events','DELETE')",Boolean.class));
  assertEquals(0,new JdbcTemplate(ds("medicuria_audit_runtime","m34-ci-only"))
   .queryForObject("SELECT count(*) FROM medicuria_audit.evidence_events",Integer.class));
  var foreign=new Actor(INGESTOR,CELL,UUID.randomUUID(),Set.of("m34:search"));
  assertTrue(store.list(foreign,"evidence_events",10).isEmpty());
 }
 @Test void sourceEventAttestationCannotBeRetargetedAndOrderedStreamIsRequired(){
  UUID stream=key();var first=event(stream,1);
  proof(first);
  var forged=new Ingest(stream,first.sourceId(),first.sourceEventId(),
   first.sourceActor(),first.subjectRef(),1,"DELETE_DOCUMENT",first.outcome(),
   first.payloadSha256(),first.proofId(),first.occurredAt());
  assertEquals("audit_attestation_required",assertThrows(Problem.class,()->
   store.ingest(ingest,key(),forged)).code());
  accepted(event(stream,1));
  Ingest outOfOrder=event(stream,3);proof(outOfOrder);
  assertEquals("stale_source_sequence",assertThrows(Problem.class,()->
   store.ingest(ingest,key(),outOfOrder)).code());
  accepted(event(stream,2));
  assertTrue(Boolean.TRUE.equals(store.verify(timeline,stream).get("verified")));
  assertEquals(2L,store.verify(timeline,stream).get("count"));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_audit.ingest_attestations SET source_actor=? WHERE proof_id=?",
   REVIEWER,first.proofId()));
  assertEquals(1,admin.update(
   "UPDATE medicuria_audit.ingest_attestations SET revoked_at=clock_timestamp() "+
   "WHERE proof_id=?",first.proofId()));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_audit.ingest_attestations SET revoked_at=NULL WHERE proof_id=?",first.proofId()));
  assertEquals("audit_attestation_required",assertThrows(Problem.class,()->
   store.ingest(ingest,key(),first)).code());
 }
 @Test void independentExportReviewOnlyProducesNonclinicalIntegrityManifest(){
  UUID stream=key();accepted(event(stream,1));
  var r=store.requestExport(request,key(),new ExportRequest(stream,"AUDIT_REVIEW","REGULATOR",
   1,1,Instant.now().plusSeconds(3600)));
  assertEquals("PROPOSED",body(r).get("status"));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->
   store.reviewExport(actor(INGESTOR,"m34:export_review"),key(),id(r),
    new Decision(1,true,"AUTHORIZED"))).code());
  var approved=store.reviewExport(review,key(),id(r),new Decision(1,true,"AUTHORIZED"));
  assertEquals("APPROVED",body(approved).get("status"));
  assertEquals(Boolean.FALSE,body(approved).get("clinicalDataExported"));
  var manifestBody=store.manifest(manifest,id(r));
  assertEquals(false,manifestBody.get("clinicalDataExported"));
  assertEquals("NOT_CONNECTED",manifestBody.get("signedObjectStatus"));
  accepted(event(stream,2));
  assertEquals(manifestBody.get("manifestSha256"),store.manifest(manifest,id(r)).get("manifestSha256"),
   "a later legitimate append must not invalidate the approved export range");
  assertEquals(1,store.list(manifest,"export_requests",10).size());
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_audit.export_requests SET recipient='OTHER' WHERE id=?",id(r)));
 }
 @Test void boundedApprovalAndLegacyHeadApprovalRemainVerifiableAfterAppend()throws Exception{
  UUID stream=key();
  for(int n=1;n<=3;n++)accepted(event(stream,n));
  var req=new ExportRequest(stream,"AUDIT_REVIEW","REGULATOR",2,2,Instant.now().plusSeconds(3600));
  UUID bounded=id(store.requestExport(request,key(),req));
  store.reviewExport(review,key(),bounded,new Decision(1,true,"AUTHORIZED"));
  String second=admin.queryForObject("SELECT event_sha256 FROM medicuria_audit.evidence_events WHERE stream_id=? AND sequence=2",String.class,stream);
  String third=(String)store.verify(timeline,stream).get("headHash");
  String prefix="M34-MANIFEST|"+stream+"|2|2|AUDIT_REVIEW|REGULATOR|";
  var sha=java.security.MessageDigest.getInstance("SHA-256");
  String expected=java.util.HexFormat.of().formatHex(sha.digest((prefix+second).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
  String legacy=java.util.HexFormat.of().formatHex(sha.digest((prefix+third).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
  assertEquals(expected,store.manifest(manifest,bounded).get("manifestSha256"));

  // Reproduce a pre-upgrade approval by moving a new proposal through its original review transition.
  UUID prior=id(store.requestExport(request,key(),req));
  assertEquals(1,admin.update("UPDATE medicuria_audit.export_requests SET status='APPROVED',version=2,reviewed_by=?,reviewed_at=clock_timestamp(),decision_reason='AUTHORIZED',manifest_sha256=? WHERE id=?",REVIEWER,legacy,prior));
  accepted(event(stream,4));
  assertEquals(legacy,store.manifest(manifest,prior).get("manifestSha256"));
  admin.execute("ALTER TABLE medicuria_audit.evidence_events DISABLE TRIGGER evidence_events_immutable");
  try{
   admin.update("UPDATE medicuria_audit.evidence_events SET action='REWRITTEN' WHERE stream_id=? AND sequence=2",stream);
  }finally{admin.execute("ALTER TABLE medicuria_audit.evidence_events ENABLE TRIGGER evidence_events_immutable");}
  assertThrows(Problem.class,()->store.manifest(manifest,bounded));
  assertThrows(Problem.class,()->store.manifest(manifest,prior));
 }
 @Test void legalHoldBlocksRetentionReviewAndNoDisposalOccurs(){
  UUID stream=key();accepted(event(stream,1));
  UUID hold=key();
  admin.update("INSERT INTO medicuria_audit.retention_holds(hold_id,cell_id,facility_id,"+
   "stream_id,reason,authority_ref,ordered_by) VALUES(?,?,?,?,?,?,?)",
   hold,CELL,FAC,stream,"LITIGATION","SIGNED-COURT-EVIDENCE",ISSUER);
  assertEquals(1,store.list(holds,"retention_holds",10).size());
  var request=store.requestRetention(requestRetention,key(),
   new RetentionReview(stream,"COUNTRY_POLICY","SCHEDULED_ELIGIBILITY"));
  assertEquals("active_legal_hold",assertThrows(Problem.class,()->
   store.reviewRetention(reviewRetention,key(),id(request),new Decision(1,true,"APPROVED"))).code());
  admin.update("UPDATE medicuria_audit.retention_holds SET rescinded_at=clock_timestamp() WHERE hold_id=?",hold);
  var approved=store.reviewRetention(reviewRetention,key(),id(request),new Decision(1,true,"APPROVED"));
  assertEquals(Boolean.FALSE,body(approved).get("recordsDisposed"));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_audit.retention_holds SET rescinded_at=NULL WHERE hold_id=?",hold));
  assertThrows(DataAccessException.class,()->admin.update(
   "DELETE FROM medicuria_audit.retention_holds WHERE hold_id=?",hold));
  assertEquals(admin.queryForObject("SELECT count(*) FROM medicuria_audit.audit_actions",Integer.class),
   admin.queryForObject("SELECT count(*) FROM medicuria_audit.outbox",Integer.class));
 }

 @Test void directSqlCannotForgeAttestedAuditEventOrChainLink(){
  UUID stream=key();
  var first=event(stream,1);
  accepted(first);
  var second=event(stream,2);
  proof(second);
  String previous=(String)store.verify(timeline,stream).get("headHash");
  String insert="INSERT INTO medicuria_audit.evidence_events(id,cell_id,facility_id,stream_id,"+
   "source_id,source_event_id,source_actor,subject_ref,sequence,action,outcome,payload_sha256,"+
   "previous_sha256,event_sha256,proof_id,occurred_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)";
  assertThrows(DataAccessException.class,()->admin.update(insert,
   key(),CELL,FAC,stream,second.sourceId(),second.sourceEventId(),second.sourceActor(),
   second.subjectRef(),2,"FORGED_EVENT",second.outcome(),second.payloadSha256(),
   previous,"0".repeat(64),second.proofId(),Timestamp.from(second.occurredAt())));
  assertThrows(DataAccessException.class,()->admin.update(insert,
   key(),CELL,FAC,stream,second.sourceId(),second.sourceEventId(),second.sourceActor(),
   second.subjectRef(),2,second.action(),second.outcome(),second.payloadSha256(),
   previous,"f".repeat(64),second.proofId(),Timestamp.from(second.occurredAt())));
  assertThrows(DataAccessException.class,()->admin.update(insert,
   key(),CELL,FAC,stream,second.sourceId(),second.sourceEventId(),second.sourceActor(),
   second.subjectRef(),2,second.action(),second.outcome(),second.payloadSha256(),
   "f".repeat(64),"f".repeat(64),second.proofId(),Timestamp.from(second.occurredAt())));
  var actual=store.ingest(ingest,key(),second);
  assertEquals(2L,body(actual).get("sequence"));
  assertEquals(Boolean.TRUE,store.verify(timeline,stream).get("verified"));
 }

 @Test void provenanceSubjectsListsEachAuditedRecordOnceNewestFirst(){
  UUID stream=key();accepted(event(stream,1));accepted(event(stream,2));
  var rows=store.provenanceSubjects(search,100,0);
  var mine=rows.stream().filter(r->SUBJECT.equals(r.get("subject_ref"))).toList();
  assertEquals(1,mine.size());
  assertTrue(((Number)mine.getFirst().get("events")).longValue()>=2);
  assertTrue(store.provenanceSubjects(new Actor(INGESTOR,CELL,UUID.randomUUID(),Set.of("m34:search")),100,0).isEmpty());
  assertEquals("permission_denied",assertThrows(Problem.class,()->store.provenanceSubjects(read,10,0)).code());
  assertEquals("invalid_limit",assertThrows(Problem.class,()->store.provenanceSubjects(search,0,0)).code());
  assertEquals("invalid_offset",assertThrows(Problem.class,()->store.provenanceSubjects(search,10,100001)).code());
 }

 @Test void openingsShowWhoReadARecordByPatientAndByStaff(){
  UUID stream=key(),patient=key();
  accepted(new Ingest(stream,SOURCE,key(),INGESTOR,patient,1,"PATIENT_READ","SUCCESS","a".repeat(64),key(),Instant.now().truncatedTo(ChronoUnit.MICROS)));
  accepted(new Ingest(stream,SOURCE,key(),INGESTOR,patient,2,"CLINICAL_NOTE_SIGNED","SUCCESS","a".repeat(64),key(),Instant.now().truncatedTo(ChronoUnit.MICROS)));
  assertEquals(List.of("PATIENT_READ"),store.openings(search,patient,null,25,0).stream().map(r->String.valueOf(r.get("action"))).toList());
  assertTrue(store.openings(search,null,INGESTOR,100,0).stream().anyMatch(r->patient.equals(r.get("subject_ref"))));
  assertTrue(store.openings(search,patient,key(),25,0).isEmpty());
  assertEquals("invalid_subject",assertThrows(Problem.class,()->store.openings(search,null,null,25,0)).code());
 }
 @Test void subjectProvenanceAndRuntimeLegalHoldLifecycle(){
  UUID stream=key();accepted(event(stream,1));accepted(event(stream,2));
  assertEquals(2,store.provenance(search,SUBJECT,10).size());
  assertTrue(store.provenance(search,key(),10).isEmpty());
  assertTrue(store.provenance(new Actor(INGESTOR,CELL,UUID.randomUUID(),Set.of("m34:search")),SUBJECT,10).isEmpty());
  assertEquals("permission_denied",assertThrows(Problem.class,()->store.provenance(read,SUBJECT,10)).code());
  var placer=actor(INGESTOR,"m34:hold_place");var rescinder=actor(REVIEWER,"m34:hold_rescind");
  var hold=new PlaceHold(stream,"LITIGATION","COURT-ORDER-REF-1");
  UUID cmd=key();
  var placed=store.placeHold(placer,cmd,hold);
  assertEquals(id(placed),id(store.placeHold(placer,cmd,hold)));
  assertEquals("not_found",assertThrows(Problem.class,()->
   store.placeHold(placer,key(),new PlaceHold(key(),"LITIGATION","COURT-ORDER-REF-1"))).code());
  var req=store.requestRetention(requestRetention,key(),new RetentionReview(stream,"COUNTRY_POLICY","SCHEDULED_ELIGIBILITY"));
  assertEquals("active_legal_hold",assertThrows(Problem.class,()->
   store.reviewRetention(reviewRetention,key(),id(req),new Decision(1,true,"APPROVED"))).code());
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->
   store.rescindHold(actor(INGESTOR,"m34:hold_rescind"),key(),id(placed),"RELEASED")).code());
  assertEquals("RESCINDED",body(store.rescindHold(rescinder,key(),id(placed),"RELEASED")).get("status"));
  assertEquals("invalid_transition",assertThrows(Problem.class,()->
   store.rescindHold(rescinder,key(),id(placed),"RELEASED")).code());
  assertEquals("APPROVED",body(store.reviewRetention(reviewRetention,key(),id(req),new Decision(1,true,"APPROVED"))).get("status"));
  assertThrows(DataAccessException.class,()->new JdbcTemplate(ds("medicuria_audit_runtime","m34-ci-only")).update(
   "UPDATE medicuria_audit.retention_holds SET reason='X' WHERE hold_id=?",id(placed)));
  assertEquals(admin.queryForObject("SELECT count(*) FROM medicuria_audit.audit_actions",Integer.class),
   admin.queryForObject("SELECT count(*) FROM medicuria_audit.outbox",Integer.class));
 }
 @Test void tamperedHistoryIsDetectedByVerifyAndBlocksExportApproval(){
  UUID stream=key();accepted(event(stream,1));accepted(event(stream,2));
  var r=store.requestExport(request,key(),new ExportRequest(stream,"AUDIT_REVIEW","REGULATOR",
   1,2,Instant.now().plusSeconds(3600)));
  admin.execute("ALTER TABLE medicuria_audit.evidence_events DISABLE TRIGGER evidence_events_immutable");
  try{
   admin.update("UPDATE medicuria_audit.evidence_events SET action='REWRITTEN' WHERE stream_id=? AND sequence=1",stream);
  }finally{admin.execute("ALTER TABLE medicuria_audit.evidence_events ENABLE TRIGGER evidence_events_immutable");}
  var v=store.verify(timeline,stream);
  assertEquals(Boolean.FALSE,v.get("verified"));assertEquals("CHAIN_MISMATCH",v.get("reason"));
  assertEquals("audit_chain_invalid",assertThrows(Problem.class,()->
   store.reviewExport(review,key(),id(r),new Decision(1,true,"AUTHORIZED"))).code());
 }
 @Test void listAndProvenanceSupportBoundedOffsetPagination(){
  UUID stream=key();
  Ingest first=event(stream,1),second=event(stream,2),third=event(stream,3);
  accepted(first);accepted(second);accepted(third);
  assertEquals(3,store.list(search,"evidence_events",50,0).size());
  assertEquals(2,store.list(search,"evidence_events",50,1).size());
  assertEquals(1,store.list(search,"evidence_events",1,2).size());
  assertTrue(store.list(search,"evidence_events",50,3).isEmpty());
  assertEquals("invalid_offset",assertThrows(Problem.class,()->store.list(search,"evidence_events",5,-1)).code());
  assertEquals("invalid_offset",assertThrows(Problem.class,()->store.provenance(search,first.subjectRef(),5,100001)).code());
  var page1=store.provenance(search,first.subjectRef(),2,0);
  var page2=store.provenance(search,first.subjectRef(),2,2);
  assertEquals(2,page1.size());
  assertEquals(1,page2.size());
  assertNotEquals(page1.get(0).get("id"),page2.get(0).get("id"));
 }
 /** V012: a pick of jobs narrows who reviews; the right and the second person stay, and the database checks the job. */
 @Test void aPickOfJobsNarrowsWhoReviewsAnExport(){
  UUID stream=key();accepted(event(stream,1));
  var held=new java.util.concurrent.atomic.AtomicReference<Boolean>();
  var holders=new ReviewHolders(new ReviewHolders.SignIn(){
   @Override public boolean held(UUID cell,UUID facility,List<String> asked){if(held.get()==null)throw new IllegalStateException("away");return held.get();}
   @Override public void note(UUID cell,UUID facility,List<String> asked){}
  });
  var jobs=new ReviewJobs(store,runtimeJdbc,holders);
  var boss=actor(key(),"m34:activity_all");
  assertEquals("BY_RIGHT",jobs.settings(boss).get("jobs"));
  assertEquals("invalid_review_jobs",assertThrows(Problem.class,()->jobs.change(boss,key(),new ReviewJobs.Change("JOB_CLEANER",0,"Synthetic reason"))).code());
  var pick=new ReviewJobs.Change("JOB_PRIVACY_AUDIT_OFFICER",0,"Synthetic reason");
  assertEquals("job_holders_unavailable",assertThrows(Problem.class,()->jobs.change(boss,key(),pick)).code());
  held.set(false);
  assertEquals("picked_jobs_without_holder",assertThrows(Problem.class,()->jobs.change(boss,key(),pick)).code());
  assertEquals(0,jobs.settings(boss).get("version"),"nothing was saved");
  held.set(true);UUID once=key();
  var saved=jobs.change(boss,once,pick);
  held.set(false);
  assertEquals(body(saved),body(jobs.change(boss,once,pick)),"a repeat gets the first answer");
  var r=store.requestExport(request,key(),new ExportRequest(stream,"AUDIT_REVIEW","REGULATOR",1,1,Instant.now().plusSeconds(3600)));
  assertEquals("review_job_required",assertThrows(Problem.class,()->store.reviewExport(review,key(),id(r),new Decision(1,true,"AUTHORIZED"))).code());
  var officer=new Actor(REVIEWER,CELL,FAC,Set.of("m34:export_review"),Set.of("JOB_PRIVACY_AUDIT_OFFICER"));
  var maker=new Actor(INGESTOR,CELL,FAC,Set.of("m34:export_review"),Set.of("JOB_PRIVACY_AUDIT_OFFICER"));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->store.reviewExport(maker,key(),id(r),new Decision(1,true,"AUTHORIZED"))).code());
  assertEquals("APPROVED",body(store.reviewExport(officer,key(),id(r),new Decision(1,true,"AUTHORIZED"))).get("status"));
  assertEquals("JOB_PRIVACY_AUDIT_OFFICER",admin.queryForObject("SELECT reviewed_as FROM medicuria_audit.export_requests WHERE id=?",String.class,id(r)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_audit.export_requests SET review_jobs='BY_RIGHT' WHERE id=?",id(r)));
 }
}
