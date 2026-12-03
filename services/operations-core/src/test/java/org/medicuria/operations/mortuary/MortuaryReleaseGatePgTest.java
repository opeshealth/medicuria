package org.medicuria.operations.mortuary;

import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.operations.mortuary.MortuaryModels.*;

/** M01 patient-identity gate on release-critical transitions, on PostgreSQL 18.6 as the restricted runtime role. Synthetic identities only. */
final class MortuaryReleaseGatePgTest {
 private static void pgOnly(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private final AtomicReference<PatientIdentityGate.Verdict> verdict=new AtomicReference<>(PatientIdentityGate.Verdict.VERIFIED);
 private final AtomicReference<UUID> asked=new AtomicReference<>();
 private final AtomicInteger calls=new AtomicInteger();
 private MortuaryTestFlow flow(){
  return new MortuaryTestFlow(ref->{calls.incrementAndGet();asked.set(ref);return verdict.get();});
 }
 private static String code(Runnable r){
  try{r.run();}catch(WorkflowViolation e){return e.getMessage();}
  return "NO_REFUSAL";
 }

 @Test void everyNonVerifiedVerdictRefusesReviewWithoutAnyWriteAndRetrySucceedsOnceVerified(){
  pgOnly();
  var f=flow();var c=f.toStored(UUID.randomUUID(),"BAY-"+UUID.randomUUID().toString().substring(0,8));
  f.reviewEvidence(c);
  long audits=f.count("mortuary_audit_events",c.caseId()),reviews=f.count("mortuary_release_reviews",c.caseId());
  var change=f.cmd("REVIEW_RELEASE",c.version(),null,null,null,MortuaryTestFlow.RECIPIENT,MortuaryTestFlow.LEGAL);
  var expected=java.util.Map.of(PatientIdentityGate.Verdict.PROVISIONAL,"patient_identity_not_verified",
   PatientIdentityGate.Verdict.MERGED,"patient_identity_merged",PatientIdentityGate.Verdict.ABSENT,"patient_identity_absent",
   PatientIdentityGate.Verdict.UNAVAILABLE,"patient_identity_unavailable",PatientIdentityGate.Verdict.NOT_CONFIGURED,"patient_identity_gate_not_configured");
  for(var e:expected.entrySet()){
   verdict.set(e.getKey());
   assertEquals(e.getValue(),code(()->f.store.change(f.who(f.reviewer,"m27:review"),c.caseId(),change)),e.getKey().name());
   assertEquals(audits,f.count("mortuary_audit_events",c.caseId()),"refusal wrote no audit");
   assertEquals(reviews,f.count("mortuary_release_reviews",c.caseId()),"refusal wrote no review");
   assertEquals(0L,MortuaryTestFlow.admin().queryForObject("SELECT count(*) FROM medicuria_operations.mortuary_commands WHERE command_id=?",Long.class,change.commandId()),"command id not consumed by a refusal");
  }
  assertEquals(c.caseId().toString(),f.store.one(f.who(f.officer,"m27:read"),c.caseId()).caseId().toString());
  assertEquals("STORED",f.store.one(f.who(f.officer,"m27:read"),c.caseId()).state());
  assertEquals(c.decedentRef(),asked.get(),"the gate is asked about the stored decedent reference, never a request field");
  verdict.set(PatientIdentityGate.Verdict.VERIFIED);
  // the refused attempts left the command id unconsumed: the very same command now succeeds
  assertEquals("RELEASE_REVIEWED",f.store.change(f.who(f.reviewer,"m27:review"),c.caseId(),change).state());
 }
 @Test void aGateRuntimeFailureOrNullAnswerIsUnavailableNeverAPass(){
  pgOnly();
  var boom=new MortuaryTestFlow(ref->{throw new IllegalStateException("m01 down");});
  var c=boom.toStored(UUID.randomUUID(),"BAY-"+UUID.randomUUID().toString().substring(0,8));
  boom.reviewEvidence(c);
  var change=boom.cmd("REVIEW_RELEASE",c.version(),null,null,null,MortuaryTestFlow.RECIPIENT,MortuaryTestFlow.LEGAL);
  assertEquals("patient_identity_unavailable",code(()->boom.store.change(boom.who(boom.reviewer,"m27:review"),c.caseId(),change)));
  var nul=new MortuaryTestFlow(ref->null);
  var c2=nul.toStored(UUID.randomUUID(),"BAY-"+UUID.randomUUID().toString().substring(0,8));
  nul.reviewEvidence(c2);
  var change2=nul.cmd("REVIEW_RELEASE",c2.version(),null,null,null,MortuaryTestFlow.RECIPIENT,MortuaryTestFlow.LEGAL);
  assertEquals("patient_identity_unavailable",code(()->nul.store.change(nul.who(nul.reviewer,"m27:review"),c2.caseId(),change2)));
 }
 @Test void defaultStoreWithNoGateAllowsIntakeIdentifyStoreButRefusesEveryReleaseStep(){
  pgOnly();
  var f=new MortuaryTestFlow(null);
  var c=f.toStored(UUID.randomUUID(),"BAY-"+UUID.randomUUID().toString().substring(0,8));
  assertEquals("STORED",c.state(),"non-release steps never consult the gate");
  f.reviewEvidence(c);
  assertEquals("patient_identity_gate_not_configured",code(()->f.store.change(f.who(f.reviewer,"m27:review"),c.caseId(),
   f.cmd("REVIEW_RELEASE",c.version(),null,null,null,MortuaryTestFlow.RECIPIENT,MortuaryTestFlow.LEGAL))));
 }
 @Test void gateIsNotConsultedForNonReleaseStepsAndNotOnIdempotentReplay(){
  pgOnly();
  var f=flow();
  var c=f.toStored(UUID.randomUUID(),"BAY-"+UUID.randomUUID().toString().substring(0,8));
  assertEquals(0,calls.get(),"intake, identify and store do not call M01");
  f.reviewEvidence(c);
  var change=f.cmd("REVIEW_RELEASE",c.version(),null,null,null,MortuaryTestFlow.RECIPIENT,MortuaryTestFlow.LEGAL);
  var first=f.store.change(f.who(f.reviewer,"m27:review"),c.caseId(),change);
  assertEquals(1,calls.get());
  verdict.set(PatientIdentityGate.Verdict.MERGED);   // M01 state changes later; a replay of the SAME command must not re-ask or re-decide
  var replay=f.store.change(f.who(f.reviewer,"m27:review"),c.caseId(),change);
  assertEquals(first.version(),replay.version());
  assertEquals(1,calls.get(),"replay is answered from the idempotency record");
 }
 @Test void identityMergedOrRemovedAfterReviewBlocksAuthorizeAndHandoverAndLeavesCaseUntouched(){
  pgOnly();
  var f=flow();
  var c=f.review(f.toStored(UUID.randomUUID(),"BAY-"+UUID.randomUUID().toString().substring(0,8)));
  assertEquals("RELEASE_REVIEWED",c.state());
  f.authorizeEvidence(c);
  verdict.set(PatientIdentityGate.Verdict.MERGED);
  var auth=f.cmd("AUTHORIZE_RELEASE",c.version(),null,null,null,MortuaryTestFlow.RECIPIENT,MortuaryTestFlow.LEGAL);
  assertEquals("patient_identity_merged",code(()->f.store.change(f.who(f.approver,"m27:authorize"),c.caseId(),auth)));
  assertEquals(1,f.count("mortuary_release_reviews",c.caseId()));
  verdict.set(PatientIdentityGate.Verdict.VERIFIED);
  var authorized=f.store.change(f.who(f.approver,"m27:authorize"),c.caseId(),auth);
  assertEquals("RELEASE_AUTHORIZED",authorized.state());
  f.handoverEvidence(authorized);
  verdict.set(PatientIdentityGate.Verdict.ABSENT);
  var hand=f.cmd("HANDOVER",authorized.version(),"HANDOVER-338",null,null,MortuaryTestFlow.RECIPIENT,MortuaryTestFlow.LEGAL);
  assertEquals("patient_identity_absent",code(()->f.store.change(f.who(f.handover,"m27:handover"),c.caseId(),hand)));
  assertEquals("RELEASE_AUTHORIZED",f.store.one(f.who(f.officer,"m27:read"),c.caseId()).state());
  assertNull(f.store.one(f.who(f.officer,"m27:read"),c.caseId()).releasedAt());
  verdict.set(PatientIdentityGate.Verdict.VERIFIED);
  assertEquals("RELEASED",f.store.change(f.who(f.handover,"m27:handover"),c.caseId(),hand).state());
 }
 /** Clock that moves forward by a fixed step every time it is read, so the gap between the M01 read and the case transaction is deterministic. */
 private static final class StepClock extends java.time.Clock {
  private final java.util.concurrent.atomic.AtomicLong ms=new java.util.concurrent.atomic.AtomicLong(1_800_000_000_000L);private final long step;
  StepClock(long stepMs){step=stepMs;}
  @Override public java.time.ZoneId getZone(){return java.time.ZoneOffset.UTC;}
  @Override public java.time.Clock withZone(java.time.ZoneId z){return this;}
  @Override public java.time.Instant instant(){return java.time.Instant.ofEpochMilli(ms.getAndAdd(step));}
 }
 @Test void aStaleM01AnswerIsRefusedAndAFreshOneAccepted(){
  pgOnly();
  var slow=new MortuaryTestFlow(ref->PatientIdentityGate.Verdict.VERIFIED,java.time.Duration.ofSeconds(15),new StepClock(20_000));   // 20 s between fetch and use
  var c=slow.toStored(UUID.randomUUID(),"BAY-"+UUID.randomUUID().toString().substring(0,8));
  slow.reviewEvidence(c);
  var change=slow.cmd("REVIEW_RELEASE",c.version(),null,null,null,MortuaryTestFlow.RECIPIENT,MortuaryTestFlow.LEGAL);
  assertEquals("patient_identity_stale",code(()->slow.store.change(slow.who(slow.reviewer,"m27:review"),c.caseId(),change)));
  assertEquals("STORED",slow.store.one(slow.who(slow.officer,"m27:read"),c.caseId()).state());
  // the facility setting (V200) replaces the deployment default for this hospital only, for the next step
  MortuaryTestFlow.admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M27','identity_max_age_seconds','60',?)",slow.cell,slow.fac,slow.reviewer);
  assertEquals("RELEASE_REVIEWED",slow.store.change(slow.who(slow.reviewer,"m27:review"),c.caseId(),change).state());
  var ok=new MortuaryTestFlow(ref->PatientIdentityGate.Verdict.VERIFIED,java.time.Duration.ofSeconds(15),new StepClock(1_000));
  var c2=ok.toStored(UUID.randomUUID(),"BAY-"+UUID.randomUUID().toString().substring(0,8));
  assertEquals("RELEASE_REVIEWED",ok.review(c2).state());
  assertThrows(IllegalStateException.class,()->new MortuaryTestFlow(ref->PatientIdentityGate.Verdict.VERIFIED,java.time.Duration.ZERO,java.time.Clock.systemUTC()));
  assertThrows(IllegalStateException.class,()->new MortuaryTestFlow(ref->PatientIdentityGate.Verdict.VERIFIED,java.time.Duration.ofMinutes(10),java.time.Clock.systemUTC()));
 }
 @Test void m01IsAskedWithNoRowLockAndNeverForRequestsThatCannotSucceed(){
  pgOnly();
  var lockFree=new java.util.concurrent.atomic.AtomicReference<Boolean>();
  var holder=new java.util.concurrent.atomic.AtomicReference<MortuaryTestFlow>();
  var seenCase=new java.util.concurrent.atomic.AtomicReference<UUID>();
  var f=new MortuaryTestFlow(ref->{
   calls.incrementAndGet();
   try{ // would throw immediately if the case row were locked by the store (NOWAIT)
    MortuaryTestFlow.admin().queryForObject("SELECT case_id FROM medicuria_operations.mortuary_cases WHERE case_id=? FOR UPDATE NOWAIT",UUID.class,seenCase.get());
    lockFree.set(true);
   }catch(RuntimeException e){lockFree.set(false);}
   return PatientIdentityGate.Verdict.VERIFIED;});
  holder.set(f);
  var c=f.toStored(UUID.randomUUID(),"BAY-"+UUID.randomUUID().toString().substring(0,8));
  seenCase.set(c.caseId());
  f.reviewEvidence(c);
  // wrong permission, stale version and wrong state never reach M01
  assertThrows(WorkflowViolation.class,()->f.store.change(f.who(f.officer,"m27:read"),c.caseId(),f.cmd("REVIEW_RELEASE",c.version(),null,null,null,MortuaryTestFlow.RECIPIENT,MortuaryTestFlow.LEGAL)));
  assertThrows(WorkflowViolation.class,()->f.store.change(f.who(f.reviewer,"m27:review"),c.caseId(),f.cmd("REVIEW_RELEASE",c.version()+5,null,null,null,MortuaryTestFlow.RECIPIENT,MortuaryTestFlow.LEGAL)));
  assertThrows(WorkflowViolation.class,()->f.store.change(f.who(f.approver,"m27:authorize"),c.caseId(),f.cmd("AUTHORIZE_RELEASE",c.version(),null,null,null,MortuaryTestFlow.RECIPIENT,MortuaryTestFlow.LEGAL)));
  assertEquals(0,calls.get());
  assertEquals("RELEASE_REVIEWED",f.store.change(f.who(f.reviewer,"m27:review"),c.caseId(),f.cmd("REVIEW_RELEASE",c.version(),null,null,null,MortuaryTestFlow.RECIPIENT,MortuaryTestFlow.LEGAL)).state());
  assertEquals(1,calls.get());
  assertEquals(Boolean.TRUE,lockFree.get(),"the case row is not locked while M01 is being asked");
 }
}
