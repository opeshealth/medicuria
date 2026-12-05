# R05 Triage station home (fix, 2026-12-05)

Gap fixed: spec-gaps.md section 1, "Home Triage station". Before this change the triage nurse (demo role `triage-nurse`, home area M03) got the doctor dashboard. That dashboard calls the lab, beds, imaging and notes endpoints, and those calls returned 403/404.

## What was built
- `apps/web/lib/dashboards/triage.mjs` and `.d.mts` hold the pure rules: reads, parsing, phases, the exceptions strip, stage counts, quick actions, refresh and stale bookkeeping, and EN/FR text.
- `apps/web/components/dashboards/triage/TriageDashboard.tsx` and `triage.module.css` hold the page. Its tokens and patterns are copied from the nurse home.
- `apps/web/components/app-shell/ModuleHome.tsx`: area M03 now takes the triage home. The check runs before the nurse, doctor and office checks. `RoleDashboard.tsx` is unchanged, because the generic cards are already off when a role home exists.
- `tests/triage_dashboard.test.mjs` holds 10 tests.

## Page order (spec R05)
1. Context header, with the time of the last successful update ("Updated hh:mm" in the hospital time format).
2. Offline warning and stale warning. The stale warning shows after 2 missed refreshes.
3. Exceptions strip: emergency patients waiting, reassessments due, safety holds, handovers not accepted.
4. Quick actions: Emergency intake M03-S02 (navy primary), Start assessment M03-S01, Reassess M03-S04.
5. Worklist (8/12): the facility queue in the order the server sends it.
6. Side panels (4/12): counts by stage, due reassessment, unaccepted handovers, service readiness.

## Data
- Data comes only from `GET /api/clinical/triage/facility-queue` with these views: FACILITY_QUEUE, PENDING_REASSESSMENTS, SAFETY_HOLDS, PENDING_HANDOVERS. No new endpoint was added, and no other module's endpoint is called.
- "Emergency waiting" means the server's `emergency` flag is set and the stage is ARRIVED or WAITING.
- "Reassessment" means the patient is in the server's PENDING_REASSESSMENTS view. Overdue timing is not computed here, because that would be an invented rule.
- Gating: a read and the quick actions follow `state.statuses.M03`, the same rule the nurse home uses (quick actions need "available"). A read that is refused is left out, and failed reads stay visible with their state. A count appears only after a successful read; otherwise the page shows loading, denied, login, off or unavailable.
- Refresh runs every 30 s while the page is visible, again when the page becomes visible, and again when the device comes back online. A failed refresh keeps the last good rows and marks them stale after 2 misses.

## Known gaps (not fixed here)
- **Patient identity:** the queue read has no name, ticket or provisional ID. Rows are labelled by their place in the server queue ("No. 3"), plus arrival time and wait, with a note to confirm two identifiers on the case. No UUID or UUID fragment is shown. A ticket or name field on the queue (backend, owned elsewhere) is needed to meet the spec column "Ticket/name/MRN or provisional ID".
- **Columns not available:** governed acuity (the annotations POST read was not used), destination and filters are not shown. The full queue screen M03-S01 remains the place for those.
- **Row links:** links open M03-S01, not the specific case, because that screen has no case deep link.
- **Capability gating:** gating uses module status, not individual capabilities such as `triage:queue` or `triage:handover`. Those capabilities are not exposed to the browser.

## Verification
- `node --test tests/triage_dashboard.test.mjs`: 9 tests pass, and 1 is skipped. The skipped test is the server render (no UUIDs, section order, EN/FR, no quick actions without M03). It skips because `react` and `lucide-react` are not installed in this worktree.
- Not run: the TypeScript type check, the Next build, the browser test `tests/r05_triage_officer.browser.mjs`, the layout on tablet or phone, and the demo.
