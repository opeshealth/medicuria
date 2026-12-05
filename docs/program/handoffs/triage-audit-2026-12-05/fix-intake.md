# M03-S02 Emergency intake fix (2026-12-05)

Not built, not committed, not deployed. No server rules changed.

## Changed files
- `apps/web/components/triage/EmergencyIntakeWorkbench.tsx` (rewritten view; submit/idempotent-retry logic unchanged)
- `apps/web/components/triage/EmergencyIntakeWorkbench.module.css` (new; replaces borrowed referrals CSS)
- `tests/m03_emergency_intake_web.test.mjs` (last test updated for the new screen)

## What changed
- Removed "Not clinically certified; synthetic engineering evidence only" (EN/FR) and the "encounter command service is not integrated yet" wording.
- Removed the disabled "Immediate disposition" select and disabled "Open emergency encounter" button. No route exists for either (EmergencyIntakeService says the M04 encounter has no production wiring).
- Bedside layout: arrival mode and birth information as 48px tap targets (radio buttons), 48px inputs, one navy primary "Register emergency arrival" / "Enregistrer l'arrivée en urgence", other actions use `actions.module.css` secondaries. Phone layout below 700px stacks everything full width.
- Result panel: "Arrival registered" with a "Provisional identity" badge, provisional patient ID and triage case ID with Copy buttons, a primary link "Start triage assessment" (M03-S03), a link to the triage queue and "Register a different patient". Focus moves to the result on success and to the message on error.
- Idempotent retry kept as before (same body and command id resent; CSRF rotation forces reconciliation).
- EN/FR strings checked by `ops_lang_parity` (firstLook, retry, next, reconcile, e503) were kept word for word so the reviewed translation register still matches.

## Refusal codes
The BFF already answers consistently: `safeFetch` maps an upstream 403 or 404 to 404 and the admission check returns 404 for a missing capability. The browser never sees the backend's 403 `permission_denied`. The remaining BFF 403s are origin and CSRF refusals, which are the same as other clinical BFF routes and do not reveal anything. The backend handler (EmergencyIntakeHttpHandler.java:58,78) still returns 403; changing it is a server change and was not made. No BFF change was needed.

## Backend gaps (not invented in the UI)
1. **Presenting concern**: not accepted by EmergencyIntakeHttpHandler (field allowlist) and the BFF refuses it. Needs a backend field plus a governed concern list.
2. **Ambulance arrival mode**: `TriageIntakeService.ARRIVAL_CHANNELS` is WALK_IN, APPOINTMENT, REFERRAL, TRANSFER only. The UI shows those four (Walk-in, Referral, Transfer, Appointment).
3. **Open emergency encounter / immediate disposition**: no M04 encounter command route. Controls removed until one exists.
4. **M03-S03 cannot be prefilled**: the assessment screen takes patient and case IDs only by typing, so the result gives Copy buttons and an instruction. A follow-up in ClinicalReadWorkspace/TriageCommandPanel (not owned here) could read the IDs from the link.

## Tests
- `node --test tests/m03_emergency_intake_web.test.mjs tests/ops_lang_parity.test.mjs`: 17 pass, 0 fail.
- `tsc --noEmit`: no errors in these files.
- Not run: `tests/m03_emergency_arrival_recovery.browser.mjs` (needs a browser). Its selectors (`#ei-name`, submit button, role=status texts, retry and "Register a different patient" button names) were kept.
