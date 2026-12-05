# M03-S01 triage queue fixes (2026-12-05)

Files changed: `apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx`, new `apps/web/app/workforce/clinical/triage-queue.module.css`, one new test in `tests/m03_connected_screens_web.test.mjs`. No BFF, server, payload or rule change. Not built, not run in a browser, not committed.

## Done
- Loads on open; refreshes every 30 s while the tab is visible and online; "Refresh now" button. Data is cleared when the tab is hidden (privacy behaviour kept) and reloaded when visible.
- "Updated <time>" in the hospital format (`showTime`). Stale warning if the last refresh failed or is older than 90 s; offline warning from `online`/`offline` events. A failed background refresh keeps the last list on screen with the stale warning; 401/403/404 clears it.
- Server order kept: the client arrival sort and stage filter are gone.
- Revision column removed; revision is still sent as `expectedRevision`. A 412 reply refreshes the list and says the case changed.
- Columns: patient (queue position + identity badge), arrival, first look, payment readiness (routine only; emergency says no payment check), acuity, wait, reassessment due (time + overdue), stage, station, assigned (yes/no). Unset acuity reads "Not yet assessed" / "Pas encore évalué"; a failed annotation read reads "Unavailable" (not "unassessed").
- No UUID is displayed. Stations show as "Unnamed station N"; assignee shows only Assigned / Not assigned.
- Filters (client-side, order kept): station, urgency (governed policy labels from annotations), first look, reassessment (due/overdue/not due), ready/held.
- Safety hold is a text banner on the row/card (role=note), plus paused and manual-escalation flags as text.
- Action gating: queue actions (payment check, add to queue, call) show because the queue read itself requires `triage:queue`. First look and Start assessment need `triage:assess`; the shell exposes no capability flags to the client, so one read of the existing case route `/api/clinical/triage/{patient}/{case}` (BFF requires `triage:assess`) decides. Unknown = hidden. Call and Start are hidden on held/paused rows (server still decides).
- One navy primary per row (the next step for the stage); others use `actions.module.css` `secondary`. 44px buttons, 48px on phones.
- Phone (<768px): card list instead of the table.
- Focus moves to the result/error message after every command. EN/FR for all new text. Link to M03-S04 (Reassess) added beside Emergency intake.

## Gaps (need other owners)
1. **Name / MRN / ticket**: the queue and `/api/clinical/patient-lookup` return only `identityStatus`. No demographic read is wired for triage; position + identity badge is shown instead. Needs a reviewed BFF projection (legal name / MRN) under `patient:view`.
2. **Destination**: not returned by the facility queue or annotations; column not shown. Needs the handover destination in the queue projection.
3. **Station names**: stations are opaque UUIDs with no registry/list endpoint. The enqueue picker lists stations already present in the queue; for a new station a validated "Other station identifier (from the hospital station list)" field remains. Needs a station registry read.
4. **Clinician worklist / arrivals-since views** were removed from the S01 UI (they required typed UUIDs/timestamps). Station queue is covered by the station filter. A clinician picker needs a staff-display read (see rbac.md MEDIUM-4).
5. **Capabilities**: no per-capability flag reaches the client; the case-read probe is a stand-in. A shell-exposed grant list would be cleaner.
6. Patient left / no response actions: no server command on S01; not added.

## Tests
- `node --test tests/m03_connected_screens_web.test.mjs`: 9 pass, 0 fail (includes the new S01 test).
- `tests/canonical_261_route_registry.test.mjs`: pass.
- `tests/ops_lang_parity.test.mjs`: 1 fail, "Missing emergency intake text for firstLook" in `EmergencyIntakeWorkbench.tsx` (another worker's in-progress file, not this change). The queue link it checks is unchanged.
- `tests/m03_emergency_intake_web.test.mjs`: 1 fail on `aria-describedby="ei-blocked"` in EmergencyIntakeWorkbench (not this change).
- Not run: type check and `m03_emergency_arrival_recovery.browser.mjs`. `typescript`/webpack are not installed in this worktree.
