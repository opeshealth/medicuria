package org.medicuria.offline;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.offline.Db.Reply;
import org.medicuria.offline.SyncService.*;
import org.medicuria.offline.TransferService.*;
import org.medicuria.offline.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/** Real PostgreSQL integration (disposable 18.x, restricted runtime role, forced RLS). Opt-in: MEDICURIA_OFFLINE_PG_TEST=1. All records here are SYNTHETIC. */
class OfflinePgIntegrationTest {
 static String url,adminUrl,adminUser,adminPassword,runtimeUser="medicuria_offline_runtime",runtimePassword="m38-ci-only";
 static class MutableClock extends Clock {
  volatile Instant now=Instant.parse("2026-11-07T06:00:00Z");
  public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}public Instant instant(){return now;}
 }
 MutableClock clock;Db db;SyncService sync;TransferService transfers;JdbcTemplate admin;DataSource runtimeDs;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),ownerA=UUID.randomUUID(),ownerB=UUID.randomUUID();
 Actor verifier,maker,checker,nurse,nurse2,resolver,transferOp,transferChecker;

 static Actor actor(UUID cell,UUID fac,String... p){return new Actor(UUID.randomUUID(),cell,fac,Set.of(p));}
 @BeforeAll static void env(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_OFFLINE_PG_TEST")),"set MEDICURIA_OFFLINE_PG_TEST=1 with disposable PostgreSQL");
  url=System.getenv("MEDICURIA_OFFLINE_TEST_JDBC_URL");adminUrl=System.getenv().getOrDefault("MEDICURIA_OFFLINE_TEST_ADMIN_JDBC_URL",url);
  adminUser=System.getenv("MEDICURIA_OFFLINE_TEST_ADMIN_USER");adminPassword=System.getenv("MEDICURIA_OFFLINE_TEST_ADMIN_PASSWORD");
 }
 @BeforeEach void setUp()throws Exception{
  DriverManagerDataSource ads=new DriverManagerDataSource(adminUrl,adminUser,adminPassword);admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_offline_runtime') THEN CREATE ROLE medicuria_offline_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+runtimePassword+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_offline CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement()){s.execute(Files.readString(Path.of("db","migration","V001__m38_offline_sync.sql")));s.execute(Files.readString(Path.of("db","migration","V002__m38_device_lifecycle.sql")));s.execute(Files.readString(Path.of("db","migration","V003__m38_device_enrollment_verification.sql")));s.execute(Files.readString(Path.of("db","migration","V004__m38_domain_confirmation.sql")));s.execute(Files.readString(Path.of("db","migration","V006__m38_facility_settings.sql")));s.execute(Files.readString(Path.of("db","migration","V009__m38_offline_work_by_one_person_is_a_setting.sql")));}
  DriverManagerDataSource rds=new DriverManagerDataSource(url,runtimeUser,runtimePassword);runtimeDs=rds;
  clock=new MutableClock();
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),clock,"medicuria_offline_runtime");
  sync=new SyncService(db);transfers=new TransferService(db,sync);
  maker=actor(cell,facility,Perm.CONTRACT_MANAGE,Perm.DEVICE_MANAGE,Perm.HEAD_PUBLISH,Perm.SYNC_READ,Perm.HISTORY_READ);
  verifier=actor(cell,facility,Perm.DEVICE_MANAGE,Perm.SYNC_READ);
  checker=actor(cell,facility,Perm.CONTRACT_APPROVE,Perm.SYNC_READ);
  nurse=actor(cell,facility,Perm.SYNC_SUBMIT,Perm.SYNC_READ);
  nurse2=actor(cell,facility,Perm.SYNC_SUBMIT,Perm.SYNC_READ);
  resolver=actor(cell,facility,Perm.CONFLICT_RESOLVE,Perm.SYNC_READ,Perm.HISTORY_READ);
  transferOp=actor(cell,facility,Perm.TRANSFER_PROPOSE,Perm.TRANSFER_OPERATE,Perm.SYNC_READ);
  transferChecker=actor(cell,facility,Perm.TRANSFER_APPROVE,Perm.SYNC_READ);
 }
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 @SuppressWarnings("unchecked") List<Map<String,Object>> results(Reply r){return (List<Map<String,Object>>)body(r).get("results");}
 Reply ok(Reply r){assertTrue(r.status()<300,r.status()+" "+r.body());return r;}
 static UUID id(Map<String,Object> m){return m.get("id") instanceof UUID u?u:UUID.fromString((String)m.get("id"));}
 static long ver(Map<String,Object> m){return ((Number)m.get("version")).longValue();}
 String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation v){return v.code();}}
 long count(String sql,Object...a){return admin.queryForObject(sql,Long.class,a);}
 static final String HASH="a".repeat(64);

 void contract(String op,boolean offline,boolean gate,boolean mergeable,int ageMin){
  Map<String,Object> c=body(ok(sync.createContract(maker,k(),new ContractRequest(op,"note",gate?"clinical-safety":"documentation",offline,gate,mergeable,ageMin))));
  ok(sync.decideContract(checker,k(),id(c),new Decision(ver(c),true)));
 }
 UUID head(String key,UUID owner){return id(body(ok(sync.registerHead(maker,k(),new HeadRequest("note",key,owner,HASH)))));}
 String enrollCode(Map<String,Object> registered){@SuppressWarnings("unchecked") Map<String,Object> e=(Map<String,Object>)registered.get("enrollment");return (String)e.get("verificationCode");}
 UUID enrolled(Reply registered){Map<String,Object> d=body(registered);UUID dev=id(d);ok(sync.verifyEnrollment(verifier,k(),dev,new EnrollmentVerification(enrollCode(d))));return dev;}
 UUID device(Actor user){return enrolled(ok(sync.registerDevice(maker,k(),new DeviceRequest("dev-"+UUID.randomUUID().toString().substring(0,8),"Ward tablet",user.id(),60,100))));}
 Map<String,Object> pendingDevice(Actor user){return body(ok(sync.registerDevice(maker,k(),new DeviceRequest("dev-"+UUID.randomUUID().toString().substring(0,8),"Ward tablet",user.id(),60,100))));}
 long seq=0;
 CommandIn cmd(String op,String key,long base,long epoch,String... fields){
  Map<String,Object> payload=new HashMap<>();payload.put("text","synthetic "+seq);
  return new CommandIn(UUID.randomUUID(),++seq,op,"note",key,base,epoch,List.of(fields),payload,clock.instant().minusSeconds(120),clock.instant().plusSeconds(86400));
 }
 Reply submit(Actor a,UUID dev,CommandIn... c){return sync.submitBatch(a,k(),new BatchRequest(dev,List.of(c)));}
 String status(Reply r,int i){return (String)results(r).get(i).get("status");}
 String codeOf(Reply r,int i){return (String)results(r).get(i).get("code");}
 void baseline(){contract("note.add",true,false,false,1440);}

 // ------------------------------------------------------------------ B01 contracts
 @Test void contractsNeedIndependentApprovalAndGatedOperationsCannotBeOffline(){
  Map<String,Object> c=body(ok(sync.createContract(maker,k(),new ContractRequest("note.add","note","docs",true,false,false,60))));
  // Whoever writes or approves these rules sees them; another right does not open the list.
  for(String right:List.of(Perm.SYNC_READ,Perm.CONTRACT_MANAGE,Perm.CONTRACT_APPROVE))assertEquals(1,sync.contracts(actor(cell,facility,right)).size(),right);
  assertEquals("permission_denied",code(()->sync.contracts(actor(cell,facility,Perm.DOMAIN_CONFIRM))));
  assertEquals("approver_must_be_independent",code(()->sync.decideContract(new Actor(maker.id(),cell,facility,Set.of(Perm.CONTRACT_APPROVE)),k(),id(c),new Decision(ver(c),true))));
  assertEquals("permission_denied",code(()->sync.decideContract(maker,k(),id(c),new Decision(ver(c),true))));
  assertEquals("gate_means_online_only",code(()->sync.createContract(maker,k(),new ContractRequest("meds.give","note","clinical",true,true,false,60))));
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_offline.contracts(id,cell_id,facility_id,operation_type,record_type,owner_domain,offline_allowed,requires_safety_gate,mergeable,max_queue_age_minutes,status,created_by,version) VALUES (gen_random_uuid(),?,?,'x.yz','note','d',true,true,false,60,'DRAFT',gen_random_uuid(),1)",cell,facility));
 }

 // ------------------------------------------------------------------ B03 protocol, B02 envelopes
 @Test void appliesAtCurrentBaseAndReplaysAreDuplicatesNotReapplied(){
  baseline();UUID h=head("n1",ownerA);UUID dev=device(nurse);
  CommandIn c=cmd("note.add","n1",1,1);
  Reply r=ok(submit(nurse,dev,c));
  assertEquals(PENDING,status(r,0));assertNull(results(r).get(0).get("appliedVersion"),"no applied version before the domain confirms");
  Reply again=ok(submit(nurse,dev,c));            // different batch key, same command id: a duplicate message
  assertEquals("DUPLICATE",status(again,0));
  assertEquals(2L,count("SELECT head_version FROM medicuria_offline.record_heads WHERE id=?",h));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_offline.commands"));
  CommandIn forged=new CommandIn(c.commandId(),c.seq(),c.operationType(),c.recordType(),c.recordKey(),c.baseVersion(),c.baseEpoch(),c.fields(),Map.of("text","tampered"),c.createdLocalAt(),c.expiresAt());
  assertEquals("replay_mismatch",codeOf(ok(submit(nurse,dev,forged)),0));      // replay attack with altered content
  assertEquals("sequence_reuse",codeOf(ok(submit(nurse,dev,new CommandIn(UUID.randomUUID(),c.seq(),c.operationType(),"note","n1",2,1,List.of(),Map.of("t","x"),c.createdLocalAt(),c.expiresAt()))),0));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_offline.commands"));
 }
 @Test void batchReplayWithSameKeyReturnsTheSameReplyAndAppliesOnce(){
  baseline();UUID h=head("n1",ownerA);UUID dev=device(nurse);
  UUID key=k();BatchRequest b=new BatchRequest(dev,List.of(cmd("note.add","n1",1,1)));
  Reply a=sync.submitBatch(nurse,key,b),c=sync.submitBatch(nurse,key,b);
  assertEquals(a.status(),c.status());assertEquals(results(a).get(0).get("commandId"),results(c).get(0).get("commandId"));assertEquals(PENDING,status(c,0));
  assertEquals(((Number)body(a).get("cursor")).longValue(),((Number)body(c).get("cursor")).longValue());assertEquals(body(a).get("serverTime"),body(c).get("serverTime"));
  assertEquals(2L,count("SELECT head_version FROM medicuria_offline.record_heads WHERE id=?",h));
  assertEquals("idempotency_collision",code(()->sync.submitBatch(nurse,key,new BatchRequest(dev,List.of(cmd("note.add","n1",2,1))))));
 }
 @Test void lostResponseIsRecoverableFromBatchAndCommandReceipts(){
  baseline();head("n1",ownerA);UUID dev=device(nurse);
  UUID key=k();CommandIn c=cmd("note.add","n1",1,1);
  Reply sent=sync.submitBatch(nurse,key,new BatchRequest(dev,List.of(c)));           // the device never saw this reply
  @SuppressWarnings("unchecked") Map<String,Object> rec=(Map<String,Object>)sync.batchReceipt(nurse,key).get("receipt");
  assertEquals(((Number)body(sent).get("cursor")).longValue(),((Number)rec.get("cursor")).longValue());
  assertEquals(PENDING,((Map<?,?>)((List<?>)rec.get("results")).get(0)).get("status"));
  assertEquals("not_found",code(()->sync.batchReceipt(nurse,UUID.randomUUID())));
  assertEquals("not_found",code(()->sync.batchReceipt(nurse2,key)),"another actor cannot read this receipt");
  assertEquals("permission_denied",code(()->sync.batchReceipt(new Actor(nurse.id(),cell,facility,Set.of(Perm.SYNC_READ)),key)));
  assertEquals("not_found",code(()->sync.batchReceipt(actor(UUID.randomUUID(),UUID.randomUUID(),Perm.SYNC_SUBMIT),key)),"foreign cell/facility sees nothing");
 }
 @Test void batchBoundsCursorAndResume(){
  baseline();head("n1",ownerA);UUID dev=device(nurse);
  List<CommandIn> over=new ArrayList<>();for(int i=0;i<51;i++)over.add(cmd("note.add","n1",1,1));
  assertEquals("invalid_batch",code(()->sync.submitBatch(nurse,k(),new BatchRequest(dev,over))));
  assertEquals("invalid_batch",code(()->sync.submitBatch(nurse,k(),new BatchRequest(dev,List.of()))));
  Reply r=ok(submit(nurse,dev,cmd("note.add","n1",1,1),cmd("note.add","n1",2,1)));
  assertEquals(List.of(PENDING,PENDING),List.of(status(r,0),status(r,1)));
  long cursor=((Number)body(r).get("cursor")).longValue();
  assertEquals(cursor,((Number)sync.cursor(nurse,dev).get("cursor")).longValue());
  assertTrue(cursor>=2);
 }
 @Test void queueLimitStopsTheBatchWithRetryAndPreservesOrder(){
  baseline();head("n2",ownerA);head("n3",ownerA);
  UUID dev=enrolled(ok(sync.registerDevice(maker,k(),new DeviceRequest("dev-limit-1","Tablet",nurse.id(),60,1))));
  assertEquals("REJECTED",status(ok(submit(nurse,dev,cmd("note.add","n2",9,1))),0));      // invalid base is rejected, not queued
  staleConflictOn(dev,"n4");                                                              // fills the queue (limit 1) with an unresolved conflict
  Reply full=ok(submit(nurse,dev,cmd("note.add","n2",1,1),cmd("note.add","n3",1,1)));
  assertEquals("RETRY",status(full,0));assertEquals("queue_full",codeOf(full,0));
  assertEquals("NOT_PROCESSED",status(full,1));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_offline.commands WHERE record_key IN ('n3')"));
 }
 UUID staleConflictOn(UUID dev,String key){
  UUID h=head(key,ownerA);
  ok(sync.publishRevision(maker,k(),h,new RevisionRequest(1,"b".repeat(64),List.of("text"))));
  Reply r=ok(submit(nurse,dev,cmd("note.add",key,1,1,"text")));
  assertEquals("CONFLICT",status(r,0));
  return UUID.fromString((String)results(r).get(0).get("conflictId"));
 }

 // ------------------------------------------------------------------ B05/B06 conflicts
 UUID staleConflict(UUID dev,String key,boolean mergeable){return staleConflictOn(dev,key);}
 @SuppressWarnings("unchecked") Map<String,Object> headView(String key){
  return ((List<Map<String,Object>>)sync.heads(maker,0,100).get("items")).stream().filter(x->x.get("recordKey").equals(key)).findFirst().orElseThrow();
 }
 @Test void staleBaseNeverOverwritesAndKeepAuthoritativeRetainsTheLocalVersion(){
  baseline();UUID dev=device(nurse);UUID cf=staleConflict(dev,"n1",false);
  Map<String,Object> detail=sync.conflict(resolver,cf);
  assertEquals("STALE_BASE",detail.get("kind"));assertEquals(2L,((Number)detail.get("currentHeadVersion")).longValue());assertNotNull(detail.get("localPayload"));
  assertEquals(2L,count("SELECT head_version FROM medicuria_offline.record_heads WHERE record_key='n1'"));     // untouched
  assertEquals("reason_required",code(()->sync.resolve(resolver,k(),cf,new Resolution(ver(detail),"KEEP_AUTHORITATIVE",null,null,2))));
  assertEquals("reason_required",code(()->sync.resolve(resolver,k(),cf,new Resolution(ver(detail),"KEEP_AUTHORITATIVE","OTHER","x",2))));
  assertEquals("resolver_must_be_independent",code(()->sync.resolve(new Actor(nurse.id(),cell,facility,Set.of(Perm.CONFLICT_RESOLVE)),k(),cf,new Resolution(ver(detail),"KEEP_AUTHORITATIVE","DATA_ERROR",null,2))));
  assertEquals("permission_denied",code(()->sync.resolve(nurse,k(),cf,new Resolution(ver(detail),"KEEP_AUTHORITATIVE","DATA_ERROR",null,2))));
  ok(sync.resolve(resolver,k(),cf,new Resolution(ver(detail),"KEEP_AUTHORITATIVE","SUPERSEDED_BY_NEWER",null,2)));
  assertEquals("RESOLVED",sync.conflict(resolver,cf).get("status"));
  assertEquals(2L,count("SELECT head_version FROM medicuria_offline.record_heads WHERE record_key='n1'"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_offline.commands WHERE status='RESOLVED'"));            // the local envelope is retained
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.conflicts SET reason_code='DATA_ERROR' WHERE id=?",cf));   // immutable decision
  assertEquals("invalid_transition",code(()->sync.resolve(resolver,k(),cf,new Resolution(ver(sync.conflict(resolver,cf)),"KEEP_AUTHORITATIVE","DATA_ERROR",null,2))));
 }
 @Test void acceptLocalNeedsTheReviewerToHaveSeenTheCurrentHead(){
  baseline();UUID dev=device(nurse);UUID cf=staleConflict(dev,"n1",false);
  long v=ver(sync.conflict(resolver,cf));
  assertEquals("head_moved",code(()->sync.resolve(resolver,k(),cf,new Resolution(v,"ACCEPT_LOCAL","CLINICAL_REVIEW",null,1))));
  ok(sync.resolve(resolver,k(),cf,new Resolution(v,"ACCEPT_LOCAL","CLINICAL_REVIEW",null,2)));
  assertEquals(3L,count("SELECT head_version FROM medicuria_offline.record_heads WHERE record_key='n1'"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_offline.reconciliations WHERE outcome='RESOLVED_LOCAL'"));
 }
 @Test void disjointChangesMergeOnlyWhenTheContractAllowsAndOverlapConflicts(){
  contract("note.merge",true,false,true,1440);
  UUID h=head("m1",ownerA);UUID dev=device(nurse);
  ok(sync.publishRevision(maker,k(),h,new RevisionRequest(1,"b".repeat(64),List.of("allergy_note"))));
  CommandIn disjoint=new CommandIn(UUID.randomUUID(),++seq,"note.merge","note","m1",1,1,List.of("comment"),Map.of("c","x"),clock.instant().minusSeconds(60),clock.instant().plusSeconds(600));
  Reply r=ok(submit(nurse,dev,disjoint));
  assertEquals(PENDING,status(r,0));assertEquals("accepted_pending_domain_merged",codeOf(r,0));
  CommandIn overlap=new CommandIn(UUID.randomUUID(),++seq,"note.merge","note","m1",1,1,List.of("allergy_note"),Map.of("c","y"),clock.instant().minusSeconds(60),clock.instant().plusSeconds(600));
  Reply o=ok(submit(nurse,dev,overlap));
  assertEquals("CONFLICT",status(o,0));assertEquals("incompatible_changes",codeOf(o,0));
  assertEquals("INCOMPATIBLE",count("SELECT count(*) FROM medicuria_offline.conflicts WHERE kind='INCOMPATIBLE' AND differing_fields='{allergy_note}'")==1?"INCOMPATIBLE":"X");
 }

 // ------------------------------------------------------------------ B08 safety and security
 @Test void gatedOfflineOrUnknownOperationsAreRejectedAndKeptAsEvidence(){
  baseline();contract("meds.give",false,true,false,60);head("n1",ownerA);UUID dev=device(nurse);
  Reply r=ok(submit(nurse,dev,cmd("meds.give","n1",1,1),cmd("surgery.plan","n1",1,1)));
  assertEquals("safety_gate_required",codeOf(r,0));assertEquals("no_offline_contract",codeOf(r,1));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_offline.commands WHERE status='REJECTED'"));
  assertEquals(1L,count("SELECT head_version FROM medicuria_offline.record_heads WHERE record_key='n1'"));
 }
 @Test void expiredCommandsAreKeptButNeverApplied(){
  baseline();head("n1",ownerA);UUID dev=device(nurse);
  CommandIn late=new CommandIn(UUID.randomUUID(),++seq,"note.add","note","n1",1,1,List.of(),Map.of("t","x"),clock.instant().minusSeconds(600),clock.instant().minusSeconds(60));
  assertEquals("EXPIRED",status(ok(submit(nurse,dev,late)),0));
  CommandIn old=new CommandIn(UUID.randomUUID(),++seq,"note.add","note","n1",1,1,List.of(),Map.of("t","x"),clock.instant().minusSeconds(172800),clock.instant().plusSeconds(600));
  assertEquals("queue_age_exceeded",codeOf(ok(submit(nurse,dev,old)),0));
  assertEquals(1L,count("SELECT head_version FROM medicuria_offline.record_heads WHERE record_key='n1'"));
 }
 @Test void revokedExpiredAndForeignDevicesAreRefusedAndNothingIsApplied(){
  baseline();head("n1",ownerA);UUID dev=device(nurse);
  assertEquals("device_user_mismatch",code(()->submit(nurse2,dev,cmd("note.add","n1",1,1))));
  Map<String,Object> dv=sync.devices(maker).getFirst();
  assertEquals("reason_required",code(()->sync.revokeDevice(maker,k(),dev,new Revoke(ver(dv),"x"))));
  ok(sync.revokeDevice(maker,k(),dev,new Revoke(ver(dv),"Lost device reported by ward")));
  assertEquals("device_revoked",code(()->submit(nurse,dev,cmd("note.add","n1",1,1))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.devices SET status='ACTIVE' WHERE id=?",dev));
  UUID d2=device(nurse);clock.now=clock.now.plus(Duration.ofHours(2));
  assertEquals("device_session_expired",code(()->submit(nurse,d2,cmd("note.add","n1",1,1))));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_offline.commands"));
  assertEquals("permission_denied",code(()->submit(checker,d2,cmd("note.add","n1",1,1))));
 }

 // ------------------------------------------------------------------ B04 ownership epochs
 Map<String,Object> toApproved(UUID h){
  Map<String,Object> t=body(ok(transfers.propose(transferOp,k(),new Propose(h,ownerB,"Patient moved to partner cell"))));
  t=body(ok(transfers.freeze(transferOp,k(),id(t),new Step(ver(t)))));
  t=body(ok(transfers.fence(transferOp,k(),id(t),new Fence(ver(t),"fence-ack-001",((Number)headView("n1").get("headVersion")).longValue()))));
  return body(ok(transfers.decide(transferChecker,k(),id(t),new Decide(ver(t),true,null))));
 }
 @Test void ownershipTransferRaisesTheEpochAndFencesTheStaleWriter(){
  baseline();UUID h=head("n1",ownerA);UUID dev=device(nurse);
  Map<String,Object> t=toApproved(h);
  assertEquals("APPROVED",t.get("status"));
  // while frozen/approved the record accepts no writes: the device is told to retry, nothing is stored
  Reply frozen=ok(submit(nurse,dev,cmd("note.add","n1",1,1)));
  assertEquals("RETRY",status(frozen,0));assertEquals("record_frozen",codeOf(frozen,0));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_offline.commands"));
  Map<String,Object> done=body(ok(transfers.complete(transferOp,k(),id(t),new Step(ver(t)))));
  assertEquals("COMPLETED",done.get("status"));assertEquals(2L,((Number)done.get("completedEpoch")).longValue());
  Map<String,Object> hv=headView("n1");
  assertEquals(2L,((Number)hv.get("ownershipEpoch")).longValue());assertEquals(ownerB.toString(),String.valueOf(hv.get("ownerRef")));assertEquals(Boolean.FALSE,hv.get("frozen"));
  // the old owner's device still holds epoch 1: it is fenced, kept for review, never applied
  Reply stale=ok(submit(nurse,dev,cmd("note.add","n1",1,1)));
  assertEquals("CONFLICT",status(stale,0));assertEquals("stale_writer_fenced",codeOf(stale,0));
  assertEquals("OWNER_FENCED",admin.queryForObject("SELECT kind FROM medicuria_offline.conflicts",String.class));
  assertEquals(1L,count("SELECT head_version FROM medicuria_offline.record_heads WHERE record_key='n1'"));
  // a writer that has learned the new epoch can write
  Reply moved=ok(submit(nurse,dev,cmd("note.add","n1",1,2)));
  assertEquals(PENDING,status(moved,0));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_offline.reconciliations WHERE outcome='OWNERSHIP_TRANSFERRED'"));
 }
 @Test void transferGuardsEvidenceIndependenceAndSingleOpenTransfer(){
  baseline();UUID h=head("n1",ownerA);
  Map<String,Object> t=body(ok(transfers.propose(transferOp,k(),new Propose(h,ownerB,"Planned move to partner cell"))));
  assertEquals("already_owner",code(()->transfers.propose(transferOp,k(),new Propose(h,ownerA,"Planned move to same cell"))));
  assertThrows(DataAccessException.class,()->transfers.propose(transferOp,k(),new Propose(h,UUID.randomUUID(),"Second open transfer attempt")));   // one open transfer per record
  assertEquals("invalid_transition",code(()->transfers.fence(transferOp,k(),id(t),new Fence(ver(t),"ev-1",1))));          // cannot fence before freezing
  Map<String,Object> f=body(ok(transfers.freeze(transferOp,k(),id(t),new Step(ver(t)))));
  assertEquals("fence_version_mismatch",code(()->transfers.fence(transferOp,k(),id(f),new Fence(ver(f),"ev-1",7))));        // wrong last version is not evidence
  assertEquals("evidence_required",code(()->transfers.fence(transferOp,k(),id(f),new Fence(ver(f),"",1))));
  Map<String,Object> fe=body(ok(transfers.fence(transferOp,k(),id(f),new Fence(ver(f),"ev-1",1))));
  assertEquals("approver_must_be_independent",code(()->transfers.decide(new Actor(transferOp.id(),cell,facility,Set.of(Perm.TRANSFER_APPROVE)),k(),id(fe),new Decide(ver(fe),true,null))));
  assertEquals("invalid_transition",code(()->transfers.complete(transferOp,k(),id(fe),new Step(ver(fe)))));                // not approved yet
  assertEquals("permission_denied",code(()->transfers.decide(transferOp,k(),id(fe),new Decide(ver(fe),true,null))));
  Map<String,Object> ab=body(ok(transfers.abort(transferOp,k(),id(fe),new Abort(ver(fe),"Partner cell not ready"))));
  assertEquals("ABORTED",ab.get("status"));assertEquals(Boolean.FALSE,headView("n1").get("frozen"));
  assertEquals(1L,((Number)headView("n1").get("ownershipEpoch")).longValue());
  Map<String,Object> again=body(ok(transfers.propose(transferOp,k(),new Propose(h,ownerB,"Retry after partner is ready"))));
  assertEquals("PROPOSED",again.get("status"));
 }
 @Test void databaseRefusesNonMonotonicEpochsAndOwnerChangesWithoutAnEpochBump(){
  baseline();UUID h=head("n1",ownerA);
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.record_heads SET owner_ref=? WHERE id=?",ownerB,h));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.record_heads SET ownership_epoch=3,owner_ref=? WHERE id=?",ownerB,h));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.record_heads SET ownership_epoch=2 WHERE id=?",h));
  assertEquals(1L,count("SELECT ownership_epoch FROM medicuria_offline.record_heads WHERE id=?",h));
  assertEquals(1,admin.update("UPDATE medicuria_offline.record_heads SET ownership_epoch=2,owner_ref=? WHERE id=?",ownerB,h));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.record_heads SET ownership_epoch=1,owner_ref=? WHERE id=?",ownerA,h));
 }

 // ------------------------------------------------------------------ domain confirmation: acceptance is not saving
 static final String PENDING="ACCEPTED_PENDING_DOMAIN";
 Actor domainActor(){return actor(cell,facility,Perm.DOMAIN_CONFIRM,Perm.SYNC_READ);}
 Map<String,Object> commandRow(){return db.scoped(maker,()->db.one(SyncService.CMD+" ORDER BY c.received_at DESC LIMIT 1"));}
 @Test void aCommandIsNotAppliedUntilTheOwningDomainConfirmsIt(){
  baseline();head("n1",ownerA);UUID dev=device(nurse);
  CommandIn c=cmd("note.add","n1",1,1,"text");
  assertEquals(PENDING,status(ok(submit(nurse,dev,c)),0));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_offline.commands WHERE status='APPLIED'"),"acceptance must not be recorded as applied");
  assertEquals(0L,count("SELECT count(*) FROM medicuria_offline.reconciliations"),"acceptance is not a terminal outcome");
  Map<String,Object> row=commandRow();UUID rid=id(row);long v=ver(row);
  assertEquals(2L,((Number)row.get("acceptedVersion")).longValue());assertNull(row.get("appliedVersion"));
  Map<?,?> dup=results(ok(submit(nurse,dev,c))).get(0);
  assertEquals(PENDING,dup.get("originalStatus"));assertEquals("accepted_pending_domain",dup.get("code"));assertNull(dup.get("appliedVersion"));

  Actor domain=domainActor();
  DomainConfirmation good=new DomainConfirmation(v,"documentation","APPLIED","doc-rev-77",null);
  assertEquals("permission_denied",code(()->sync.confirmDomain(nurse,k(),rid,good)));
  assertEquals("confirmer_must_be_independent",code(()->sync.confirmDomain(new Actor(nurse.id(),cell,facility,Set.of(Perm.DOMAIN_CONFIRM)),k(),rid,good)));
  assertEquals("domain_mismatch",code(()->sync.confirmDomain(domain,k(),rid,new DomainConfirmation(v,"pharmacy","APPLIED","x-1",null))));
  assertEquals("evidence_required",code(()->sync.confirmDomain(domain,k(),rid,new DomainConfirmation(v,"documentation","APPLIED"," ",null))));
  assertEquals("invalid_confirmation",code(()->sync.confirmDomain(domain,k(),rid,new DomainConfirmation(v,"documentation","MAYBE","x-1",null))));
  assertEquals("stale_version",code(()->sync.confirmDomain(domain,k(),rid,new DomainConfirmation(v+5,"documentation","APPLIED","x-1",null))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.commands SET status='APPLIED',applied_version=2 WHERE id=?",rid),"APPLIED needs domain evidence");

  UUID key=k();
  Map<String,Object> done=body(ok(sync.confirmDomain(domain,key,rid,good)));
  assertEquals("APPLIED",done.get("status"));assertEquals("applied",done.get("outcomeCode"));assertEquals(2L,((Number)done.get("appliedVersion")).longValue());assertEquals("doc-rev-77",done.get("domainRef"));
  assertEquals(done.get("status"),body(sync.confirmDomain(domain,key,rid,good)).get("status"),"replay returns the stored reply");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_offline.reconciliations WHERE outcome='APPLIED' AND command_row=?",rid));
  assertEquals(2L,count("SELECT head_version FROM medicuria_offline.record_heads WHERE record_key='n1'"),"confirmation does not move the head again");
  assertEquals("invalid_transition",code(()->sync.confirmDomain(domain,k(),rid,new DomainConfirmation(ver(done),"documentation","REJECTED","x-2","LATE"))));
  assertEquals("APPLIED",results(ok(submit(nurse,dev,c))).get(0).get("originalStatus"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.commands SET domain_ref='other' WHERE id=?",rid),"domain evidence is write-once");
  assertEquals("not_found",code(()->sync.confirmDomain(actor(UUID.randomUUID(),UUID.randomUUID(),Perm.DOMAIN_CONFIRM),k(),rid,good)),"foreign scope sees nothing");
 }
 @Test void aDomainRefusalIsRejectedAndCompensatesTheReservedHeadVersion(){
  baseline();UUID h=head("n1",ownerA);UUID dev=device(nurse);
  ok(submit(nurse,dev,cmd("note.add","n1",1,1,"text")));
  Map<String,Object> row=commandRow();Actor domain=domainActor();
  assertEquals("reason_required",code(()->sync.confirmDomain(domain,k(),id(row),new DomainConfirmation(ver(row),"documentation","REJECTED","doc-9",null))));
  Map<String,Object> done=body(ok(sync.confirmDomain(domain,k(),id(row),new DomainConfirmation(ver(row),"documentation","REJECTED","doc-9","PATIENT_MERGED"))));
  assertEquals("REJECTED",done.get("status"));assertEquals("domain_rejected",done.get("outcomeCode"));assertNull(done.get("appliedVersion"));
  assertEquals(3L,count("SELECT head_version FROM medicuria_offline.record_heads WHERE id=?",h));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_offline.record_revisions WHERE head_id=? AND head_version=3 AND source='DOMAIN' AND changed_fields='{text}'",h));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_offline.reconciliations WHERE outcome='REJECTED' AND evidence->>'reasonCode'='PATIENT_MERGED'"));
  assertEquals("CONFLICT",status(ok(submit(nurse,dev,cmd("note.add","n1",2,1,"text"))),0),"a writer based on the refused version must not pass silently");
 }
 @Test void migrationMovesRecordedAppliedRowsBackToPending()throws Exception{
  admin.execute("DROP SCHEMA IF EXISTS medicuria_offline CASCADE");
  DriverManagerDataSource ads=new DriverManagerDataSource(adminUrl,adminUser,adminPassword);
  UUID dev=UUID.randomUUID(),rowA=UUID.randomUUID();
  try(Connection c=ads.getConnection();Statement s=c.createStatement()){
   for(String f:List.of("V001__m38_offline_sync.sql","V002__m38_device_lifecycle.sql","V003__m38_device_enrollment_verification.sql"))s.execute(Files.readString(Path.of("db","migration",f)));
   s.execute("SET session_replication_role=replica");
   s.execute("INSERT INTO medicuria_offline.devices(id,cell_id,facility_id,device_key,label,bound_user,status,session_expires_at,queue_limit,registered_by,version) VALUES ('"+dev+"','"+cell+"','"+facility+"','legacy-dev','Legacy',gen_random_uuid(),'ACTIVE',now(),10,gen_random_uuid(),1)");
   s.execute("INSERT INTO medicuria_offline.commands(id,cell_id,facility_id,device_id,command_id,device_seq,operation_type,record_type,record_key,base_version,base_epoch,fields,payload,payload_hash,created_local_at,expires_at,author_id,status,outcome_code,applied_version,version) VALUES ('"+rowA+"','"+cell+"','"+facility+"','"+dev+"',gen_random_uuid(),1,'note.add','note','n1',1,1,'{}','{}','"+HASH+"',now(),now()+interval '1 day',gen_random_uuid(),'APPLIED','applied_merged',2,1)");
   s.execute("SET session_replication_role=DEFAULT");
   s.execute(Files.readString(Path.of("db","migration","V004__m38_domain_confirmation.sql")));
  }
  assertEquals(PENDING,admin.queryForObject("SELECT status FROM medicuria_offline.commands WHERE id=?",String.class,rowA));
  assertEquals("accepted_pending_domain_merged",admin.queryForObject("SELECT outcome_code FROM medicuria_offline.commands WHERE id=?",String.class,rowA));
  assertEquals(2L,count("SELECT accepted_version FROM medicuria_offline.commands WHERE id=? AND applied_version IS NULL",rowA));
 }
 @Test void contractLookupMatchesRecordTypeAsWellAsOperation(){
  baseline();
  Map<String,Object> other=body(ok(sync.createContract(maker,k(),new ContractRequest("note.add","vitals","nursing",false,false,false,60))));   // same operation, different record type, not offline
  ok(sync.decideContract(checker,k(),id(other),new Decision(ver(other),true)));
  assertThrows(DataAccessException.class,()->sync.createContract(maker,k(),new ContractRequest("note.add","note","docs",true,false,false,60)),"the (operation, record type) pair stays unique");
  head("n1",ownerA);ok(sync.registerHead(maker,k(),new HeadRequest("order","o1",ownerA,HASH)));ok(sync.registerHead(maker,k(),new HeadRequest("vitals","v1",ownerA,HASH)));
  UUID dev=device(nurse);
  CommandIn wrongType=new CommandIn(UUID.randomUUID(),++seq,"note.add","order","o1",1,1,List.of(),Map.of("t","x"),clock.instant().minusSeconds(60),clock.instant().plusSeconds(600));
  assertEquals("no_offline_contract",codeOf(ok(submit(nurse,dev,wrongType)),0),"a contract for another record type must not authorize this one");
  CommandIn notOffline=new CommandIn(UUID.randomUUID(),++seq,"note.add","vitals","v1",1,1,List.of(),Map.of("t","x"),clock.instant().minusSeconds(60),clock.instant().plusSeconds(600));
  assertEquals("operation_not_offline",codeOf(ok(submit(nurse,dev,notOffline)),0),"the matching contract's own rules apply");
  assertEquals(PENDING,status(ok(submit(nurse,dev,cmd("note.add","n1",1,1))),0));
 }
 @Test void aNullCommandElementIsRefusedWithA400Code(){
  baseline();head("n1",ownerA);UUID dev=device(nurse);
  List<CommandIn> withNull=Arrays.asList(cmd("note.add","n1",1,1),null);
  assertEquals("malformed_command",code(()->sync.submitBatch(nurse,k(),new BatchRequest(dev,withNull))));
  assertEquals(org.springframework.http.HttpStatus.BAD_REQUEST,Platform.Errors.status("malformed_command"));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_offline.commands"));
 }

 // ------------------------------------------------------------------ B10 concurrency
 @Test void concurrentWritersOnTheSameBaseYieldExactlyOneWinner() throws Exception{
  baseline();UUID h=head("n1",ownerA);UUID d1=device(nurse),d2=device(nurse2);
  ExecutorService ex=Executors.newFixedThreadPool(2);CyclicBarrier barrier=new CyclicBarrier(2);
  CommandIn c1=cmd("note.add","n1",1,1),c2=cmd("note.add","n1",1,1);
  Future<Reply> f1=ex.submit(()->{barrier.await();return submit(nurse,d1,c1);}),f2=ex.submit(()->{barrier.await();return submit(nurse2,d2,c2);});
  List<String> out=new ArrayList<>(List.of(status(f1.get(),0),status(f2.get(),0)));Collections.sort(out);
  ex.shutdown();
  assertEquals(List.of(PENDING,"CONFLICT"),out);
  assertEquals(2L,count("SELECT head_version FROM medicuria_offline.record_heads WHERE id=?",h));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_offline.conflicts"));
 }
 @Test void concurrentTransferProposalsAllowExactlyOne() throws Exception{
  baseline();UUID h=head("n1",ownerA);
  ExecutorService ex=Executors.newFixedThreadPool(4);CyclicBarrier barrier=new CyclicBarrier(4);List<Future<String>> fs=new ArrayList<>();
  for(int i=0;i<4;i++)fs.add(ex.submit(()->{barrier.await();
   try{transfers.propose(transferOp,k(),new Propose(h,UUID.randomUUID(),"Concurrent move request"));return "OK";}catch(RuntimeException e){return "REFUSED";}}));
  int okCount=0;for(Future<String> f:fs)if(f.get().equals("OK"))okCount++;
  ex.shutdown();
  assertEquals(1,okCount);assertEquals(1L,count("SELECT count(*) FROM medicuria_offline.ownership_transfers"));
 }

 // ------------------------------------------------------------------ isolation, least privilege, history
 @Test void otherCellsSeeNothingAndRuntimeRoleIsLeastPrivileged(){
  baseline();head("n1",ownerA);UUID dev=device(nurse);ok(submit(nurse,dev,cmd("note.add","n1",1,1)));
  Actor other=actor(UUID.randomUUID(),UUID.randomUUID(),Perm.SYNC_READ,Perm.HISTORY_READ,Perm.SYNC_SUBMIT);
  assertTrue(sync.devices(other).isEmpty());assertEquals(0,((List<?>)sync.heads(other,0,10).get("items")).size());
  assertEquals(0,((List<?>)sync.commands(other,null,null,0,10).get("items")).size());
  assertEquals("not_found",code(()->sync.command(other,UUID.randomUUID())));
  assertEquals("not_found",code(()->submit(other,dev,cmd("note.add","n1",1,1))));      // a foreign device id is invisible
  // The same for another hospital of the same cell; the hospital itself sees its rows.
  Actor own=actor(cell,facility,Perm.SYNC_READ,Perm.HISTORY_READ,Perm.SYNC_SUBMIT),neighbour=actor(cell,UUID.randomUUID(),Perm.SYNC_READ,Perm.HISTORY_READ,Perm.SYNC_SUBMIT);
  UUID sent=admin.queryForObject("SELECT id FROM medicuria_offline.commands",UUID.class);
  assertEquals(1,sync.devices(own).size());assertEquals(1,((List<?>)sync.commands(own,null,null,0,10).get("items")).size());assertNotNull(sync.command(own,sent));
  assertTrue(sync.devices(neighbour).isEmpty());assertEquals(0,((List<?>)sync.heads(neighbour,0,10).get("items")).size());
  assertEquals(0,((List<?>)sync.commands(neighbour,null,null,0,10).get("items")).size());
  assertEquals("not_found",code(()->sync.command(neighbour,sent)));assertEquals("not_found",code(()->sync.command(other,sent)));
  assertEquals("not_found",code(()->submit(neighbour,dev,cmd("note.add","n1",1,1))));
  JdbcTemplate rt=new JdbcTemplate(runtimeDs);
  assertThrows(DataAccessException.class,()->rt.update("DELETE FROM medicuria_offline.commands"));
  assertThrows(DataAccessException.class,()->rt.update("UPDATE medicuria_offline.audit_events SET action='X'"));
  assertThrows(DataAccessException.class,()->rt.update("DELETE FROM medicuria_offline.reconciliations"));
  assertEquals(0L,rt.queryForObject("SELECT count(*) FROM medicuria_offline.commands",Long.class));       // forced RLS: no scope, no rows
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.commands SET payload='{}'::jsonb"));
 }
 @Test void historyListsEveryTerminalOutcomeWithReviewerAndFinalVersions(){
  baseline();UUID dev=device(nurse);UUID cf=staleConflict(dev,"n1",false);
  long v=ver(sync.conflict(resolver,cf));
  ok(sync.resolve(resolver,k(),cf,new Resolution(v,"ACCEPT_LOCAL","CLINICAL_REVIEW",null,2)));
  ok(submit(nurse,dev,cmd("surgery.plan","n1",1,1)));
  @SuppressWarnings("unchecked") List<Map<String,Object>> items=(List<Map<String,Object>>)sync.history(resolver,null,0,50).get("items");
  Set<Object> outcomes=new HashSet<>();for(Map<String,Object> i:items)outcomes.add(i.get("outcome"));
  assertTrue(outcomes.containsAll(Set.of("RESOLVED_LOCAL","REJECTED")),outcomes.toString());
  Map<String,Object> res=items.stream().filter(i->"RESOLVED_LOCAL".equals(i.get("outcome"))).findFirst().orElseThrow();
  assertEquals(resolver.id().toString(),String.valueOf(res.get("reviewer")));assertEquals(3L,((Number)res.get("finalVersion")).longValue());
  assertEquals("permission_denied",code(()->sync.history(nurse,null,0,10)));
  assertEquals("invalid_pagination",code(()->sync.history(resolver,null,-1,10)));
  assertTrue(count("SELECT count(*) FROM medicuria_offline.audit_events")>=4);
  assertEquals(count("SELECT count(*) FROM medicuria_offline.audit_events"),count("SELECT count(*) FROM medicuria_offline.outbox"));
 }

 @Test void logoutRenewalReplacementAndRemoteEraseFormAnAuditedDeviceLifecycle(){
  baseline();head("n1",ownerA);UUID dev=device(nurse);
  ok(submit(nurse,dev,cmd("note.add","n1",1,1)));
  // logout: only the bound user; the session ends now, evidence stays, device must be renewed by an administrator
  assertEquals("device_user_mismatch",code(()->sync.logout(nurse2,k(),dev)));
  Map<String,Object> afterLogout=body(ok(sync.logout(nurse,k(),dev)));
  assertEquals("ACTIVE",afterLogout.get("status"));
  assertEquals("device_session_expired",code(()->submit(nurse,dev,cmd("note.add","n1",2,1))));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_offline.commands"));
  assertEquals("stale_version",code(()->sync.renewSession(maker,k(),dev,new Renew(ver(afterLogout)+5,60))));
  assertEquals("invalid_device",code(()->sync.renewSession(maker,k(),dev,new Renew(ver(afterLogout),2))));
  assertEquals("permission_denied",code(()->sync.renewSession(nurse,k(),dev,new Renew(ver(afterLogout),60))));
  Map<String,Object> renewed=body(ok(sync.renewSession(maker,k(),dev,new Renew(ver(afterLogout),60))));
  ok(submit(nurse,dev,cmd("note.add","n1",1,1)));                    // works again after renewal
  // replacement: revoke + new device for another user; bound_user never mutates
  String newKey="dev-"+UUID.randomUUID().toString().substring(0,8);
  assertEquals("reason_required",code(()->sync.replaceDevice(maker,k(),dev,new Replace(ver(renewed),newKey,nurse2.id(),"Spare",60,50,"x"))));
  assertEquals("stale_version",code(()->sync.replaceDevice(maker,k(),dev,new Replace(1,newKey,nurse2.id(),"Spare",60,50,"Staff reassigned"))));
  Map<String,Object> cur=sync.devices(maker).stream().filter(x->id(x).equals(dev)).findFirst().orElseThrow();
  Map<String,Object> rep=body(ok(sync.replaceDevice(maker,k(),dev,new Replace(ver(cur),newKey,nurse2.id(),"Spare",60,50,"Staff reassigned"))));
  @SuppressWarnings("unchecked") Map<String,Object> oldD=(Map<String,Object>)rep.get("revoked"),newD=(Map<String,Object>)rep.get("replacement");
  assertEquals("REVOKED",oldD.get("status"));assertNotNull(oldD.get("eraseRequestedAt"));assertNull(oldD.get("eraseConfirmedAt"));
  assertEquals("PENDING",newD.get("status"));assertEquals(nurse2.id().toString(),String.valueOf(newD.get("boundUser")));assertEquals(dev.toString(),String.valueOf(newD.get("replacesDeviceId")));
  assertEquals("device_revoked",code(()->submit(nurse,dev,cmd("note.add","n1",1,1))));
  assertEquals("invalid_transition",code(()->sync.replaceDevice(maker,k(),dev,new Replace(ver(oldD),"dev-"+UUID.randomUUID().toString().substring(0,8),nurse2.id(),"Spare",60,50,"Again please"))));
  // remote erase: pending until the device's own user confirms; confirmation is idempotent and write-once
  assertEquals(1,sync.pendingErasures(maker).size());
  assertEquals("device_user_mismatch",code(()->sync.confirmErase(nurse2,k(),dev)));
  assertEquals("invalid_transition",code(()->sync.confirmErase(nurse2,k(),id(newD))));      // active device has no erase request
  Map<String,Object> erased=body(ok(sync.confirmErase(nurse,k(),dev)));
  assertNotNull(erased.get("eraseConfirmedAt"));
  ok(sync.confirmErase(nurse,k(),dev));
  assertTrue(sync.pendingErasures(maker).isEmpty());
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.devices SET erase_confirmed_at=NULL,erase_confirmed_by=NULL WHERE id=?",dev));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.devices SET bound_user=? WHERE id=?",nurse2.id(),dev));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.devices SET erase_requested_at=clock_timestamp() WHERE id=?",id(newD)));   // only a revoked device can be erased
  List<String> actions=admin.queryForList("SELECT action FROM medicuria_offline.audit_events WHERE aggregate_id=? ORDER BY occurred_at,event_id",String.class,dev);
  assertTrue(actions.containsAll(List.of("LOGOUT","RENEW_SESSION","REVOKE","ERASE_CONFIRMED")),actions.toString());
 }
 @Test void plainRevocationAlsoRequestsErasureAndOtherCellsSeeNone(){
  baseline();UUID dev=device(nurse);Map<String,Object> dv=sync.devices(maker).getFirst();
  ok(sync.revokeDevice(maker,k(),dev,new Revoke(ver(dv),"Lost device reported by ward")));
  assertEquals(1,sync.pendingErasures(maker).size());
  Actor other=actor(UUID.randomUUID(),UUID.randomUUID(),Perm.SYNC_READ);
  assertTrue(sync.pendingErasures(other).isEmpty());
 }

 // ---------------------------------------------------------------- two-step device enrolment (maker-checker)
 Reply verify(Actor who,UUID dev,String code){return sync.verifyEnrollment(who,k(),dev,new EnrollmentVerification(code));}
 Map<String,Object> current(UUID dev){return sync.devices(maker).stream().filter(x->id(x).equals(dev)).findFirst().orElseThrow();}
 @Test void registrationIsPendingAndOnlyASecondActorWithTheCodeActivates(){
  baseline();head("n1",ownerA);
  Reply reg=ok(sync.registerDevice(maker,k(),new DeviceRequest("dev-enrol-1","Ward tablet",nurse.id(),60,100)));
  Map<String,Object> d=body(reg);UUID dev=id(d);String code=enrollCode(d);
  assertEquals(201,reg.status());assertEquals("PENDING",d.get("status"));assertEquals(11,code.length());assertNull(d.get("verifiedBy"));
  // the listing never exposes the challenge or its hash
  assertFalse(sync.devices(maker).toString().contains(code));assertFalse(sync.devices(maker).getFirst().containsKey("enrollmentCodeHash"));
  // a PENDING device cannot deliver work, in the service and in the database
  assertEquals("device_pending_verification",code(()->submit(nurse,dev,cmd("note.add","n1",1,1))));
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_offline.commands(id,cell_id,facility_id,device_id,command_id,device_seq,operation_type,record_type,record_key,base_version,base_epoch,fields,payload,payload_hash,created_local_at,expires_at,author_id,status,outcome_code,version) SELECT gen_random_uuid(),cell_id,facility_id,id,gen_random_uuid(),1,'note.add','note','n1',1,1,ARRAY['text'],'{}'::jsonb,repeat('a',64),now()-interval '1 minute',now()+interval '1 day',bound_user,'REJECTED','x',1 FROM medicuria_offline.devices WHERE id=?",dev));
  // DB-level guards: no direct ACTIVE insert, no direct activation, no self-verification evidence
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_offline.devices(id,cell_id,facility_id,device_key,label,bound_user,status,session_expires_at,queue_limit,registered_by,version) VALUES (gen_random_uuid(),?,?,'dev-direct-1','x',?,'ACTIVE',now()+interval '1 hour',5,?,1)",cell,facility,nurse.id(),maker.id()));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.devices SET status='ACTIVE',enrollment_code_hash=NULL WHERE id=?",dev));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.devices SET status='ACTIVE',enrollment_code_hash=NULL,verified_by=registered_by,verified_at=now() WHERE id=?",dev));
  assertEquals("PENDING",admin.queryForObject("SELECT status FROM medicuria_offline.devices WHERE id=?",String.class,dev));
  // wrong actors
  assertEquals("enrollment_checker_must_be_independent",code(()->verify(maker,dev,code)));        // the registrant cannot check their own work
  assertEquals("permission_denied",code(()->verify(nurse,dev,code)));
  assertEquals("invalid_verification_code",code(()->verify(verifier,dev,"short")));
  // the second actor activates; the code is accepted with or without separators and in any case
  Map<String,Object> active=body(ok(verify(verifier,dev,code.toLowerCase().replace("-"," "))));
  assertEquals("ACTIVE",active.get("status"));assertEquals(verifier.id().toString(),String.valueOf(active.get("verifiedBy")));assertNotNull(active.get("verifiedAt"));
  assertNull(admin.queryForObject("SELECT enrollment_code_hash FROM medicuria_offline.devices WHERE id=?",String.class,dev));
  ok(submit(nurse,dev,cmd("note.add","n1",1,1)));
  // replay: same key + same request returns the stored reply; a fresh key cannot reuse the spent code
  UUID key=k();
  assertEquals("invalid_transition",code(()->sync.verifyEnrollment(verifier,key,dev,new EnrollmentVerification(code))));
  assertEquals("invalid_transition",code(()->verify(verifier,dev,code)));
  Actor second=actor(cell,facility,Perm.DEVICE_MANAGE);
  assertEquals("invalid_transition",code(()->verify(second,dev,code)));
  // the plaintext code no longer survives in the stored idempotent reply of the registration
  assertEquals(0L,count("SELECT count(*) FROM medicuria_offline.command_idempotency WHERE response::text LIKE '%'||?||'%'",code.substring(0,5)));
  // verification evidence is write-once and audited with an outbox event in the same transaction
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.devices SET verified_by=? WHERE id=?",second.id(),dev));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.devices SET status='PENDING' WHERE id=?",dev));
  List<String> actions=admin.queryForList("SELECT action FROM medicuria_offline.audit_events WHERE aggregate_id=? ORDER BY occurred_at,event_id",String.class,dev);
  assertEquals(List.of("REGISTER","ENROLLMENT_VERIFIED"),actions);
  assertEquals(count("SELECT count(*) FROM medicuria_offline.audit_events"),count("SELECT count(*) FROM medicuria_offline.outbox"));
 }
 @Test void successfulVerificationReplaysTheStoredReplyForTheSameKey(){
  Map<String,Object> d=pendingDevice(nurse);UUID dev=id(d);String code=enrollCode(d);
  UUID key=k();
  Reply first=sync.verifyEnrollment(verifier,key,dev,new EnrollmentVerification(code));
  Reply again=sync.verifyEnrollment(verifier,key,dev,new EnrollmentVerification(code));
  assertEquals(200,first.status());assertEquals(first.status(),again.status());assertEquals("ACTIVE",body(again).get("status"));
  assertEquals("idempotency_collision",code(()->sync.verifyEnrollment(verifier,key,dev,new EnrollmentVerification("AAAAA-AAAAA"))));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_offline.audit_events WHERE aggregate_id=? AND action='ENROLLMENT_VERIFIED'",dev));
 }
 @Test void wrongCodesAreCountedAcrossRefusalsLockTheChallengeAndReissueRecovers(){
  Map<String,Object> d=pendingDevice(nurse);UUID dev=id(d);String code=enrollCode(d);
  for(int i=1;i<=5;i++){
   Reply bad=verify(verifier,dev,"AAAAA-AAAAA");
   assertEquals(422,bad.status());assertEquals("enrollment_code_invalid",body(bad).get("error"));assertEquals(5-i,((Number)body(bad).get("attemptsRemaining")).intValue());
  }
  assertEquals(5,admin.queryForObject("SELECT enrollment_attempts FROM medicuria_offline.devices WHERE id=?",Integer.class,dev));    // the counter survived the refusals
  assertEquals("enrollment_locked",body(verify(verifier,dev,code)).get("error"));                  // even the right code is refused once locked
  assertEquals("PENDING",admin.queryForObject("SELECT status FROM medicuria_offline.devices WHERE id=?",String.class,dev));
  // only the registrant may reissue, only while PENDING, with the current version
  Map<String,Object> cur=current(dev);
  Actor otherManager=actor(cell,facility,Perm.DEVICE_MANAGE,Perm.SYNC_READ);
  assertEquals("permission_denied",code(()->sync.reissueEnrollment(nurse,k(),dev,new EnrollmentReissue(ver(cur)))));
  assertEquals("permission_denied",code(()->sync.reissueEnrollment(otherManager,k(),dev,new EnrollmentReissue(ver(cur)))));
  assertEquals("stale_version",code(()->sync.reissueEnrollment(maker,k(),dev,new EnrollmentReissue(1))));
  Map<String,Object> fresh=body(ok(sync.reissueEnrollment(maker,k(),dev,new EnrollmentReissue(ver(cur)))));
  String code2=enrollCode(fresh);assertNotEquals(code,code2);
  assertEquals(0,admin.queryForObject("SELECT enrollment_attempts FROM medicuria_offline.devices WHERE id=?",Integer.class,dev));
  assertEquals("enrollment_code_invalid",body(verify(verifier,dev,code)).get("error"));              // the superseded code is dead
  assertEquals("ACTIVE",body(ok(verify(verifier,dev,code2))).get("status"));
  assertEquals("invalid_transition",code(()->sync.reissueEnrollment(maker,k(),dev,new EnrollmentReissue(ver(current(dev))))));   // not once active
 }
 @Test void expiredChallengeIsRefusedWithoutStateChangeAndAHardDbWindowBacksItUp(){
  Map<String,Object> d=pendingDevice(nurse);UUID dev=id(d);String code=enrollCode(d);
  clock.now=clock.now.plusSeconds(15*60+1);
  Reply late=verify(verifier,dev,code);
  assertEquals(422,late.status());assertEquals("enrollment_expired",body(late).get("error"));
  assertEquals("PENDING",admin.queryForObject("SELECT status FROM medicuria_offline.devices WHERE id=?",String.class,dev));
  // database window: a verification stamped after expiry cannot be written even by a privileged session
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.devices SET status='ACTIVE',enrollment_code_hash=NULL,verified_by=gen_random_uuid(),verified_at=enrollment_expires_at+interval '1 second' WHERE id=?",dev));
  // the registrant can reissue; the new code works and the session window starts at activation
  Map<String,Object> fresh=body(ok(sync.reissueEnrollment(maker,k(),dev,new EnrollmentReissue(ver(current(dev))))));
  assertEquals("ACTIVE",body(ok(verify(verifier,dev,enrollCode(fresh)))).get("status"));
  assertTrue(Instant.parse((String)current(dev).get("sessionExpiresAt")).isAfter(clock.instant().plusSeconds(3000)),"session window starts at activation");
 }
 @Test void otherCellsCannotSeeOrVerifyAPendingDeviceAndRevokingItNeedsNoErase(){
  Map<String,Object> d=pendingDevice(nurse);UUID dev=id(d);String code=enrollCode(d);
  Actor foreign=actor(UUID.randomUUID(),UUID.randomUUID(),Perm.DEVICE_MANAGE,Perm.SYNC_READ);
  assertEquals("not_found",code(()->verify(foreign,dev,code)));
  Actor otherFacility=actor(cell,UUID.randomUUID(),Perm.DEVICE_MANAGE,Perm.SYNC_READ);
  assertEquals("not_found",code(()->verify(otherFacility,dev,code)));
  assertTrue(sync.devices(foreign).isEmpty());
  assertEquals("PENDING",admin.queryForObject("SELECT status FROM medicuria_offline.devices WHERE id=?",String.class,dev));
  Map<String,Object> revoked=body(ok(sync.revokeDevice(maker,k(),dev,new Revoke(ver(d),"Wrong tablet registered by mistake"))));
  assertEquals("REVOKED",revoked.get("status"));assertNull(revoked.get("eraseRequestedAt"));
  assertTrue(sync.pendingErasures(maker).isEmpty());
  assertEquals("invalid_transition",code(()->verify(verifier,dev,code)));                              // a revoked challenge can never activate
  assertEquals(0L,count("SELECT count(*) FROM medicuria_offline.command_idempotency WHERE response::text LIKE '%'||?||'%'",code.substring(0,5)));
 }
 // ------------------------------------------------------------------ facility settings (V006)
 @SuppressWarnings("unchecked") Map<String,Object> setting(Map<String,Object> view,String key){
  return ((List<Map<String,Object>>)view.get("settings")).stream().filter(x->key.equals(x.get("key"))).findFirst().orElseThrow();
 }
 @SuppressWarnings("unchecked") Object staleFlag(){return ((List<Map<String,Object>>)sync.status(maker).get("devices")).get(0).get("stale");}
 /** "Longest offline work" on the administrator's settings page: no device session outlives it, whoever registers, renews or replaces the device. */
 @Test void theHospitalSetsHowLongADeviceWorksWithoutTheServer(){
  FacilitySettings fs=new FacilitySettings(db);
  baseline();
  ok(fs.change(maker,k(),"device_session_minutes",new FacilitySettings.Change(120,0L,"Two hours in the wards")));
  Reply reg=ok(sync.registerDevice(maker,k(),new DeviceRequest("dev-long-1","Ward tablet",nurse.id(),1440,100)));
  String ends="SELECT round(extract(epoch FROM session_expires_at-?::timestamptz)/60)::int FROM medicuria_offline.devices WHERE id=?";
  assertEquals(120,admin.queryForObject(ends,Integer.class,clock.instant().toString(),id(body(reg))));
  assertEquals(120,admin.queryForObject("SELECT session_minutes FROM medicuria_offline.devices WHERE id=?",Integer.class,id(body(reg))));
  UUID dev=enrolled(reg);
  clock.now=clock.now.plus(Duration.ofMinutes(119));ok(submit(nurse,dev,cmd("note.add","n1",1,1)));
  clock.now=clock.now.plus(Duration.ofMinutes(2));assertEquals("device_session_expired",code(()->submit(nurse,dev,cmd("note.add","n1",2,1))));
  ok(sync.renewSession(maker,k(),dev,new Renew(admin.queryForObject("SELECT version FROM medicuria_offline.devices WHERE id=?",Long.class,dev),1440)));
  assertEquals(120,admin.queryForObject(ends,Integer.class,clock.instant().toString(),dev));
  ok(sync.renewSession(maker,k(),dev,new Renew(admin.queryForObject("SELECT version FROM medicuria_offline.devices WHERE id=?",Long.class,dev),30)));
  assertEquals(30,admin.queryForObject(ends,Integer.class,clock.instant().toString(),dev),"a shorter session stays possible");
 }
 @Test void facilitySettingsChangeTheDeviceLimitAndTheConflictReasonsForThisHospitalOnly(){
  FacilitySettings fs=new FacilitySettings(db);
  baseline();UUID dev=device(nurse);UUID cf=staleConflict(dev,"n1",false);Map<String,Object> detail=sync.conflict(resolver,cf);
  assertEquals(60L,setting(fs.view(maker),"device_stale_minutes").get("value"));
  assertEquals(60L,setting(fs.view(actor(cell,facility,Perm.CONTRACT_MANAGE)),"device_stale_minutes").get("value"),"whoever changes the settings reads them");
  assertEquals("permission_denied",code(()->fs.view(actor(cell,facility,Perm.HISTORY_READ))));
  assertEquals("permission_denied",code(()->fs.change(nurse,k(),"device_stale_minutes",new FacilitySettings.Change(240,0L,"Remote clinic"))));
  assertEquals("invalid_setting_value",code(()->fs.change(maker,k(),"device_stale_minutes",new FacilitySettings.Change(4,0L,"Remote clinic"))));
  admin.update("UPDATE medicuria_offline.devices SET last_seen_at=?",java.sql.Timestamp.from(clock.instant().minusSeconds(7200)));assertEquals(Boolean.TRUE,staleFlag());
  assertEquals(480L,setting(fs.view(maker),"device_session_minutes").get("value"));
  ok(fs.change(maker,k(),"device_stale_minutes",new FacilitySettings.Change(240,0L,"Remote clinic")));
  assertEquals(Boolean.FALSE,staleFlag());
  assertEquals("stale_version",code(()->fs.change(maker,k(),"device_stale_minutes",new FacilitySettings.Change(120,0L,"Remote clinic"))));
  assertEquals("reason_required",code(()->sync.resolve(resolver,k(),cf,new Resolution(ver(detail),"KEEP_AUTHORITATIVE","PAPER_COPY",null,2))));
  assertEquals("invalid_setting_value",code(()->fs.change(maker,k(),"conflict_reasons",new FacilitySettings.Change(List.of(Map.of("code","PAPER_COPY","en","Paper copy","fr","Copie papier")),0L,"Paper forms are used"))),"OTHER carries a rule and stays");
  ok(fs.change(maker,k(),"conflict_reasons",new FacilitySettings.Change(List.of(Map.of("code","PAPER_COPY","en","Paper copy","fr","Copie papier"),Map.of("code","OTHER","en","Other","fr","Autre")),0L,"Paper forms are used")));
  ok(sync.resolve(resolver,k(),cf,new Resolution(ver(detail),"KEEP_AUTHORITATIVE","PAPER_COPY",null,2)));
  assertEquals(60L,setting(fs.view(actor(cell,UUID.randomUUID(),Perm.SYNC_READ)),"device_stale_minutes").get("value"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.facility_setting_history SET reason='rewritten'"));
 }
 /** The change history says who changed a setting, from which value to which and why, and never shows the changes of another hospital. */
 @Test @SuppressWarnings("unchecked") void settingHistoryTellsWhoChangedWhatInThisHospitalOnly(){
  SettingHistory history=new SettingHistory(db);
  Actor manager=actor(cell,facility,Perm.CONTRACT_MANAGE),elsewhere=actor(cell,k(),Perm.SYNC_READ);
  ok(new FacilitySettings(db).change(manager,k(),"device_stale_minutes",new FacilitySettings.Change(240L,0L,"First value of the test")));
  ok(new FacilitySettings(db).change(manager,k(),"device_stale_minutes",new FacilitySettings.Change(120L,1L,"Second value of the test")));
  var items=(List<Map<String,Object>>)history.list(manager,null,null,null,0,50).get("items");
  assertEquals(2,items.size());
  var last=items.getFirst();
  assertEquals("device_stale_minutes",last.get("key"));assertEquals("CHANGED",last.get("step"));assertEquals(2L,((Number)last.get("version")).longValue());
  assertEquals(240L,((Number)last.get("previousValue")).longValue());assertEquals(120L,((Number)last.get("value")).longValue());
  assertEquals(manager.id().toString(),String.valueOf(last.get("actorId")));assertEquals("Second value of the test",last.get("reason"));assertNotNull(last.get("occurredAt"));
  assertNull(items.get(1).get("previousValue"),"before the first change the standard value was in force");
  var page=history.list(manager,Instant.parse("2000-01-01T00:00:00Z"),null,manager.id(),0,1);
  assertEquals(1,((List<?>)page.get("items")).size());assertEquals(1,page.get("nextOffset"));
  assertEquals(List.of(),history.list(manager,null,null,UUID.randomUUID(),0,50).get("items"),"another person changed nothing");
  assertEquals(List.of(),history.list(elsewhere,null,null,null,0,50).get("items"),"another hospital sees nothing");
 }
 /** V009: each second-person rule is a setting, stamped on the record; a device of one's own always needs somebody else. */
 @Test void aSecondPersonForOfflineWorkIsASettingAndNeverForOnesOwnDevice(){
  Actor one=actor(cell,facility,Perm.CONTRACT_MANAGE,Perm.CONTRACT_APPROVE,Perm.DEVICE_MANAGE,Perm.SYNC_READ);FacilitySettings fs=new FacilitySettings(db);
  Map<String,Object> before=body(ok(sync.createContract(one,k(),new ContractRequest("note.before","note","docs",true,false,false,60))));
  for(String key:List.of("rules_second_person_required","device_second_person_required")){
   var off=new FacilitySettings.Change(0,0L,"One person on site");
   assertEquals(202,fs.change(one,k(),key,off).status(),"the first person only asks");
   assertEquals("second_person_required",code(()->fs.change(one,k(),key,off)));
   assertEquals(0L,count("SELECT count(*) FROM medicuria_offline.facility_settings WHERE setting_key=?",key));
   assertEquals(200,fs.change(maker,k(),key,off).status());
  }
  assertEquals("approver_must_be_independent",code(()->sync.decideContract(one,k(),id(before),new Decision(ver(before),true))),"an older record keeps its rule");
  Map<String,Object> after=body(ok(sync.createContract(one,k(),new ContractRequest("note.after","note","docs",true,false,false,60))));
  ok(sync.decideContract(one,k(),id(after),new Decision(ver(after),true)));
  Map<String,Object> others=body(ok(sync.registerDevice(one,k(),new DeviceRequest("dev-sp-1","Ward tablet",nurse.id(),60,100))));
  assertEquals("ACTIVE",body(ok(verify(one,id(others),enrollCode(others)))).get("status"));
  Map<String,Object> own=body(ok(sync.registerDevice(one,k(),new DeviceRequest("dev-sp-2","Own phone",one.id(),60,100))));
  assertEquals("enrollment_checker_must_be_independent",code(()->verify(one,id(own),enrollCode(own))));
  Map<String,Object> boss=body(ok(sync.registerDevice(maker,k(),new DeviceRequest("dev-sp-3","Ward tablet",nurse.id(),60,100))));
  assertEquals("enrollment_checker_must_be_independent",code(()->verify(maker,id(boss),enrollCode(boss))),"no use of it for whoever switched it off");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.devices SET single_person_allowed=NOT single_person_allowed WHERE id=?",id(own)));
 }
 /** V009: the hospital picks the jobs that may be the second person. The right is still needed, a pick nobody holds or that gives oneself the decision is refused. */
 @Test void theHospitalPicksTheJobsThatMayBeTheSecondPerson(){
  var nobody=new SecondJobs(db,new JobHolders((c,f,j)->false));var jobs=new SecondJobs(db,new JobHolders((c,f,j)->true));
  Actor manager=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.CONTRACT_MANAGE,Perm.CONTRACT_APPROVE));String director="JOB_HOSPITAL_DIRECTOR";
  assertEquals("BY_RIGHT",jobs.settings(manager).get("jobs"));
  assertEquals("picked_jobs_without_holder",code(()->nobody.choose(manager,k(),new SecondJobs.SecondJobsChange(director,0,"The director decides"))));
  assertEquals("job_holders_unavailable",code(()->new SecondJobs(db,new JobHolders(null)).choose(manager,k(),new SecondJobs.SecondJobsChange(director,0,"The director decides"))));
  assertEquals("invalid_second_jobs",code(()->jobs.choose(manager,k(),new SecondJobs.SecondJobsChange("JOB_CASHIER",0,"The director decides"))));
  assertEquals(200,jobs.choose(manager,k(),new SecondJobs.SecondJobsChange(director,0,"The director decides")).status());
  assertEquals("stale_version",code(()->jobs.choose(manager,k(),new SecondJobs.SecondJobsChange("BY_RIGHT",0,"Back to the right"))));
  assertEquals("own_access_forbidden",code(()->jobs.choose(manager,k(),new SecondJobs.SecondJobsChange("BY_RIGHT",1,"Back to the right"))));
  assertEquals(Set.of("JOB_DOCTOR"),SecondJobs.held(List.of("JOB_DOCTOR")));assertEquals(Set.of(),SecondJobs.held(null));
  for(Object wrong:List.of("JOB_DOCTOR",List.of("doctor"),List.of("JOB_DOCTOR","JOB_DOCTOR")))assertThrows(IllegalArgumentException.class,()->SecondJobs.held(wrong));
  Map<String,Object> c=body(ok(sync.createContract(maker,k(),new ContractRequest("note.jobs","note","docs",true,false,false,60))));
  Actor plain=actor(cell,facility,Perm.CONTRACT_APPROVE),picked=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.CONTRACT_APPROVE),Set.of(director)),noRight=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.SYNC_READ),Set.of(director));
  assertEquals("second_job_required",code(()->sync.decideContract(plain,k(),id(c),new Decision(ver(c),true))));
  assertEquals("permission_denied",code(()->sync.decideContract(noRight,k(),id(c),new Decision(ver(c),true))),"the pick gives nobody the right");
  assertThrows(DataAccessException.class,()->db.scoped(plain,()->db.jdbc.update("UPDATE medicuria_offline.contracts SET status='ACTIVE',approved_by=?,version=version+1 WHERE id=?",plain.id(),id(c))),"the database asks again");
  ok(sync.decideContract(picked,k(),id(c),new Decision(ver(c),true)));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_offline.contracts WHERE id=? AND second_jobs=?",id(c),director));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_offline.second_job_picks SET jobs='BY_RIGHT'"));
 }
}
