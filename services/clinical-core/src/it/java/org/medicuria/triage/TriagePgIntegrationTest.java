package org.medicuria.triage;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.postgresql.ds.PGSimpleDataSource;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;

/**
 * M03 triage (V017-V019 secure schema + R035 overlay) on a REAL PostgreSQL 18.6 as the restricted NON-OWNER NOBYPASSRLS runtime role,
 * driven through the real coordinator / gateway / HTTP handlers. Synthetic identities and synthetic free text only; the priority code is an
 * opaque clinician-entered string (no triage scale or threshold is encoded anywhere). Not a clinical or hospital acceptance test.
 */
final class TriagePgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static PGSimpleDataSource runtimeSource(){var d=new PGSimpleDataSource();d.setUrl(env("MEDICURIA_CC_TEST_JDBC_URL"));d.setUser(env("MEDICURIA_CC_TEST_DB_USER"));d.setPassword(env("MEDICURIA_CC_TEST_DB_PASSWORD"));return d;}
 private static PGSimpleDataSource adminSource(){var d=new PGSimpleDataSource();d.setUrl(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"));d.setUser(env("MEDICURIA_CC_TEST_ADMIN_USER"));d.setPassword(env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));return d;}
 private static final SecretKey KEY=new SecretKeySpec(new byte[]{1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32},"AES");
 private static final TriageJdbcPersistence.KeyResolver KEYS=new TriageJdbcPersistence.KeyResolver(){
  public SecretKey activeKey(){return KEY;} public SecretKey resolve(String id){if(!"kms-dev-test-01".equals(id))throw new SecurityException("unknown key");return KEY;} public String activeId(){return "kms-dev-test-01";}};
 private static final Set<String> CAPS=Set.of("triage:intake","triage:queue","triage:manage","triage:assess","triage:sign","triage:prioritize","triage:handover","triage:receive","triage:read");
 private static final String MARKER="SYNTHETIC-PRIORITY-MARKER-7431";

 private final UUID tenant=UUID.randomUUID(),facility=UUID.randomUUID(),patient=UUID.randomUUID(),actor=UUID.randomUUID(),prioritizer=UUID.randomUUID(),station=UUID.randomUUID();
 private final TriageJdbcPersistence port=new TriageJdbcPersistence(runtimeSource(),KEYS);
 private final TriageCommandCoordinator coordinator=new TriageCommandCoordinator(port,TestPatientGates.ALLOW_ALL);
 private final TriageAuthenticatedCommandGateway gateway=new TriageAuthenticatedCommandGateway(coordinator);
 private HttpServer server;

 private TrustedAccessContext who(UUID t,UUID f,UUID a,UUID p,Set<String> caps){return new TrustedAccessContext(t,f,a,caps,Set.of(p));}
 private TrustedClinicalAccessEvidence proof(TrustedAccessContext c,UUID p){Instant n=Instant.now();return new TrustedClinicalAccessEvidence(c.tenantId(),c.facilityId(),c.actorId(),p,n.minusSeconds(600),n.plusSeconds(600),true,true,true,true,true,true,true,c.capabilities());}
 private TriageCommand cmd(int expected){return new TriageCommand(UUID.randomUUID(),actor,Instant.now(),expected,"Reviewed rationale");}
 private TriagePersistencePort.Scope scope(UUID c){return new TriagePersistencePort.Scope(tenant,facility,patient,c);}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private TriageCommandCoordinator.Result arrive(UUID caseId)throws Exception{var me=who(tenant,facility,actor,patient,CAPS);return coordinator.arrive(me,proof(me,patient),scope(caseId),cmd(0),null);}
 private TriageCommandCoordinator.Result step(UUID caseId,int rev,TriageAuthenticatedCommandGateway.Input in){var me=who(tenant,facility,actor,patient,CAPS);return gateway.execute(me,proof(me,patient),scope(caseId),cmd(rev),in);}
 /** Maker-checker: the clinician priority is set by a different person from the one who signed the assessment. */
 private TriageCommandCoordinator.Result stepAs(UUID who,UUID caseId,int rev,TriageAuthenticatedCommandGateway.Input in){var me=who(tenant,facility,who,patient,CAPS);return gateway.execute(me,proof(me,patient),scope(caseId),new TriageCommand(UUID.randomUUID(),who,Instant.now(),rev,"Reviewed rationale"),in);}
 private int journey(UUID caseId){
  int r=arrive0(caseId);
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.text("ARRIVAL_CHANNEL","APPOINTMENT")).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.reference("QUEUE_ENQUEUE",station)).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("QUEUE_CALL")).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("ASSESSMENT_BEGIN")).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.observation("OBSERVATION_RECORD",new TriageCase.Observation(UUID.randomUUID(),"pulse","72","/min",Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS),actor,null))).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("ASSESSMENT_ATTEST")).revision();
  r=stepAs(prioritizer,caseId,r,TriageAuthenticatedCommandGateway.Input.text("CLINICIAN_PRIORITY_SET",MARKER)).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.reference("CLINICIAN_ASSIGNMENT",actor)).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("HANDOVER_REQUEST")).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("HANDOVER_ACCEPT")).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.text("HANDOVER_NOTE","Receiving team aware of current observations")).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("RECEIVER_ACKNOWLEDGEMENT")).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("HANDOVER_FINALIZED")).revision();
  r=step(caseId,r,TriageAuthenticatedCommandGateway.Input.simple("TRIAGE_CLOSED")).revision();
  return r;
 }
 /** Decision 1: first look before payment, emergency never waits for payment, and only a live M19 clearance releases a routine call. */
 @Test void aRoutineCallNeedsTheFirstLookAndALiveClearanceWhileAnEmergencyNeedsNeither()throws Exception{
  ready();
  var asked=new java.util.concurrent.atomic.AtomicInteger();var answer=new java.util.concurrent.atomic.AtomicReference<>(TriagePaymentClearance.Answer.UNAVAILABLE);
  TriagePaymentClearance m19=(a,p,c)->{
   asked.incrementAndGet();assertEquals(patient,p);
   // the case row is free while M19 is asked: another session can lock it at once
   try(Connection x=admin();PreparedStatement s=x.prepareStatement("SELECT 1 FROM medicuria_triage_secure_cases_quarantine WHERE case_id=? FOR UPDATE NOWAIT")){s.setObject(1,c);s.executeQuery();}catch(SQLException e){throw new AssertionError(e);}
   return answer.get();
  };
  var gated=new TriageAuthenticatedCommandGateway(coordinator,x->Optional.empty(),m19);var me=who(tenant,facility,actor,patient,CAPS);
  java.util.function.BiFunction<UUID,Integer,java.util.function.BiFunction<String,String,TriageCommandCoordinator.Result>> run=(c,r)->(action,text)->gated.execute(me,proof(me,patient),scope(c),cmd(r),new TriageAuthenticatedCommandGateway.Input(action,text,null,null));
  UUID c=UUID.randomUUID();int r=arrive(c).revision();
  r=gated.execute(me,proof(me,patient),scope(c),cmd(r),TriageAuthenticatedCommandGateway.Input.reference("QUEUE_ENQUEUE",station)).revision();final int waiting=r;
  assertEquals("first_look_required",assertThrows(TriageRoutineCallRefused.class,()->run.apply(c,waiting).apply("QUEUE_CALL",null)).code());
  assertEquals(0,asked.get(),"money is not looked at before the first look");
  assertThrows(IllegalArgumentException.class,()->run.apply(c,waiting).apply("FIRST_LOOK","MAYBE"));
  r=run.apply(c,r).apply("FIRST_LOOK","NO_EMERGENCY_SIGNS").revision();final int screened=r;
  assertEquals("payment_clearance_unavailable",assertThrows(TriageRoutineCallRefused.class,()->run.apply(c,screened).apply("QUEUE_CALL",null)).code());
  for(String state:List.of("NO_ACCOUNT","NO_CHARGE","UNPAID","PARTIAL","DISPUTED","UNVERIFIED_ELECTRONIC")){
   answer.set(new TriagePaymentClearance.Answer(state,false,null));
   assertEquals("payment_not_cleared",assertThrows(TriageRoutineCallRefused.class,()->run.apply(c,screened).apply("QUEUE_CALL",null)).code(),state);
  }
  assertEquals(screened,(int)count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",c),"refusals wrote nothing");
  r=run.apply(c,r).apply("PAYMENT_CHECK",null).revision();
  assertEquals("UNVERIFIED_ELECTRONIC",port.<TriageCase>transaction(t->t.loadLocked(scope(c))).metadata().get("paymentState"));
  answer.set(new TriagePaymentClearance.Answer("PAID",true,"acc:3"));
  var call=cmd(r);var done=gated.execute(me,proof(me,patient),scope(c),call,TriageAuthenticatedCommandGateway.Input.simple("QUEUE_CALL"));
  answer.set(TriagePaymentClearance.Answer.UNAVAILABLE);int before=asked.get();
  assertTrue(gated.execute(me,proof(me,patient),scope(c),call,TriageAuthenticatedCommandGateway.Input.simple("QUEUE_CALL")).replay());assertEquals(before,asked.get());
  var called=port.<TriageCase>transaction(t->t.loadLocked(scope(c)));
  assertEquals(List.of("PAID","acc:3"),List.of(called.metadata().get("paymentState"),called.metadata().get("paymentReference")));
  assertEquals(0L,count("SELECT count(*) FROM triage_emergency_changes WHERE case_id=?",c),"a routine case never carries the mark");
  // care that has begun is never interrupted by a later refund or outage
  run.apply(c,done.revision()).apply("ASSESSMENT_BEGIN",null);
  // an emergency first look and a manual escalation are called with M19 down and never ask it
  for(String kind:List.of("FIRST_LOOK","ESCALATION_RAISED")){
   UUID e=UUID.randomUUID();int q=arrive(e).revision();
   q=gated.execute(me,proof(me,patient),scope(e),cmd(q),TriageAuthenticatedCommandGateway.Input.reference("QUEUE_ENQUEUE",station)).revision();
   q=run.apply(e,q).apply(kind,kind.equals("FIRST_LOOK")?"EMERGENCY":null).revision();int asks=asked.get();
   run.apply(e,q).apply("QUEUE_CALL",null);assertEquals(asks,asked.get());
   var bypass=port.<TriageCase>transaction(t->t.loadLocked(scope(e)));
   assertEquals(TriageCase.Stage.CALLED,bypass.stage());assertEquals("EMERGENCY_BYPASS",bypass.metadata().get("paymentState"));
   // the payment rule reads the mark outside the encrypted case (V1388); a corrected first look withdraws it
   assertEquals(1L,count("SELECT count(*) FROM triage_emergency_changes WHERE case_id=? AND emergency",e));
   if(kind.equals("FIRST_LOOK"))run.apply(e,bypass.revision()).apply("FIRST_LOOK","NO_EMERGENCY_SIGNS");
   assertEquals(kind.equals("FIRST_LOOK")?1L:0L,count("SELECT count(*) FROM triage_emergency_changes WHERE case_id=? AND NOT emergency",e));
  }
  // the screen tells the doctor with the reason of the first look; a wrong first look is withdrawn while that alert is still open
  UUID w=UUID.randomUUID();int k=arrive(w).revision();
  k=run.apply(w,k).apply("FIRST_LOOK","EMERGENCY").revision();k=run.apply(w,k).apply("ESCALATION_RAISED",null).revision();
  k=run.apply(w,k).apply("FIRST_LOOK","NO_EMERGENCY_SIGNS").revision();
  assertEquals(1L,count("SELECT count(*) FROM triage_emergency_changes WHERE case_id=? AND NOT emergency",w));
  run.apply(w,k).apply("FIRST_LOOK","EMERGENCY");
  assertEquals(2L,count("SELECT count(*) FROM triage_emergency_changes WHERE case_id=? AND emergency",w),"found again: marked again");
 }
 @Test void theM19AnswerIsReadStrictly(){
  UUID c=UUID.randomUUID();var me=who(tenant,facility,actor,patient,CAPS);
  java.util.function.Function<Object,TriagePaymentClearance.Answer> read=body->TriagePaymentClearance.over((a,path)->{assertTrue(path.endsWith("/clearance/visits/"+c+"?patientRef="+patient));return Optional.ofNullable(body);},new TriagePaymentClearance.Policy(Set.of("PAID","INSURED","CREDIT","EXEMPT","NOT_REQUIRED"))).current(me,patient,c);
  assertEquals(new TriagePaymentClearance.Answer("PAID",true,"a:1"),read.apply(Map.of("visitRef",c.toString(),"state","PAID","cleared",true,"decisionRef","a:1")));
  assertEquals("PARTIAL",read.apply(Map.of("visitRef",c.toString(),"state","PARTIAL","cleared",false,"decisionRef","a:1")).state());
  for(Object bad:Arrays.asList(null,"x",Map.of(),Map.of("visitRef",UUID.randomUUID().toString(),"state","PAID","cleared",true,"decisionRef","a:1"),Map.of("visitRef",c.toString(),"state","PAID","cleared",true)))
   assertEquals(TriagePaymentClearance.Answer.UNAVAILABLE,read.apply(bad));
  // M19 says cleared but the facility policy does not list the state: not cleared
  assertFalse(read.apply(Map.of("visitRef",c.toString(),"state","PARTIAL","cleared",true,"decisionRef","a:1")).cleared());
  assertEquals(TriagePaymentClearance.Answer.UNAVAILABLE,TriagePaymentClearance.over((a,p)->{throw new org.medicuria.safety.SafetyRefused("unavailable");},new TriagePaymentClearance.Policy(Set.of("PAID"))).current(me,patient,c));
  assertSame(TriagePaymentClearance.UNCONFIGURED,TriagePaymentClearance.configured(Map.of(),cellless(),tenant,Clock.systemUTC()));
 }
 private static UUID cellless(){return UUID.randomUUID();}
 private int arrive0(UUID caseId){try{return arrive(caseId).revision();}catch(Exception e){throw new RuntimeException(e);}}

 @AfterEach void stop(){if(server!=null){server.stop(0);server=null;}}

 @Test void fullStateMachineCommitsEncryptedSnapshotLedgerOutboxAndReceiptsAtomically()throws Exception{
  ready();UUID id=UUID.randomUUID();
  int last=journey(id);assertEquals(15,last);
  assertEquals(15L,count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",id));
  assertEquals(15L,count("SELECT count(*) FROM medicuria_triage_secure_outbox_quarantine WHERE case_id=? AND published_at IS NULL",id));
  assertEquals(15L,count("SELECT count(*) FROM medicuria_triage_secure_receipts_quarantine WHERE case_id=?",id));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_triage_secure_cases_quarantine WHERE case_id=? AND revision=15",id));
  // V1280: each step names its person, tied to its event by the digest.
  assertEquals(15L,count("SELECT count(*) FROM triage_command_audit t JOIN medicuria_triage_secure_events_quarantine e USING(tenant_id,facility_id,patient_id,case_id,revision) WHERE t.case_id=? AND t.event_digest=e.event_digest AND t.command_id=e.command_id",id));
  assertEquals(1L,count("SELECT count(*) FROM triage_command_audit WHERE case_id=? AND actor_id=? AND operation='triage.clinician_priority_set'",id,prioritizer));
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT encrypted_snapshot FROM medicuria_triage_secure_cases_quarantine WHERE case_id=?")){
   s.setObject(1,id);try(ResultSet r=s.executeQuery()){r.next();String raw=new String(r.getBytes(1),java.nio.charset.StandardCharsets.ISO_8859_1);assertFalse(raw.contains(MARKER),"snapshot is ciphertext, no plaintext clinical content");assertFalse(raw.contains("pulse"));}
  }
  // The read path re-opens, re-verifies the whole hash chain against events/receipts/outbox and returns the history.
  var me=who(tenant,facility,actor,patient,CAPS);
  var reader=new TriageAuthenticatedReadGateway(port);
  var hist=reader.read(me,proof(me,patient),patient,List.of(id),TriageAuthenticatedReadGateway.View.CASE_HISTORY,Instant.now(),null,null);
  assertEquals(15,hist.history().size());
  var summary=reader.read(me,proof(me,patient),patient,List.of(id),TriageAuthenticatedReadGateway.View.CASE_SUMMARY,Instant.now(),null,null);
  assertEquals(TriageCase.Stage.CLOSED,summary.summaries().get(0).stage());
  // terminal state: no further command is accepted and nothing is written
  assertThrows(TriageCommandConflict.class,()->step(id,15,TriageAuthenticatedCommandGateway.Input.simple("TRIAGE_CLOSED")));
  assertEquals(15L,count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",id));
 }

 /** R1220: "Escalate now" by a nurse who holds triage:assess and not triage:prioritize leaves one alert event, also after a retry, with identifiers only. */
 @Test void anEscalationWritesOneAlertEventInItsOwnTransaction()throws Exception{
  ready();UUID cell=UUID.randomUUID();
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,facility,"TE-"+facility);
  }
  UUID id=UUID.randomUUID();int r=arrive(id).revision();
  var alerting=new TriageAuthenticatedCommandGateway(coordinator).alertingEscalations(TriageEscalationRelay::raise);
  var nurse=who(tenant,facility,actor,patient,Set.of("triage:read","triage:assess"));var command=cmd(r);
  var in=TriageAuthenticatedCommandGateway.Input.simple("ESCALATION_RAISED");
  assertFalse(alerting.execute(nurse,proof(nurse,patient),scope(id),command,in).replay());
  assertTrue(alerting.execute(nurse,proof(nurse,patient),scope(id),command,in).replay());
  String mine="SELECT count(*) FROM clinical_outbox WHERE aggregate_type='triage_escalation' AND event_type='triage.escalation.raised' AND aggregate_id=?";
  assertEquals(1L,count(mine,id));
  assertEquals(1L,count(mine+" AND payload=jsonb_build_object('caseId',?::text,'patientId',?::text,'severity','CRITICAL')",id,id.toString(),patient.toString()),"identifiers and the severity only");
  UUID other=UUID.randomUUID();int q=arrive(other).revision();
  assertThrows(TriageCommandConflict.class,()->alerting.execute(nurse,proof(nurse,patient),scope(other),cmd(q+5),in));
  assertEquals(0L,count(mine,other),"a refused escalation alerts nobody");
 }

 @Test void replayIsIdempotentAndReusedCommandIdWithDifferentPayloadIsRefused()throws Exception{
  ready();UUID id=UUID.randomUUID();var me=who(tenant,facility,actor,patient,CAPS);var p=proof(me,patient);
  var intake=cmd(0);var a=coordinator.arrive(me,p,scope(id),intake,null);assertFalse(a.replay());
  var again=coordinator.arrive(me,p,scope(id),intake,null);assertTrue(again.replay());assertEquals(a.auditDigest(),again.auditDigest());
  assertEquals(1L,count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",id));
  var c1=cmd(1);var in=TriageAuthenticatedCommandGateway.Input.text("ARRIVAL_CHANNEL","WALK_IN");
  var first=gateway.execute(me,p,scope(id),c1,in);assertFalse(first.replay());
  var rep=gateway.execute(me,p,scope(id),c1,in);assertTrue(rep.replay());assertEquals(first.auditDigest(),rep.auditDigest());
  assertThrows(SecurityException.class,()->gateway.execute(me,p,scope(id),c1,TriageAuthenticatedCommandGateway.Input.text("ARRIVAL_CHANNEL","REFERRAL")));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",id));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_triage_secure_receipts_quarantine WHERE case_id=?",id));
  assertThrows(TriageCommandConflict.class,()->gateway.execute(me,p,scope(id),cmd(1),TriageAuthenticatedCommandGateway.Input.text("ARRIVAL_CHANNEL","TRANSFER")),"stale revision");
  assertEquals(2L,count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",id));
 }

 @Test void concurrentCommandsAtOneRevisionAdmitExactlyOneAndSameCommandIdAdmitsOneEffect()throws Exception{
  ready();UUID id=UUID.randomUUID();arrive(id);
  var pool=Executors.newFixedThreadPool(8);var go=new CountDownLatch(1);List<Future<Integer>> fs=new ArrayList<>();
  for(int i=0;i<8;i++){final String ch=i%2==0?"WALK_IN":"REFERRAL";fs.add(pool.submit(()->{go.await();try{step(id,1,TriageAuthenticatedCommandGateway.Input.text("ARRIVAL_CHANNEL",ch));return 1;}catch(TriageCommandConflict e){return e.staleRevision()?0:-1;}}));}
  go.countDown();int won=0,stale=0;for(var f:fs){int v=f.get(60,TimeUnit.SECONDS);if(v==1)won++;else if(v==0)stale++;}pool.shutdown();
  assertEquals(1,won);assertEquals(7,stale);
  assertEquals(2L,count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",id));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_triage_secure_outbox_quarantine WHERE case_id=?",id));
  // one command id raced by 8 retries: one effect, the rest replay
  UUID id2=UUID.randomUUID();arrive(id2);var one=cmd(1);var me=who(tenant,facility,actor,patient,CAPS);var p=proof(me,patient);
  var pool2=Executors.newFixedThreadPool(8);var go2=new CountDownLatch(1);List<Future<Boolean>> rs=new ArrayList<>();
  for(int i=0;i<8;i++)rs.add(pool2.submit(()->{go2.await();return gateway.execute(me,p,scope(id2),one,TriageAuthenticatedCommandGateway.Input.text("ARRIVAL_CHANNEL","WALK_IN")).replay();}));
  go2.countDown();int fresh=0;for(var f:rs)if(!f.get(60,TimeUnit.SECONDS))fresh++;pool2.shutdown();
  assertEquals(1,fresh);assertEquals(2L,count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",id2));
 }

 @Test void rlsHidesRowsOutsideTheBoundScopeAndDeniesForgedWritesAndAuditMutation()throws Exception{
  ready();UUID id=UUID.randomUUID();arrive(id);
  try(Connection c=runtime()){
   c.setAutoCommit(false);
   assertEquals(0L,scalar(c,"SELECT count(*) FROM medicuria_triage_secure_cases_quarantine"),"no scope set -> zero rows");
   bind(c,UUID.randomUUID(),facility,patient);assertEquals(0L,scalar(c,"SELECT count(*) FROM medicuria_triage_secure_cases_quarantine"),"other tenant");
   bind(c,tenant,UUID.randomUUID(),patient);assertEquals(0L,scalar(c,"SELECT count(*) FROM medicuria_triage_secure_cases_quarantine"),"other facility");
   bind(c,tenant,facility,UUID.randomUUID());assertEquals(0L,scalar(c,"SELECT count(*) FROM medicuria_triage_secure_cases_quarantine"),"other patient");
   bind(c,tenant,facility,patient);assertEquals(1L,scalar(c,"SELECT count(*) FROM medicuria_triage_secure_cases_quarantine WHERE case_id='"+id+"'"));
   c.rollback();
  }
  // forged insert for another tenant is refused by the WITH CHECK policy
  try(Connection c=runtime()){
   c.setAutoCommit(false);bind(c,tenant,facility,patient);
   var e=assertThrows(SQLException.class,()->exec(c,"INSERT INTO medicuria_triage_secure_cases_quarantine(tenant_id,facility_id,patient_id,case_id,revision,encryption_key_id,encrypted_snapshot,state_digest,updated_at) VALUES(?,?,?,?,1,'k',?,?,now())",UUID.randomUUID(),facility,patient,UUID.randomUUID(),new byte[40],"a".repeat(64)));
   assertEquals("42501",e.getSQLState());c.rollback();
  }
  // no DELETE, no event/receipt/outbox UPDATE, no content update of the outbox, no TRUNCATE for the runtime role
  for(String sql:List.of("DELETE FROM medicuria_triage_secure_cases_quarantine","UPDATE medicuria_triage_secure_events_quarantine SET operation='X'","DELETE FROM medicuria_triage_secure_events_quarantine","UPDATE medicuria_triage_secure_receipts_quarantine SET revision=9","UPDATE medicuria_triage_secure_outbox_quarantine SET published_at=now()","DELETE FROM medicuria_triage_secure_outbox_quarantine","TRUNCATE medicuria_triage_secure_events_quarantine","UPDATE medicuria_triage_secure_cases_quarantine SET tenant_id=tenant_id")){
   try(Connection c=runtime()){c.setAutoCommit(false);bind(c,tenant,facility,patient);var e=assertThrows(SQLException.class,()->exec(c,sql),sql);assertEquals("42501",e.getSQLState(),sql);c.rollback();}
  }
  // even the owner cannot rewrite audit evidence (append-only triggers)
  try(Connection c=admin()){assertThrows(SQLException.class,()->exec(c,"UPDATE medicuria_triage_secure_events_quarantine SET operation='X' WHERE case_id=?",id));assertThrows(SQLException.class,()->exec(c,"DELETE FROM medicuria_triage_secure_receipts_quarantine WHERE case_id=?",id));}
  // a tenant/facility/patient mismatch through the port yields "unavailable", never another scope's case
  var other=who(UUID.randomUUID(),facility,actor,patient,CAPS);
  var foreign=new TriagePersistencePort.Scope(other.tenantId(),facility,patient,id);
  assertThrows(SecurityException.class,()->gateway.execute(other,proof(other,patient),foreign,new TriageCommand(UUID.randomUUID(),actor,Instant.now(),1,"r"),TriageAuthenticatedCommandGateway.Input.text("ARRIVAL_CHANNEL","WALK_IN")));
  UUID otherPatient=UUID.randomUUID();var op=who(tenant,facility,actor,otherPatient,CAPS);
  assertThrows(SecurityException.class,()->gateway.execute(op,proof(op,otherPatient),new TriagePersistencePort.Scope(tenant,facility,otherPatient,id),cmd(1),TriageAuthenticatedCommandGateway.Input.text("ARRIVAL_CHANNEL","WALK_IN")),"IDOR: right case id, wrong patient");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",id));
 }

 /** A board reads one snapshot: it does not wait for a nurse who is saving the case, the database refuses it any write, and the row policies still apply. */
 @Test void aBoardReadWaitsForNobodyWritesNothingAndKeepsTheRowPolicies()throws Exception{
  ready();UUID id=UUID.randomUUID();arrive(id);
  var me=who(tenant,facility,actor,patient,CAPS);var reader=new TriageAuthenticatedReadGateway(port);
  try(Connection saving=admin()){
   saving.setAutoCommit(false);
   try(PreparedStatement s=saving.prepareStatement("SELECT 1 FROM medicuria_triage_secure_cases_quarantine WHERE case_id=? FOR UPDATE")){s.setObject(1,id);assertTrue(s.executeQuery().next());}
   assertEquals(1,reader.read(me,proof(me,patient),patient,List.of(id),TriageAuthenticatedReadGateway.View.FACILITY_QUEUE,Instant.now(),null,null).summaries().size());
   assertThrows(IllegalStateException.class,()->port.transaction(tx->tx.loadShared(scope(id))),"an ordinary transaction still waits for the writer");
   saving.rollback();
  }
  TriageCase stored=port.reading(tx->tx.loadShared(scope(id)));
  var refused=assertThrows(IllegalStateException.class,()->port.reading(tx->{tx.create(stored);return null;}));
  assertEquals("25006",((SQLException)refused.getCause()).getSQLState(),"read-only transaction");
  assertNull(port.<TriageCase>reading(tx->tx.loadShared(new TriagePersistencePort.Scope(tenant,UUID.randomUUID(),patient,id))),"another facility");
  assertNull(port.<TriageCase>reading(tx->tx.loadShared(new TriagePersistencePort.Scope(tenant,facility,UUID.randomUUID(),id))),"another patient");
  assertThrows(SecurityException.class,()->new TriageJdbcPersistence(adminSource(),KEYS).reading(tx->tx.loadShared(scope(id))),"an unrestricted role is refused");
  // The connection that served a read serves the next write.
  assertEquals(2,step(id,1,TriageAuthenticatedCommandGateway.Input.text("ARRIVAL_CHANNEL","WALK_IN")).revision());
 }

 @Test void failsClosedForPrivilegedConnectionsAndMissingCapability()throws Exception{
  ready();
  var privileged=new TriageJdbcPersistence(adminSource(),KEYS);
  var me=who(tenant,facility,actor,patient,CAPS);
  assertThrows(SecurityException.class,()->new TriageCommandCoordinator(privileged,TestPatientGates.ALLOW_ALL).arrive(me,proof(me,patient),scope(UUID.randomUUID()),cmd(0),null),"superuser/owner connection refused");
  var reader=who(tenant,facility,actor,patient,Set.of("triage:read"));UUID id=UUID.randomUUID();arrive(id);
  assertThrows(SecurityException.class,()->gateway.execute(reader,proof(reader,patient),scope(id),cmd(1),TriageAuthenticatedCommandGateway.Input.text("ARRIVAL_CHANNEL","WALK_IN")),"read-only role cannot mutate");
  assertThrows(SecurityException.class,()->coordinator.arrive(reader,proof(reader,patient),scope(UUID.randomUUID()),cmd(0),null));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",id));
 }

 @Test void tamperedSnapshotOrLedgerFailsClosedOnRead()throws Exception{
  ready();UUID id=UUID.randomUUID();arrive(id);step(id,1,TriageAuthenticatedCommandGateway.Input.text("ARRIVAL_CHANNEL","WALK_IN"));
  var me=who(tenant,facility,actor,patient,CAPS);var reader=new TriageAuthenticatedReadGateway(port);
  try(Connection c=admin()){exec(c,"UPDATE medicuria_triage_secure_cases_quarantine SET encrypted_snapshot=set_byte(encrypted_snapshot,40,get_byte(encrypted_snapshot,40)#1) WHERE case_id=?",id);}
  assertThrows(SecurityException.class,()->reader.read(me,proof(me,patient),patient,List.of(id),TriageAuthenticatedReadGateway.View.CASE_SUMMARY,Instant.now(),null,null));
  assertThrows(SecurityException.class,()->step(id,2,TriageAuthenticatedCommandGateway.Input.text("ARRIVAL_CHANNEL","REFERRAL")),"no write on an unreadable case");
  assertEquals(2L,count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",id));
 }

 @Test void outboxDispatcherMayOnlyStampPublishedAtOnPendingRows()throws Exception{
  ready();UUID id=UUID.randomUUID();arrive(id);
  var d=new PGSimpleDataSource();d.setUrl(env("MEDICURIA_CC_TEST_JDBC_URL"));d.setUser("medicuria_outbox_dispatcher");d.setPassword(env("MEDICURIA_CC_TEST_DB_PASSWORD"));
  try(Connection c=d.getConnection()){
   c.setAutoCommit(false);
   assertTrue(scalar(c,"SELECT count(*) FROM medicuria_triage_secure_outbox_quarantine WHERE case_id='"+id+"' AND published_at IS NULL")>=1);
   assertEquals("42501",assertThrows(SQLException.class,()->exec(c,"UPDATE medicuria_triage_secure_outbox_quarantine SET event_digest=repeat('a',64) WHERE case_id=?",id)).getSQLState());
   c.rollback();c.setAutoCommit(false);
   assertEquals("42501",assertThrows(SQLException.class,()->scalar(c,"SELECT count(*) FROM medicuria_triage_secure_cases_quarantine")).getSQLState(),"dispatcher cannot read clinical snapshots");
   c.rollback();c.setAutoCommit(false);
   exec(c,"UPDATE medicuria_triage_secure_outbox_quarantine SET published_at=now() WHERE case_id=?",id);c.commit();
  }
  assertEquals(0L,count("SELECT count(*) FROM medicuria_triage_secure_outbox_quarantine WHERE case_id=? AND published_at IS NULL",id));
 }

 private static long scalar(Connection c,String sql)throws SQLException{try(Statement s=c.createStatement();ResultSet r=s.executeQuery(sql)){r.next();return r.getLong(1);}}
 private static void bind(Connection c,UUID t,UUID f,UUID p)throws SQLException{try(PreparedStatement s=c.prepareStatement("SELECT set_config('app.tenant_id',?,true),set_config('app.facility_id',?,true),set_config('app.patient_id',?,true)")){s.setString(1,t.toString());s.setString(2,f.toString());s.setString(3,p.toString());s.executeQuery().close();}}

 // ---- HTTP boundary over loopback: bearer admission -> handlers -> JDBC -> PostgreSQL ----
 private static String tok(String n){return "MEDICURIA_TRIAGE_TEST_TOKEN_"+n+"_0123456789";}
 private HttpClient client=HttpClient.newHttpClient();private URI base;
 private void start(Map<String,TrustedAccessContext> people)throws Exception{
  Instant now=Instant.now();
  var session=new TrustedSessionAdmission(t->{var a=people.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a.actorId(),a.tenantId(),a.facilityId(),now.minusSeconds(60),now.plusSeconds(900),true,false));},
   id->people.values().stream().filter(a->a.actorId().equals(id.actor())).findFirst().map(a->new TrustedSessionAdmission.Privileges(a.capabilities(),a.permittedPatientIds(),true,true)),"synthetic-issuer","medicuria-tests");
  var bearer=new BearerAdmission(session);
  TriageCommandHttpHandler.ClinicalEvidenceSource ev=(a,p,cap,n)->Optional.of(new TrustedClinicalAccessEvidence(a.tenantId(),a.facilityId(),a.actorId(),p,n.minusSeconds(60),n.plusSeconds(600),true,true,true,true,true,true,true,a.capabilities()));
  var clock=Clock.systemUTC();
  var intake=new TriageIntakeHttpHandler(bearer,ev,coordinator,clock);var cmds=new TriageCommandHttpHandler(bearer,ev,gateway,clock);
  var reads=new TriageReadHttpHandler(bearer,ev,new TriageAuthenticatedReadGateway(port),clock);var lists=new TriageWorklistHttpHandler(bearer,ev,new TriageAuthenticatedReadGateway(port),clock);
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",x->{String p=x.getRequestURI().getRawPath();if(p.endsWith("/intake"))intake.handle(x);else if(p.endsWith("/commands"))cmds.handle(x);else if(p.contains("/views/"))lists.handle(x);else reads.handle(x);});
  server.start();base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 private HttpResponse<String> call(String method,String path,String token,String body,String...headers)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(token!=null)b.header("Authorization","Bearer "+token);
  for(int i=0;i<headers.length;i+=2)b.header(headers[i],headers[i+1]);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private String cmdJson(int rev,String action,String extra){return "{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedRevision\":"+rev+",\"action\":\""+action+"\""+extra+"}";}

 @Test void httpIntakeCommandsWorklistAndHistoryRunAgainstRealPostgresWithNegativeSecurityCases()throws Exception{
  ready();UUID clerk=UUID.randomUUID(),readOnly=UUID.randomUUID(),stranger=UUID.randomUUID(),otherPatientUser=UUID.randomUUID();UUID otherFacility=UUID.randomUUID();
  var people=new HashMap<String,TrustedAccessContext>();
  people.put(tok("CLERK"),who(tenant,facility,clerk,patient,Set.of("triage:intake","triage:queue","triage:read")));
  people.put(tok("READ"),who(tenant,facility,readOnly,patient,Set.of("triage:read")));
  people.put(tok("ELSE"),who(tenant,otherFacility,stranger,patient,CAPS));
  people.put(tok("NOPAT"),who(tenant,facility,otherPatientUser,UUID.randomUUID(),CAPS));
  start(people);UUID id=UUID.randomUUID();String root="/api/v1/triage/patients/"+patient+"/cases/"+id;
  assertEquals(401,call("POST",root+"/intake",null,"{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedRevision\":0}").statusCode());
  assertEquals(404,call("POST",root+"/intake",tok("READ"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedRevision\":0}").statusCode(),"wrong capability");
  assertEquals(404,call("POST",root+"/intake",tok("NOPAT"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedRevision\":0}").statusCode(),"patient not in session scope");
  assertEquals(400,call("POST",root+"/intake",tok("CLERK"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedRevision\":0}","X-Tenant-Id",UUID.randomUUID().toString()).statusCode(),"forged scope header");
  assertEquals(422,call("POST",root+"/intake",tok("CLERK"),"{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedRevision\":0,\"tenantId\":\""+UUID.randomUUID()+"\"}").statusCode(),"forged scope field");
  String intakeBody="{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedRevision\":0}";
  var created=call("POST",root+"/intake",tok("CLERK"),intakeBody);assertEquals(201,created.statusCode(),created.body());
  var replay=call("POST",root+"/intake",tok("CLERK"),intakeBody);assertEquals(200,replay.statusCode());assertTrue(replay.body().contains("\"replay\":true"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",id));
  var enq=cmdJson(1,"QUEUE_ENQUEUE",",\"reference\":\""+station+"\"");
  assertEquals(404,call("POST",root+"/commands",tok("ELSE"),enq).statusCode(),"other facility cannot see the case");
  assertEquals(404,call("POST",root+"/commands",tok("READ"),enq).statusCode(),"read-only role cannot queue");
  assertEquals(404,call("POST","/api/v1/triage/patients/"+UUID.randomUUID()+"/cases/"+id+"/commands",tok("CLERK"),enq).statusCode(),"unpermitted patient");
  var ok=call("POST",root+"/commands",tok("CLERK"),enq);assertEquals(200,ok.statusCode(),ok.body());
  assertEquals(412,call("POST",root+"/commands",tok("CLERK"),cmdJson(1,"QUEUE_CALL","")).statusCode(),"stale revision");
  assertEquals(409,call("POST",root+"/commands",tok("CLERK"),cmdJson(2,"QUEUE_ENQUEUE",",\"reference\":\""+station+"\"")).statusCode(),"illegal transition");
  assertEquals(422,call("POST",root+"/commands",tok("CLERK"),cmdJson(2,"QUEUE_CALL",",\"appointment\":\""+UUID.randomUUID()+"\"")).statusCode());
  var list=call("POST","/api/v1/triage/patients/"+patient+"/views/FACILITY_QUEUE",tok("READ"),"{\"caseIds\":[\""+id+"\"]}");
  assertEquals(200,list.statusCode(),list.body());assertTrue(list.body().contains(id.toString())&&list.body().contains("WAITING"));
  var foreign=call("POST","/api/v1/triage/patients/"+patient+"/views/FACILITY_QUEUE",tok("ELSE"),"{\"caseIds\":[\""+id+"\"]}");assertTrue(foreign.statusCode()==404||foreign.statusCode()==200&&!foreign.body().contains(id.toString()),"other facility never sees the case");
  var hist=call("GET",root+"/history?afterRevision=0",tok("READ"),null);assertEquals(200,hist.statusCode(),hist.body());
  assertEquals(2L,count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",id));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_triage_secure_outbox_quarantine WHERE case_id=?",id));
 }
}
