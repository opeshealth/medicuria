# Triage officer (R05) – spec vs built gap matrix (2026-12-05)

Read-only audit. Nothing was built, run or rendered: every finding comes from reading the source.
Spec: `docs/specifications/medicuria-2026-12-05/baseline-v2.2/MEDICURIA_FABLE_Master_UIUX_Design_v2.2.md` R05 (l.1109-1147) and M03-S01..S05 (l.4287-4393), test rows l.12148-12167. The v2.4 R05 text (`package/specifications/MEDICURIA_FABLE_Master_UIUX_Design_v2.4.md` l.3684) matches v2.2 word for word. v2.4 adds the cross-cutting rule "no color-only status, 320px FR, no clipped action".

Paths below are relative to `apps/web/`. Abbreviations: TQW = `app/workforce/clinical/TriageQueueWorkspace.tsx`, TRR = `app/workforce/clinical/TriageReassessmentReview.tsx`, TCP = `components/triage/TriageCommandPanel.tsx`, EIW = `components/triage/EmergencyIntakeWorkbench.tsx`, PAGE = `app/workforce/clinical/[screenId]/page.tsx`.

## 1. Persona, home and shell

| Spec requirement | Built? | Evidence |
|---|---|---|
| R05 persona exists, entering at `/workforce` | No | `lib/demo-login.mjs:11`: triage is done by `wardnurse`, whose home is M10. No R05 login exists. |
| Home "Triage station" (M03 operational queue, not a generic home) | No | `lib/dashboards/nurse.mjs:8` NURSING_AREAS = M04/M06/M09/M10 only, so M03 gets no nurse home. M03 falls back to the generic card home (`lib/app-shell/role-dashboard.mjs:92-101`, `components/app-shell/ModuleHome.tsx:34` "Review the triage queue" card). The catalog's `home` is `/workforce/triage-team` (`lib/app-shell/catalog.json:222`), not a triage station. |
| Layout order: context header, then urgent exception strip, then quick actions, then worklist (8/12), then secondary panels (4/12) | No | No triage home exists. The nurse home has an urgent strip (`components/dashboards/nurse/NurseDashboard.tsx:205-216`), but that is the ward pattern, not triage. TQW is one full-width panel (TQW:102-121). |
| 8/4 grid at wide widths, stacking when narrow | No | No 8/12 + 4/12 grid in TQW or `clinical-read.css`. |
| Quick action: Emergency intake (M03-S02) | Partial | TQW:105 has an inline text link only, not a quick-action button. |
| Quick action: Start assessment (M03-S01) | Partial | Only a per-row button when stage=CALLED (TQW:118). |
| Quick action: Reassess (M03-S04) | No | No link from the queue to M03-S04. |
| Sidebar groups (My work, Arrivals, Assessments, Reassessment, Assignments and handovers, Patient identity, My workday) | Yes (data) / Partial (reach) | `lib/app-shell/role-nav.json` R05 groups match the spec exactly. M03 maps to R05 (`"M03":"R05"`). No R05 user exists, so this menu only shows for whoever lands in area M03. The wardnurse sees the R06 menu, which has no triage group. |
| Excluded: no staff UUIDs exposed | No | TQW shows assignee and station raw UUIDs (TQW:118). It also asks the user to type station and clinician UUIDs (TQW:108, 116; TCP:160 "Receiving clinician UUID"). |

## 2. M03-S01 Triage queue (layout B)

| Spec requirement | Built? | Evidence |
|---|---|---|
| Opens with the authorized queue loaded | Partial | The user must pick a view and press "Read" (TQW:106-110); nothing loads automatically. The subtitle still describes the old explicit-case-ID flow (TQW:29), which is stale copy. |
| Acuity-ranked list ordered by the server | No | The client re-sorts by arrival time only (TQW:100). Server rank and priority rank are ignored. |
| Column: Ticket/name/MRN or provisional ID | No | Shows the case UUID only (TQW:118). No name, MRN, ticket or provisional label. |
| Column: arrival | Yes | TQW:118 `<time>` |
| Column: first look | Partial | Merged with payment into a single column (TQW:118, `c.column`). |
| Column: payment readiness (routine only) | Yes | TQW:118. Emergency rows show "Emergency: no payment check". |
| Column: governed acuity | Partial | Annotation label, or "—" when unset (TQW:118). The spec says a missing acuity setting must show as "unevaluated", not as a dash. |
| Column: wait | Yes | TQW:118 (min/s from annotations) |
| Column: reassessment due | Partial | Only an "overdue" suffix on the priority cell. No due time (`reassessmentDueAt` is not in the queue's Ann type, TQW:16). |
| Column: destination | No | Not shown |
| Raw revisions must not appear in the queue | No | A "Revision" column is shown (TQW:118). |
| Filter: station | Partial | Only via the view switch STATION_QUEUE plus a typed UUID (TQW:43, 108). |
| Filter: urgency | No | Missing |
| Filter: first-look state | No | Missing |
| Filter: reassessment | Partial | Only the PENDING_REASSESSMENTS view |
| Filter: ready/held | Partial | Only the SAFETY_HOLDS view, plus a client stage filter (TQW:114) |
| Actions for each eligible state (first look, payment check, enqueue, call, start) | Yes | TQW:61-78, 118 |
| No drag-only interaction; grouped list on small screens | Partial | No drag is used. On small screens the table only scrolls sideways (`syn-live-table-scroll`); there is no grouped card list. |

## 3. Secondary panels and indicators

| Spec requirement | Built? | Evidence |
|---|---|---|
| Queue counts by authoritative stage | No | Only "N case" in the table caption (TQW:118) |
| Due reassessment panel | No | — |
| Unaccepted handover panel | No | Available only as the M03-S05 fixed view, not as an indicator |
| Local service readiness | No | — |

## 4. Exceptions and safety

| Spec requirement | Built? | Evidence |
|---|---|---|
| Payment unavailable cannot delay an emergency | Yes | TQW:21 `payment_clearance_unavailable` text; the emergency bypass skips the payment check (TQW:118 `!x.emergency`). The server enforces it. |
| First-look emergency bypass | Yes | "Emergency found" button with a required reason (TQW:118) |
| Uncertain identity | Partial | EIW creates a PROVISIONAL patient (EIW:18, 78). The queue does not flag provisional identity. |
| Patient leaves (left / no response) | No | No "left" or "no response" action or marker in TQW. `TriageCaseWorkspace.tsx` has pause/recall but is not routed. |
| Safety hold | Partial | Shown as text in the "Safety flags" cell (TQW:118). There is no persistent hold banner and no hold action. |
| Escalation (manual) | Partial | Shown as a flag only |
| No stale claim / conflicting revision | Yes | expectedRevision on every command (TQW:64; TCP:89). TCP maps 412 to a "case changed" message (TCP:20). In TQW the specific code is lost and a generic "failed" message is shown (TQW:67). |
| Two triage users conflict (required negative scenario) | Partial | Revision fence exists. There is no UI notice that someone else holds the case. |
| Acuity policy gap (required negative scenario) | Yes | TCP:25, 105 noPolicy note |

## 5. Workflow and handover (M03-S02..S05)

| Spec requirement | Built? | Evidence |
|---|---|---|
| S02: fast intake with provisional ID | Yes | EIW:43-121, with idempotent retry (EIW:64-88) |
| S02: presenting concern field | No | Not in the form (EIW:99-106) |
| S02: arrival mode includes ambulance/emergency | Partial | Only WALK_IN/APPOINTMENT/REFERRAL/TRANSFER (EIW:12) |
| S02: Open emergency encounter / immediate disposition | No | Disabled as "not integrated" (EIW:23, 106, 111) |
| S03: symptoms, observations with units, time | Yes | TCP:127-140 |
| S03: red flags / approved score inputs | No | Explicitly not installed (TCP:24) |
| S03: worsening triggers escalation | No | — |
| S03: submit, then clinician priority | Yes | TCP:140-143 |
| S04: previous/current comparison and timeline | No | TRR shows only an audit list of revision/operation/digest (TRR:81). TRR's own text still says reassessment is "locked" (TRR:15, 84) while TCP below it records reassessments (TCP:145-156), so the screen contradicts itself. |
| S04: reassessment due shown | Partial | TCP:125 shows the raw ISO string, not formatted |
| S04: record reassessment, revise priority | Yes | TCP:147-155 |
| S05: named receiving clinician selector | No | Raw UUID text box (TCP:160) |
| S05: request / accept / ack / finalize as separate steps | Yes | TCP:164-175. Self-accept is enforced by the server (hint at TCP:29). |
| S05: decline/reject returns responsibility | No | No decline button |
| S05: top fixed view still says commands are locked | No (copy wrong) | TQW:29 handoverNotice contradicts TCP below it (PAGE:276) |

## 6. Visual, data freshness, states

| Spec requirement | Built? | Evidence |
|---|---|---|
| Design tokens: typography, sizes, radius | Partial | `clinical-read.css:8,16,21`: h1 1.75rem, h2 20px, 48px inputs, 8px radius. TRR uses `triage-review.css` with a 12px radius. S02-S05 use `referrals.module.css`. That is three different visual systems on one journey. |
| Tabs | No | None. The spec does not define triage tabs; the views use a `<select>` (TQW:107). |
| Acuity display not colour-only | Yes (trivially) | Acuity is plain text with no colour or badge. The spec expects a governed acuity chip carrying both colour and label. |
| Last updated time | No | — |
| Auto refresh / polling | No | Manual load only; data clears when the tab is hidden (TQW:42) |
| Stale warning | No | Only TRR "changed" string defined, unused |
| Offline indicator | No | Network failure shows "unavailable" (TQW:98) |
| Loading/empty/error/denied/login states | Yes | TQW:27, 89-98, 112; TRR:13, 54-56; TCP:55 |

## 7. Responsive, EN/FR, accessibility

| Spec requirement | Built? | Evidence |
|---|---|---|
| 1440 / 1024 layout | Partial | Single column. No 8/4 grid. |
| 375: bottom nav Queue, Intake, Reassessment, More | No | Not present |
| Cards and bedside-sized controls on mobile | Partial | Inputs are 48px (`clinical-read.css:21`) and buttons go full width under 767px (l.34). The queue stays an 11-column table, and each row packs up to 5 buttons. |
| EN/FR | Yes | Every component has an en/fr dictionary. Raw enum text leaks through: view names (TQW:107 `replaceAll("_"," ")`), the stage filter options (TQW:114) and the audit operation names (TRR:81) are not translated. |
| Headings | Partial | S03-S05 render TCP with `<h2>` and no `<h1>` of their own; S01 repeats the same title as h1 and h2 (TQW:104, 106) |
| Live regions | Yes | `role=status aria-live` (TQW:112, 117; TRR:79; TCP:120; EIW:115) |
| Focus management after a command or error | No | Focus is never moved to the result or error |
| Skip link | Partial | TRR:67 only |

## Top 10 gaps for production

1. **No Triage station home and no R05 persona.** Triage staff log in as wardnurse and get the M10 ward home. Build the R05 login and an M03 home with an 8/4 grid, urgent strip and the three quick actions.
2. **The queue does not load on its own and has no freshness signals.** There is no auto refresh, no "last updated" time, no stale warning and no offline indicator. An emergency queue that needs a button press to refresh is unsafe.
3. **The worklist cannot identify the patient.** It shows case UUIDs instead of ticket/name/MRN/provisional ID, and a "Revision" column the spec forbids. Destination and reassessment-due time are missing.
4. **The order is not the server's acuity rank.** The client re-sorts by arrival. An unset acuity shows "—" instead of "unevaluated".
5. **Staff UUIDs are typed in and displayed.** This covers the station, the receiving clinician and the assignee, which breaks the spec's exclusion. Name-based pickers are needed.
6. **There is no "patient left / no response" handling and no visible safety-hold banner or action** in the queue.
7. **The spec's filters and indicators are missing.** There is no urgency, first-look or ready/held filter, and no panels for counts by stage, due reassessments, unaccepted handovers or service readiness.
8. **Copy contradicts itself on M03-S04 and M03-S05.** The upper panel says commands are "locked" while the lower TCP panel performs them (TRR:15, 84; TQW:29). S04 has no previous/current comparison.
9. **M03-S02 is incomplete.** It has no presenting-concern field and no ambulance arrival mode, and "Open emergency encounter" and the disposition are disabled.
10. **The mobile layout falls short of the spec.** There is no Queue/Intake/Reassessment/More navigation, the 11-column table scrolls sideways instead of turning into cards, raw enum labels show in FR, focus is not managed after commands, and the journey uses three different CSS systems.
