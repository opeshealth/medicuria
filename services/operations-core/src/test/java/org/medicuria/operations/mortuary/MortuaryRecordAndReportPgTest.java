package org.medicuria.operations.mortuary;

import java.util.UUID;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.junit.jupiter.api.Assertions.*;

/** P17 custody/release record model and the register summary report, PostgreSQL 18.6, restricted runtime role, synthetic data. */
final class MortuaryRecordAndReportPgTest {
 private static void pgOnly(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static String bay(){return "BAY-"+UUID.randomUUID().toString().substring(0,8);}
 private static String code(Runnable r){
  try{r.run();}catch(WorkflowViolation e){return e.getMessage();}
  return "NO_REFUSAL";
 }

 @Test void releaseRecordIsSampleOnlyNeverIssuableAndItsDigestTracksTheStoredRecord(){
  pgOnly();
  var f=new MortuaryTestFlow(ref->PatientIdentityGate.Verdict.VERIFIED);
  var c=f.toStored(UUID.randomUUID(),bay());
  var rec=f.store.releaseRecord(f.who(f.reviewer,"m27:review"),c.caseId());
  assertEquals("P17",rec.printId());
  assertEquals("SAMPLE_ONLY",rec.documentStatus());
  assertEquals("SAMPLE_ONLY",rec.watermark());
  assertFalse(rec.issuable());
  assertEquals("UNVERIFIED",rec.signatureStatus());
  assertTrue(rec.blockers().containsAll(java.util.List.of("TEMPLATE_SAMPLE_ONLY","LEGAL_REVIEW_PENDING","SIGNATURES_UNVERIFIED","RETENTION_POLICY_REQUIRED")));
  assertEquals(2,rec.custody().size(),"intake + store");
  assertEquals(0,rec.approvals().size());
  assertNull(rec.releasedAt());
  var again=f.store.releaseRecord(f.who(f.reviewer,"m27:review"),c.caseId());
  assertEquals(rec.contentSha256(),again.contentSha256(),"digest is deterministic for an unchanged record");
  assertEquals(64,rec.contentSha256().length());

  var released=f.handover(f.authorize(f.review(c)));
  assertEquals("RELEASED",released.state());
  var done=f.store.releaseRecord(f.who(f.reviewer,"m27:review"),c.caseId());
  assertNotEquals(rec.contentSha256(),done.contentSha256(),"digest changes when the record changes");
  assertEquals(3,done.custody().size());
  assertEquals(2,done.approvals().size());
  assertEquals("RELEASED",done.state());
  assertNotNull(done.releasedAt());
  assertFalse(done.issuable(),"a completed release still produces no issuable document");
  // nothing was written by the reads
  assertEquals(f.count("mortuary_audit_events",c.caseId()),f.count("mortuary_outbox",c.caseId()));
 }
 @Test void releaseRecordAndSummaryRequireReviewPermissionAndStayInsideTheCallersFacility(){
  pgOnly();
  var f=new MortuaryTestFlow(ref->PatientIdentityGate.Verdict.VERIFIED);
  var c=f.toStored(UUID.randomUUID(),bay());
  assertThrows(WorkflowViolation.class,()->f.store.releaseRecord(f.who(f.officer,"m27:read"),c.caseId()),"read alone is not enough");
  assertThrows(WorkflowViolation.class,()->f.store.summary(f.who(f.officer,"m27:read")));
  assertThrows(WorkflowViolation.class,()->f.store.releaseRecord(f.who(f.intake,"m27:intake","m27:audit"),c.caseId()));
  UUID otherFacility=UUID.randomUUID();
  assertEquals("not_found",code(()->f.store.releaseRecord(f.whoElse(otherFacility,f.reviewer,"m27:review"),c.caseId())),"another facility cannot see the case");
  var foreign=f.store.summary(f.whoElse(otherFacility,f.reviewer,"m27:review"));
  assertEquals(0L,foreign.totalCases(),"another facility's summary does not count this facility's cases");
  assertEquals(0L,foreign.occupiedBays());
  assertNull(foreign.oldestUnreleasedReceivedAt());
 }
 @Test void summaryCountsStatesBaysAndAwaitingAuthorizationWithoutAnyIdentifiers(){
  pgOnly();
  var f=new MortuaryTestFlow(ref->PatientIdentityGate.Verdict.VERIFIED);
  var empty=f.store.summary(f.who(f.reviewer,"m27:review"));
  assertEquals(0L,empty.totalCases());
  assertEquals(6,empty.byState().size(),"every state is reported, zero when empty");
  f.receive(UUID.randomUUID());                                  // RECEIVED
  f.identify(f.receive(UUID.randomUUID()));                      // IDENTIFIED
  f.toStored(UUID.randomUUID(),bay());                           // STORED
  var reviewed=f.review(f.toStored(UUID.randomUUID(),bay()));    // RELEASE_REVIEWED
  f.handover(f.authorize(f.review(f.toStored(UUID.randomUUID(),bay()))));   // RELEASED
  var s=f.store.summary(f.who(f.reviewer,"m27:review"));
  assertEquals(5L,s.totalCases());
  assertEquals(1L,s.byState().get("RECEIVED"));
  assertEquals(1L,s.byState().get("IDENTIFIED"));
  assertEquals(1L,s.byState().get("STORED"));
  assertEquals(1L,s.byState().get("RELEASE_REVIEWED"));
  assertEquals(1L,s.byState().get("RELEASED"));
  assertEquals(1L,s.awaitingReleaseAuthorization());
  assertEquals(2L,s.occupiedBays(),"STORED and RELEASE_REVIEWED cases hold a bay; the released case freed it");
  assertEquals(0L,s.activeLegalHolds());
  assertNotNull(s.oldestUnreleasedReceivedAt());
  assertEquals("RELEASE_REVIEWED",reviewed.state());
  // an active legal hold (issued by the independent authority, admin connection here) shows up as a count only
  var open=f.toStored(UUID.randomUUID(),bay());
  MortuaryTestFlow.admin().update("INSERT INTO medicuria_operations.mortuary_legal_holds (hold_id,cell_id,facility_id,case_id,authority_ref,reason_code,ordered_by) VALUES(?,?,?,?,?,?,?)",
   UUID.randomUUID(),f.cell,f.fac,open.caseId(),"HOLD-AUTH-338","COURT_REVIEW",f.authority);
  assertEquals(1L,f.store.summary(f.who(f.reviewer,"m27:review")).activeLegalHolds());
 }
}
