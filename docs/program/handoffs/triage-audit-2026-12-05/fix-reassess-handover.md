# Fix: M03-S04 Reassessment and M03-S05 Queue assignment and handover (2026-12-05)

Not built, not deployed, not committed. Typecheck could not run (the local environment is missing the `react-dom` type definitions). Clinical review is still required.

## Files changed
- `apps/web/app/workforce/clinical/TriageReassessmentReview.tsx`
- `apps/web/components/triage/TriageCommandPanel.tsx`
- `apps/web/app/workforce/clinical/triage-review.module.css` (new)
- `tests/m03_reassess_handover_web.test.mjs` (new)

No request payload, BFF allowlist or server rule was changed.

## What changed
- **"Locked" contradiction removed on S04.** The locked box and the "capture unavailable" subtitle are gone. The screen is now titled "Triage reassessment" and tells the user to record the reassessment in the panel below. The facility UUID is no longer shown. Operation names show as EN/FR words (`triageWord`). The digest is shortened to 12 characters, with the full value in the tooltip. Times are in hospital time. Focus moves to the status line once the timeline loads.
- **Actions follow state and role.**
  - The panel reads the existing history endpoint (`GET /api/clinical/triage/{p}/{c}/history`) to find where the case is in reassessment (none, requested, started) and in handover (requested, accepted, acknowledged, finalized).
  - Each step only appears when the stage and that progress allow it. The stage rules mirror `TriagePriorityService` and `TriageHandoverService`.
  - No client endpoint exposes session capabilities. So when the server refuses an action with 403/404, that capability group (prioritize, handover or receive) is hidden for the rest of the session and a "your role cannot perform these steps" note is shown.
  - If the history read fails, the screen says progress is unknown and falls back to stage-only gating. The server still rechecks every step.
- **S04 comparison.**
  - A table shows priority, stage, reassessment due and overdue.
  - After a reassessment or priority revision, it shows Before (a snapshot taken before the command) next to Now. Changed values are marked.
  - The last signed assessment time and the last completed reassessment time come from the timeline.
  - A due/overdue pill shows the time in hospital time. Overdue uses the server flag, or the due time being in the past.
- **S05 stepper.** Request → Accept → Acknowledge → Finalize appears as an ordered list. Each step shows when it happened in hospital time, and the current step is marked with `aria-current="step"`. A requested but unaccepted handover gets a highlighted alert. Steps are grouped as Request, Receiving clinician and Complete.
- **Layout and accessibility.**
  - Each group has one navy primary button; other buttons use the outlined `secondary` style.
  - Buttons are 48px high.
  - On phones the stepper is a single column, buttons are full width, and the comparison table becomes labelled rows.
  - After every command, focus moves to the status region.
  - Stage names have EN/FR labels.

## Follow-up: Decline handover and Patient not present
The coordinator added `HANDOVER_REJECT` and `QUEUE_PATIENT_UNAVAILABLE` to the BFF allowlist (both require a rationale). The panel now offers both on M03-S05, sending the same command body shape as `REASSESSMENT_REQUESTED`.
- **Decline handover / Refuser la transmission:** in the Receiving clinician group, secondary style. It needs a reason and shows only when the case is ASSIGNED and a handover was requested but not yet accepted.
- **Patient not present / Patient absent:** shown for a CALLED case, secondary style. It needs a reason. The server returns the case to WAITING, paused, with the reason recorded.
- A role refusal hides the group, using the receive or queue capability.
- The earlier "not available yet" note is removed. Items 1 and 2 below are now resolved.

**Open test failure (outside my files):** `tests/m03_connected_screens_web.test.mjs`, test "every command action mirrors the Java capability map…". Its line 32 forbids any `QUEUE_*` action other than ENQUEUE or CALL in the allowlist, so the new `QUEUE_PATIENT_UNAVAILABLE` entry fails it. The capability check in the same test passes. The owner of that test needs to add `PATIENT_UNAVAILABLE` to the exception list in that regex.

## Backend and API gaps (not fixed; outside the files I own)
1. **Patient left / no response.** The backend has no LEFT, NO_RESPONSE or withdraw triage command. `QUEUE_PATIENT_UNAVAILABLE` (`triage:queue`) exists, but the BFF does not allow it on M03-S05. The screen shows a note that this is not available yet.
2. **Decline handover.** `HANDOVER_REJECT` exists in the backend (`triage:receive`, requires a rationale), but it is missing from the BFF allowlist in `apps/web/lib/triage-connected.mjs`. No button was added. Adding it to the allowlist for M03-S05 would let the panel offer "Decline" with a reason. The spec requires this ("rejection returns responsibility").
3. **Who did each step.** The history and annotation reads return no actor or assignee. The stepper shows "Staff member", plus a short ref (`ref xxxxxxxx`) only for the receiver entered in this session. A server field for the actor and assignee refs is needed to show who did each step reliably.
4. **Receiving clinician is still a raw UUID text box.** A named selector needs a staff-picker API.
5. **Capabilities are not exposed to the browser.** Actions are hidden only after the server refuses them. A session capability read would let the screen hide them up front.
6. The timeline progress assumes the history `operation` values are the command action names (for example `HANDOVER_ACCEPT`). This matches the regex the screen validates, but it has not been confirmed against live data.

## Tests
`node --test tests/m03_reassess_handover_web.test.mjs tests/m03_connected_screens_web.test.mjs tests/r05_triage_officer_patterns.test.mjs tests/canonical_261_route_registry.test.mjs`: all pass. These are source-level tests only. No browser run was done.
