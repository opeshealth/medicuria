# Fix: triage payment policy and nurse board note (hardcoded-content items 4, 5; board note)

Date: 2026-12-05. Not committed. No docker, no images.

## What changed

1. `services/clinical-core/src/main/java/org/medicuria/triage/TriagePaymentClearance.java`
   - The hardcoded cleared set (PAID, INSURED, CREDIT, EXEMPT, NOT_REQUIRED) is gone. Which M19 states clear a routine call is now the facility setting `MEDICURIA_M03_PAYMENT_CLEARED_STATES` (comma-separated M19 states). It is read from the service environment, the same way the M19 connection itself (`MEDICURIA_M03_CLEARANCE_*`) is already read. No table or migration was added.
   - Code keeps only the M19 state vocabulary, so an unknown state from M19 or in the setting is refused.
   - A routine call is cleared only when M19 says cleared AND the facility setting lists the state. If either says no, the call stays refused and the state is recorded for audit.
   - Fail closed: no M19 setting gives UNAVAILABLE, as before. If M19 is set but the policy is absent, blank, empty or holds an unknown state, the answer is the new `POLICY_NOT_CONFIGURED`, and M19 is not asked.
2. `TriageQueueService.java`: a routine call with `POLICY_NOT_CONFIGURED` is refused with the code `payment_policy_not_configured`. The emergency bypass comes before any payment check and does not change, so emergencies are never delayed.
3. `apps/web/lib/dashboards/nurse.mjs`: the board is not linked to names, acuity, isolation or fall-risk. The board note (EN and FR) no longer says "not connected yet". It now says what the board shows, that those details are on the patient record, and that staff must check two identifiers. The key name `boardNotConnected` stays so `NurseDashboard.tsx` needs no change. `nurse.d.mts` did not need a change.

## Tests

- New: `services/clinical-core/src/test/java/org/medicuria/triage/TriagePaymentPolicyTest.java` (21 assertions). It covers parsing the policy, refusing when the policy is missing or holds an unknown state, M19 and the policy having to agree, the refusal codes, and the emergency bypass when no policy is set.
- Updated: `src/it/.../TriagePgIntegrationTest.java#theM19AnswerIsReadStrictly` now passes a policy explicitly. A contradictory M19 answer (PARTIAL with cleared=true) is now "not cleared" instead of UNAVAILABLE. Both outcomes refuse the routine call.
- Run: this machine has only JDK 21 and the module targets Java 25. I compiled all main and test sources in a scratch copy, swapping out only the Java 25 `BodyHandlers.limiting` calls, and ran `TriagePaymentPolicyTest` (PASS 21), `TriageWorkflowBatchesTest` (60 batches) and `TriageAuditContinuityTest` (45). Maven and the PG integration tests were not run because they need JDK 25 and docker.
- `tests/nurse_dashboard.test.mjs`: I added a test that the note has no "not connected / yet / pas encore" wording. The file does not run in this worktree because apps/web has no `node_modules` (react is missing), and that failure was already there before this change. I checked the assertion on its own with node: ok.

## Follow-ups (not owned here)

- The web refusal lists in `TriageQueueWorkspace.tsx:21-24,67` and `lib/triage-connected.mjs:35` do not know `payment_policy_not_configured` yet, so they show the generic failure. Add EN/FR text, for example: "The hospital has not set its payment policy. Emergency patients can still be called."
- `tools/check_m03_triage_java25.sh` should also run `TriagePaymentPolicyTest`.
- Production environments (`deploy/production/CLINICAL_OPTIONAL_CONNECTIONS.md`) must document `MEDICURIA_M03_PAYMENT_CLEARED_STATES`.
- The ideal is to move the setting into the admin panel's M29 facility settings store instead of the environment. That needs a shared-file lease.

## What the hospital admin must configure before go-live

1. **Billing link (M19):** enable M19 at the site and set the `MEDICURIA_M03_CLEARANCE_*` connection (HTTPS base, service identity holding only `m19:clearance_read`). Without it, every routine call is refused as `payment_clearance_unavailable`.
2. **Payment policy:** set `MEDICURIA_M03_PAYMENT_CLEARED_STATES` to the states that finance and management approve, for example `PAID,INSURED,EXEMPT,NOT_REQUIRED`. Decide explicitly on CREDIT and PARTIAL. Without it, routine calls are refused as `payment_policy_not_configured`. Emergencies are always called.
3. **Acuity policy:** the clinical lead approves the triage acuity policy, and two different approvers activate it. Until then the priority path stays gated.
