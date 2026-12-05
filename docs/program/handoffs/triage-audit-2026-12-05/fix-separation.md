# Triage fix: separation of duties (HIGH-1) and legacy gateway constructors (LOW-9)

Date: 2026-12-05. Scope: services/clinical-core, package `org.medicuria.triage`. Nothing is committed or pushed. No migration.

## HIGH-1: whoever signs the assessment cannot set its priority

`TriagePriorityService.setClinicianPriority` now calls `requireSeparateSigner`. It compares the caller with the `attestedBy`
value that `TriageAssessmentService.attestAssessment` already stores in the case metadata. It uses only data that is already stored.

- Same person as the signer: refused with `TriageRoutineCallRefused("maker_checker_required")`. `TriageCommandHttpHandler` already
  turns that exception into **409** with the code in the body. Nothing is written: no revision, audit or outbox entry.
- A signed case with no `attestedBy` (old or damaged data): refused the same way (fails closed).
- Different person: allowed, same as before.
- Emergency case (`intakeKind=EMERGENCY_PROVISIONAL`, `firstLook=EMERGENCY`, or an open manual escalation; this reuses
  `TriageQueueService.emergency`): the signer may set the priority, so care is never held. The case then records
  `prioritySignerOverride=EMERGENCY`, so the self-approval shows in the audit trail.
- Not changed: `CLINICIAN_PRIORITY_REVISED`, reassessment and escalation. These still only need `triage:prioritize`.
  Decide whether a revision also needs a second person.
- The refusal code reuses the `TriageRoutineCallRefused` type, because that is the 409-with-code exception the HTTP handler
  already maps. A dedicated exception type would need a handler change, which is outside this agent's files.
- **Deployment consequence:** a single-nurse demo flow (one person assesses, signs and prioritizes a routine case) now gets a 409
  at the priority step. A second clinician who holds `triage:prioritize` must set it. The web UI should show `maker_checker_required`
  as a readable message. That UI change was not done here.

## LOW-9: legacy gateway constructors

`TriageAuthenticatedCommandGateway`:
- The 1-arg constructor (no acuity policy, no payment clearance) and the 2-arg constructor (no payment clearance) are now
  **package-private** and marked test-only. Both composition roots (`production`, `testdeployment`) are in other packages,
  so they cannot reach these constructors.
- The public 3-arg constructor now rejects a `null` acuity source or a `null` payment clearance with a NullPointerException
  (fails closed). Before this change, `null` made it fall back silently to unchecked priority and to a call with no payment check.
- Both composition roots already pass non-null values, so their behaviour does not change.

## Tests

- New: `src/test/java/org/medicuria/triage/TriageSeparationOfDutiesTest.java` (main-driven, like the other triage tests; 15 checks).
  It covers:
  - the signer setting the priority is refused;
  - an unknown signer is refused;
  - a different user is allowed;
  - all three emergency kinds are allowed and the override is recorded;
  - the gateway refuses with the right code and writes nothing;
  - the public constructor refuses null arguments.
- Fixtures updated so the signer and the prioritizer differ:
  - `TriageWorkflowBatchesTest` P06-B0124
  - `TriageAuthenticatedFeatureBatchesTest` P06-B0198
  - `TriageV56CommandHttpBatchesTest` P06-B0332
- Integration tests updated (src/it, need PostgreSQL, **not run**):
  - `TriagePgIntegrationTest`: a second actor sets the priority; acuity source is `Optional.empty()` instead of `null`.
  - `TriageAcuityPolicyPgIntegrationTest`: a second clinician sets the priority.
  - `registration/TriageEvidenceGatePgIntegrationTest`: uses the public 3-arg constructor with a stub policy and `UNCONFIGURED` clearance.
  - `TriageSyntheticFlowPgIntegrationTest` is unchanged. It is an emergency intake, so the same nurse is still allowed (this is the emergency path).

## How it was verified

- No JDK 25 is installed, and Maven's test directory is `src/it` (Docker/PostgreSQL), so `mvn` was not used.
- I compiled the triage sources with JDK 21 from a temporary copy. In that copy, the Java 25 call `BodyHandlers.limiting(...)`,
  which is in unrelated files, was replaced so the code would compile. The repository files were not changed.
- Results:
  - TriageSeparationOfDutiesTest PASS (15)
  - TriageWorkflowBatchesTest 60/60
  - TriageAuditContinuityTest, TriageReadHttpIntegrationTest, TriageV56WorklistHttpTest PASS
  - TriageAuthenticatedFeatureBatchesTest B0169–B0217 all PASS
  - TriageV56CommandHttpBatchesTest B0303–B0351 all PASS
  - TriageHttpBoundaryBatchesTest 38/38
  - TriagePaymentPolicyTest PASS
- Still needed: a run under Java 25 (`tools/check_m03_triage_java25.sh`) and the PostgreSQL integration tests.
