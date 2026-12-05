# Nurse role home restyle (UI/UX v2.4, R06 / R07) — handover, 2026-12-05

Presentation-only change so the ward nurse and nursing supervisor home follows the approved "My work" desktop layout
(WP02 reference, v2.4 sections 3 and 5.1) and matches the doctor home. Not built, not rendered and not tested locally
(no node_modules in the worktree); see "Tests to run".

## Files changed

- `apps/web/components/dashboards/nurse/NurseDashboard.tsx`
- `apps/web/components/dashboards/nurse/nurse.module.css` (rewritten)
- `apps/web/lib/dashboards/nurse.mjs` — two new text keys in EN and FR: `home` ("My work" / "Mon travail") and
  `lists` ("Worklists" / "Listes de travail"). `nurse.d.mts` needed no change (`Record<string,string>`).

## What changed on screen

1. Head: title is now "My work" at 28px bold; under it the context line "Ward nursing" (the former title, `t.title`)
   and the existing ward / charge subtitle. On the right: ward picker (label beside the select), a date chip and Refresh.
   The date chip is drawn only after the first read starts (it uses the existing `asOf` time), so server and client
   markup agree.
2. "Needs attention now": same five figures, same rules. It becomes a red banner with a visible heading only when at
   least one figure is above zero (`data-hot`). While figures are loading or unreadable it stays a plain row at the top;
   when everything is read and zero it stays at the bottom of the page, as before.
3. Quick actions: full-width 52px buttons in a grid; the first one is solid navy.
4. Main area: one card (`data-nurse-queue`) with five tabs — Ward board, Medication round, Observations, My nursing
   tasks, Tasks to verify — beside a column with Handovers, Critical and on-duty alerts, Admissions/transfers/discharges
   and, for the charge view, Staffing and Bed capacity. Two thirds / one third from 1200px, stacked below that.
   All five tab panels stay in the DOM; unselected ones carry `hidden`.
5. Tab counts appear only after a successful read: occupied beds for the board, the service total for doses and tasks
   to verify, open alerts for observations, merged tasks for my tasks. A "+" follows when the service reports more rows
   than it sent. A failed or pending read shows no count, and its panel still shows the loading / denied / unavailable
   message. A tab whose list has overdue or critical rows shows its count in red (the rows carry the words).

## Deliberately kept

- `useNurseHome` and every read, URL, permission check (`mayRead`, module statuses), state message and link target.
- All ids and attributes: `nurse-home`, `data-nurse-home`, `nurse-urgent`, `data-nurse-urgent`, `nurse-ward`,
  `nurse-board`, `nurse-doses`, `nurse-obs`, `nurse-tasks`, `nurse-verify`, `nurse-handovers`, `nurse-duty`, `nurse-adt`,
  `nurse-staffing`, `nurse-capacity`; `nav` keeps the single class `quickTasks`.
- DOM order of the blocks: head, updated time, urgent strip, quick actions, board, doses, observations, tasks, verify,
  handovers, duty, ADT, staffing, capacity.
- Quick action list, order and gating (only work areas whose status is "available").
- The "not connected" notes on the board and observations panels, and the "Showing n of t" lines.
- CSS rules the test matches (`.wardPick select{min-height:48px`, `.refresh{…min-height:48px`, `.rowLink{…min-height:48px`,
  `outline:2px solid var(--focus)`); tokens only, rem font sizes.
- `Panel span` props are left in place; they have no effect outside the kit grid.

## R06 / R07 spec items NOT done, and why

- Quick actions named in the spec ("Record task", "Review overdue tasks", "Review care plan", "Review handover") and a
  different set for the supervisor: not changed, because link targets were out of scope for this pass.
- Primary worklist columns "patient name / record number, acuity / precautions, assigned nurse, handover state": the
  bed board and nursing services do not return them to this home. The existing on-screen note says so.
- R07 primary worklist "ward, beds occupied / free / blocked, assigned staff, unassigned task, handover pending" as the
  main card: the charge view still leads with the ward board; Bed capacity and Staffing stay in the side column to keep
  the DOM order tests rely on. Unassigned tasks and handover-pending per ward are not read by this home.
- Filters "my patients, current shift, due time, task / dose state, staff": only the ward picker and the list tabs
  exist; the reads have no such parameters here.
- Secondary panels "bed changes", "care plan reviews", "unsafe staffing coverage": no source read on this home.
- Per-list "last successful refresh": there is still one "Updated" time for the page (start of the read), not one per list.
- Row action as an outline button ("Inspect" in the reference): rows keep the existing "Open" text link.
- Mobile bottom destinations (My patients, Tasks, MAR, Handover, More) belong to the app shell, not this component.

## Open points for review

- Board tab count is the number of occupied beds in the chosen ward; confirm this is the wanted meaning.
- Tabs follow the doctor home (`role="group"` with `aria-pressed` buttons), not the ARIA tablist pattern.
- With five tiles inside the red banner on a narrow tablet the banner is tall; a slimmer one-line banner would need a
  different figure layout.

## Tests to run (none were run here)

- `node --test tests/nurse_dashboard.test.mjs` (needs `apps/web/node_modules`: React, react-dom, typescript).
- Web type check and build for `apps/web` (`tsc --noEmit` / the usual Next build in local CI).
- Any UI/UX presentation or source-hash checks that list these files
  (`docs/engineering/verification/UIUX-PRESENTATION-2026-12-05/source-sha256.json` records hashes of dashboard sources
  and will be out of date for the three files above).
- Browser check at 1440, 1024, 768 and 375 px in EN and FR, for the ward nurse and the ward manager.
