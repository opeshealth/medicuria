# Doctor non-clinical pages: total replacement (2-doctor.html), draft for D:\Medicuria at d1d320cb2

Owner orders applied (13 Dec 2026): "total replacement of UI", "100% parity", "copy the styling from the HTML", "a total swap ... delete all the
old UI". For the doctor (menus R01, R03, R04) every address in my area renders only the drawn page: no DrawnFirst, no second tab, no old screen,
no All work areas. Server APIs, BFFs, permission checks and safety checks are unchanged. Nothing here was built, committed or pushed.

## 1. Copy-in order (draft root: `C:\Users\Flex Network\AppData\Local\Temp\claude\s\338321833160\scratchpad\total-doctor-pages\`)

1. New folder `apps/web/components/dashboards/doctor/drawn/` (all new files):
   `drawn.module.css`, `Kit.tsx`, `GenericDrawn.tsx`, `DoctorPatientQueue.tsx`, `DoctorAppointments.tsx`, `DoctorFollowUps.tsx`,
   `DoctorInpatients.tsx`, `DoctorPatients.tsx`, `DoctorWorkday.tsx`, `DoctorTasks.tsx`, `DoctorTeam.tsx`, `DoctorReports.tsx`,
   `DoctorHandover.tsx`, `DoctorIncidents.tsx`, `DoctorHelp.tsx`, `DoctorNotifications.tsx`, `DoctorStockRequests.tsx`,
   round 2: `DoctorProfile.tsx`, `profile.module.css`.
2. Shared files (full copies of d1d320cb2 with only the marked blocks changed):
   - `apps/web/app/workforce/clinical/[screenId]/page.tsx`
     - imports: the 12 old `Doctor*Page` imports replaced by the 14 `drawn/` imports (block `// doctor-total-replacement ... // end doctor-total-replacement imports`); `DoctorPatientsPage` (nurse) and `DoctorReferralsPage` (clinical agent) kept.
     - the `doctorPages` record and its `DrawnFirst` return replaced by `doctorDrawn` + `if(doctorScreen)return doctorScreen;` (block `// doctor-total-replacement ... // end doctor-total-replacement block`), same place: after the access check, before the module branches.
     - `M04-S01`: the physician `TabbedScreenStack` (My patients + worklist) removed; a doctor gets the drawn Encounter worklist via `doctorDrawn`, others `<EncounterWorklist/>`.
     - Untouched: nurse `M01-S01` DrawnFirst, clinical agent's `M11-S08` / `M08-S01` DrawnFirst, `M31-S04` Notes to sign (DoctorWorklists), everything else. The clinical agent's blocks are separate; merge both by keeping both blocks.
   - `apps/web/components/app-shell/AppShell.tsx`: `DrawnMenu` type gets `total?:boolean`; `canListAreas=!drawn?.total&&(...)` (2 marked lines).
   - `apps/web/components/app-shell/AppShell.tsx` (round 2, marked `total-doctor-pages`): the shell listens for `medicuria:lock-request` and
     `medicuria:sign-out-request` (the drawn profile's Lock screen / Sign out) and runs its own lockScreen / signOut (`signOutRef.current=signOut`).
   - `apps/web/app/workforce/my-profile/page.tsx` (round 2): async; doctors (R01, R03, R04) get `<DoctorProfile/>`, everyone else `<MyProfile/>`.
   - `apps/web/components/profile/MyProfile.tsx` (round 2): `ContactsForm` and `Credentials` exported (2 marked lines), nothing else.
   - `apps/web/lib/app-shell/role-nav.json`: one line, `"total": true` in `drawn.R01` (after `"help": true`). Line endings preserved.
3. Delete (owner order "delete all the old UI"): `apps/web/components/dashboards/doctor/pages/` `PatientQueuePage.tsx`, `AppointmentsPage.tsx`,
   `FollowUpsPage.tsx`, `InpatientsPage.tsx`, `WorkdayPage.tsx`, `TasksPage.tsx`, `TeamPage.tsx`, `ReportsPage.tsx`, `HandoverPage.tsx`,
   `IncidentsPage.tsx`, `HelpPage.tsx`, `NotificationsPage.tsx` (only page.tsx imported them; checked by grep and by tsc on the overlay with them removed).
   Kept, still used by other roles or agents: `pages/PatientsPage.tsx` + `PageKit.tsx` + `page-kit.module.css` (nurse Patients), `pages/ReferralsPage.tsx`
   (clinical agent), `DrawnMore.tsx` / `DrawnFirst` (nurse, reception, clinical agent), `DrawnPage.tsx`, `DoctorWorklists.tsx` (M31-S04 Notes to sign),
   `TriageQueueWorkspace`, `SchedulingWorkbench`, `EncounterOverview`, `BedBoard`, `NursingWorkbench`, `Roster`, `Reports`, `Incidents`,
   `HelpAndSafeNavigation`, `NotificationWorkbench`, `SharedOps001Workspace`, `PatientIdentityPanel` (all used by roles without a drawing).
4. Tests: `tests/doctor_drawn_pages.test.mjs` (rewritten), `tests/doctor_home_drawing.test.mjs`, `tests/unified_workspace_navigation.test.mjs`,
   `tests/m03_consultation_missed_call.browser.mjs` (line 181).

## 2. Styling: the drawing's CSS, copied

`drawn.module.css` is the drawing's own CSS with tokens for its colours (#073656 → `--navy`, #D9E0E7 → `--border`, #CBD2D5 → `--border-strong`,
#E8F0FE → `--selected-bg`, chart #1D6FB8/#2E8B57/#B7791F → `--chart-blue/green/amber`), selectors renamed to module classes, used with the
drawing's markup order (head card → tiles → tabs → card → list → more → charts → end spacer). Copied: style block 1 (`*`, body, .f, .g, .sm,
.p, .ico, .pill and tones, .h2, small, b.n, .tb, .tabs/.tab, label, .in, #veil/#box drawer, #toast), block 6 (narrow #app rules, max 859px),
block 8 (.page .h2, focus and hover), block 10 (g4 head, tile, card, th, sm, tabs, .in), blocks 13 and 14 (narrow tables, list-rows), and the
inline `style=""` values of headW, tilesW, tabsW, listW, card, tbl, btn, pill, steps, more, doc_charts (ring, bars, columns), the bed tiles,
the day buttons, the diary slot and the generic page form (two columns, gap 14, padding 20). No old module CSS or page-kit style is mixed in
(test: "no page-kit.module.css, DrawnPage or PageKit" in drawn/). Exception: the Patient queue list is the shared `ConsultationQueue`
(variant "page", its own CSS), kept because it carries the queue commands and the missed-call behaviour (see CONFLICTS 9).

## 3. Reachable routes for the doctor (R01, R03, R04)

| Address (screen) | Doctor now sees |
|---|---|
| Home `/workforce` (My work) | DoctorDashboard (home), unchanged this round: built from the drawing in the earlier round, not re-copied to drawn.module.css (NOT DONE, see 7) |
| triage-queue (M03-S01) | replaced by drawn screen: Patient queue / Triage queue |
| queue-assignment-and-handover (M03-S05) | replaced by drawn screen: Patient queue / Queue and handover (generic, not connected) |
| encounter-worklist (M04-S01) | replaced by drawn screen: Patient queue / Encounter worklist (generic, not connected) |
| emergency-intake, triage-assessment, triage-reassessment (M03-S02/03/04) | replaced by drawn screen: Patient queue sub screens (generic forms, disabled) |
| appointment-calendar (M02-S01) | replaced by drawn screen: Appointments |
| appointment-detail (M02-S03) | replaced by drawn screen: Appointments / Appointment detail (generic form, disabled) |
| waitlist-and-rescheduling (M02-S04), referral-follow-up (M16-S05) | replaced by drawn screen: Follow-ups |
| discharge-planning (M04-S06), discharge-authorization (M04-S07) | replaced by drawn screen: Follow-ups sub screens (generic forms, disabled) |
| encounter-overview (M04-S02) | replaced by drawn screen: Inpatients |
| bed-board (M04-S04) | replaced by drawn screen: Inpatients / Ward & beds |
| admission-assessment (M04-S03), transfer-coordination (M04-S05) | replaced by drawn screen: Inpatients sub screens (generic forms, disabled) |
| patient-search (M01-S01) | replaced by drawn screen: Patients |
| role-home-and-task-hub (G-S04) | replaced by drawn screen: My workday |
| notification-inbox, notification-detail (M37-S01/S02) | replaced by drawn screen: Notifications |
| nursing-task-execution, nursing-care-plan, care-plan-review (M10-S03/S02/S05) | replaced by drawn screen: Tasks |
| staff-roster (M24-S03), staff-directory (M24-S01), attendance-and-leave (M24-S04) | replaced by drawn screen: Team & roster (tab On duty / All staff / Cover & swaps) |
| report-catalogue (M28-S04), report-export (M28-S05) | replaced by drawn screen: My reports |
| shift-handover (M10-S04), transition-handover (M16-S04) | replaced by drawn screen: Handover |
| incident-workspace (M40-S02) | replaced by drawn screen: Incidents |
| help-and-support (G-S11) | replaced by drawn screen: Help |
| stock-request-and-issue (M22-S03) | replaced by drawn screen: Stock requests |
| ward-round (M04-S08) | NOT replaced: the shared WardRoundPage (ward.js/ward2.js drawings) stays; the doctor drawing's own Ward round page is not built (see 7) |
| patient-identity-profile (M01-S03) | NOT in my block: Open record hands the patient there; it is the patient record (clinical agent) |
| My profile / Preferences (G-S06 and the account menu) | NOT replaced: Doctor profile (12 tabs) and Preferences not built this round (see 7) |
| Consultations, Results inbox, Orders & prescriptions, Referrals, Clinical documents | the clinical pages agent's |
| Any other workforce address | not reachable for this role from the UI: the sidebar shows only the drawn items and All work areas is gone (`total`); the server still refuses what the role may not open |

## 4. Per screen: status and "nothing extra shown"

Every screen below shows only what the drawing shows (layout, order, words EN+FR, icons mapped to Lucide). Where the drawing shows sample data that
no service sends, the place stays drawn and says why (screen-reader text or visible not-connected line, CONFLICTS 4). Nothing extra is shown.

| Screen | Status | Wired to |
|---|---|---|
| Patient queue (6 screens, charts) | built | consultation queue read + START (Attend) via ConsultationQueue; 5 generic screens drawn, disabled |
| Appointments (tiles, 7 days, Day/List, diary, detail) | built | scheduling day list; Book and free times disabled |
| Follow-ups (+ Book follow-up, Discharge planning/authorisation) | built, list not connected | none (no follow-up record); Book disabled |
| Inpatients + Ward & beds (+ bed, admit, transfer, discharge drawers, 4 generic screens) | built | worklist-mine, placement, occupancy, board; drawer commands disabled; Order or prescribe and Full record hand the patient over |
| Patients (search, identity tab, top buttons) | built | queue, worklist-mine, registry search (Idempotency-Key, CSRF); top buttons disabled |
| My workday | built | me/workday, my-tasks, my-handovers, results reads, queue; day plan and seen count not connected |
| Tasks (+ Task drawer, New task) | built | my-tasks, tasks-assigned-by-me, tasks/{id}, perform, assign, cancel (command id + version) |
| Team & roster (4 tabs, print, swap) | built | staff-directory, rosters, roster shifts; Assign task, Ask for a swap, Messages disabled |
| My reports (periods, sections, still to finish, print preview, export) | built | notes, results, my-tasks, queue; other figures "—" with reason; CSV export |
| Handover (list, handover page, write, print) | built | my-handovers, acknowledge per patient, submit per patient (command id each) |
| Incidents (+ Report an incident) | built | my-tasks (missed); reports and form disabled (no incident service) |
| Help (+ 5 How to drawers) | built | drawing's own step texts; Send to support disabled |
| Notifications (+ Settings) | built | M37 inbox + acknowledge (Idempotency-Key); type/action filters and settings disabled |
| Stock requests | built, not connected | none (no department request record); New request disabled |
| My work (home) | not rebuilt this round | see 7 |
| Doctor profile, Preferences, Ward round (doctor drawing) | not built | see 7 |

## 5. CONFLICTS (only AGENTS.md §5/§6 and honesty rules)

1. Controls: drawn .sm is 33px, .tab 35px, .in 40px; outside table rows the global 44px desktop / 48px phone minimum applies (§6); inside rows 32px desktop, 48px phone.
2. Focus outline kept from globals.css (§6, WCAG 2.2 AA).
3. Icons: the drawing's Tabler glyphs are drawn with their Lucide equivalents (§6 one icon set).
4. Sample data: names, MRNs, counts, phone numbers, sample totals and dates of the drawing are not shown; a figure no service sends is "—" with a screen-reader reason (never fake data).
5. A read that fails, is refused or is still running says so visibly (Unread); it is never shown as an empty list.
6. Step circle colour #8A97A8 drawn with `--neutral-border` (#8897A8), the nearest token.
7. Notifications: the drawing does not show the critical alert on this page; it is not shown here (the home keeps `CriticalAlert`). The annotation "In the app today ..." and "This screen is to be built" are designer notes and are not shown.
8. Help: the support line "extension 1204" is hospital data; it is a setting not yet held by the facility profile, so it is "—" with the reason (§4 nothing hardcoded).
9. Patient queue list uses the shared ConsultationQueue (its own CSS), so the queue commands, held changes and missed-call flow stay one implementation; the row cells follow the drawing (hidden full text, then the visible time).
10. Cancel task asks for a reason (the service requires a reason code; §5 audit).
11. Disabled drawn buttons keep their reason in a visually hidden span linked by aria-describedby.

## 6. Backends missing (drawn, disabled, listed)

Round 2 wired: Follow-ups (scheduling waitlist, M02-S04), Queue and handover (consultation queue), Encounter worklist (encounter-worklist-mine;
the home's "View all" of Needs attention lands here), Assignments (my-tasks + tasks-assigned-by-me), Bed board list (occupancy + boards),
Ward round button (M04-S08, the existing drawn ward round, doctor role), Admit or transfer (Transfer coordination tab), Discharge (Discharges tab).

Still missing: a follow-up's reason, phone, "came" and "closed" states, and booking a waitlist entry from this form (needs resource + identity proof);
appointment booking from Appointments and free times; appointment purpose; doctor's task to a colleague; repeating tasks, reminders, comments;
patient-safety incident service; handover shift/ward/general message/stability/to-do/waiting-for/questions/sent/history lists; staff area and
phone; doctor swap and leave requests; messages; report totals per period, diagnoses, work by kind, patients seen; My workday day plan; inbox type
and "action needed"; notification delivery preferences; **department stock requests list (M22 has issue notes by reference only, no list per
requesting ward)**; inpatient MRN, diagnosis, latest vitals; ward-round note, admission request, transfer and discharge sign from the bed drawer;
the intake/triage/admission-assessment/discharge forms of the generic screens (drawn, submit disabled); Appointment detail list; Theatre list and
Death record from Inpatients (other modules' pages, theatre gated, not drawn for the doctor); Patients' Consent, Register patient, Health record,
Emergency access (no drawn doctor page); profile: sex, date of birth, nationality, ID card, grade, reports to, extension, on call (not in the staff
record read), Privileges, Signature & stamp, Activity, last sign-in/devices, Mobile view, and account-kept Start page / Text size / result notices.
Patient identity profile (M01-S03) is the clinical agent's.

## 7. Not done / conflicts this round (honest list)

- My work (home): not rewritten. Checked by script against my-work-desk.html: 73 of the drawing's 99 inline declarations are already in
  doctor.module.css verbatim with token colours. The 26 others belong to the two bar charts (Patients by hour, Today's orders: no read, shown as
  "No count yet"), the queue card (the shared ConsultationQueue's own CSS) and the "Design concept · Synthetic data" footer (not shown).
- Doctor profile: all tabs drawn (round 3, ProfileTabs.tsx); conflict 12 closed. Request a change opens the existing contact form in the drawn drawer. Language in Preferences is live (shell language).
- Conflict 13 closed: new token `--record-rule` (round 3).
- Ward round: the existing `components/nursing/WardRound.tsx` already copies the doctor drawing's ward round (role "doctor" for R01–R04, R20,
  Doctor's review) and is wired; no second ward round was built.
- Old features deleted by owner order: the "existing screen" second tab; the doctor's "My patients" tab on M04-S01; All work areas; the old
  PageKit pages; the old Notifications critical banner.
- No rendered measurement, no browser tests, no screenshots (needs a build or dev server, not allowed for this agent).

## 8. Checks run (round 2: overlay `scratchpad\tdo` = git archive d1d320cb2 + this draft, 12 old pages removed; overlay deleted afterwards)

- `tsc --noEmit -p apps/web`: 0 errors.
- `node --test` on doctor_*, consultation_*, unified_workspace_*, kit_accessibility, button_consistency, no_internal_codes_in_ui, no_coded_addresses,
  *profile*, app_shell* (30 files, 238 tests): all doctor tests pass, including the new "round 2" test (profile route, lock/sign-out events, wired
  sub-lists, Ward round link). Failures are environment only: docs/authority and services/ not in the overlay (module icons, V484, triage BFF,
  personas/audience tests), Python files run by node (2), space in path (button_consistency), Postgres-needing m33 profile tests.
- Tests removed: none. Updated: doctor_drawn_pages.test.mjs (+1 test), doctor_home_drawing.test.mjs, unified_workspace_navigation.test.mjs,
  m03_consultation_missed_call.browser.mjs line 181.

## 9. Round 3 progress (coordinator: conflict 12, conflict 13, Patients top buttons)

- [done] Conflict 13: `apps/web/app/globals.css` (full copy, 2 marked lines): `--record-rule` (light #C9C2B2, dark #5C6B80) and the staff-ID-card
  colours `--card-teal`, `--card-deep`, `--card-gold`, `--card-tint`, `--card-chip` (light and dark). profile.module.css uses `--record-rule`.
- [done] Conflict 12: new `drawn/ProfileTabs.tsx` (DrawnIdCard, DrawnSchedule, DrawnLeave, DrawnPay, DrawnLicence) in the drawing's
  markup, styled by profile.module.css only; same reads/commands (me/profile, me/workday, me/leave, me/leave-requests, me/credentials, withdraw).
  DoctorProfile.tsx no longer imports StaffIdCard, MySchedule, MyLeaveRecord, MyPay or Credentials. profile.module.css was rewritten (it was
  found zero-filled after the session restart).
- [done] Patients top buttons, new `drawn/PatientActions.tsx`, each a drawn drawer on the existing service:
  Consent -> POST /api/privacy/proxy/directives (draft, verified by a second person on M32-S03); Register patient (and the list's "Open"
  button) -> registry search + read (duplicate check, must be cleared) then registry register with one command id per set of values, sex male/female
  required, then "Open identity profile" (M01-S03 hand-over); Health record -> hands the patient to /workforce/patients/care-chart;
  Emergency access -> GET break-glass-eligible, POST break-glass {permissions, reason >= 10, resourceRef, acknowledged} after a confirm step;
  time-limited, recorded and reviewed afterwards by the M33 service (M33-S07). None left disabled: all four have a backend.
  Note: G-S09 (the old target) is only a checklist saying emergency access is not switched on; the working flow is M33 break-glass.

- Round 3 checks (overlay of d1d320cb2 + draft, 12 old pages removed, deleted afterwards): tsc 0 errors; 29 test files / 240 tests: every
  doctor test passes (incl. new "round 3" test); no_coded_addresses passes after using PatientTaskLink for "Open identity profile". Remaining
  failures are environment only (contracts/, services/, docs/authority not in the overlay; space in path; Postgres-needing m33 tests).
- Still not drawn: "Request a change" on Overview opens the existing contact form (ContactsForm, profile kit styling) inside the drawn drawer.
- Not proven: no rendered page, screenshots or browser test (agent may not build or run a server). Patients drawers depend on the doctor's
  server-side authority (privacy directives, registry register, M33 break-glass eligibility); a refusal is shown in words.

## 10. Round 4: My work (home) re-copy

- Files (full copies of d1d320cb2 + marked additions): `apps/web/components/dashboards/doctor/DoctorDashboard.tsx`, `doctor.module.css`;
  `drawn/DoctorFollowUps.tsx` now exports `Wait` and `parseWaitlist`.
- Added from the drawing: "Patients by hour today" columns (wired to the home's existing M02 clinic read: today's appointments by hour,
  cancelled ones left out), "Today's orders" drawn rows (Prescriptions, Laboratory, Imaging, Blood) with empty track and "—" (no read counts
  today's orders by kind), the closing line "MEDICURIA · Integrated Hospital Information System (IHIS)". Follow-ups (Today) wired to the
  scheduling waitlist (window starting today, waiting or offered), opening the drawn Follow-ups page.
- Declarations: 92 of the drawing's 99 inline declarations are now in doctor.module.css / ConsultationQueue.module.css word for word with
  token colours. The other 7 are data or glyph values: 3 bar heights (110px max, 36.7px, 12.2px) are the SVG heights computed from the
  clinic counts (max 110px); 2 bar widths (66.7%, 33.3%) are counts no read gives (Today's orders); the 2 icon font sizes (1.15em, 1.2em)
  are the Lucide SVG box sizes 1.15em / 1.2em.
- Removed from the home: nothing else to remove (hidden h1, status line and read states are accessibility/honesty rules); the drawing's
  "Design concept · Synthetic data" footer words are not shown. CriticalAlert stays.
- Tests updated: tests/doctor_dashboard.test.mjs (smallest drawn text is 12px; follow-ups read; hours chart follows the clinic read),
  tests/doctor_home_drawing.test.mjs (not-connected count). Overlay: tsc 0 errors; doctor_dashboard, doctor_home_drawing, doctor_drawn_pages
  31/31 pass; wider set (34 files, 339 tests) fails only on environment (services/, contracts/, docs/authority missing; Postgres).
- File check after the zero-byte incident: all 35 draft files are non-empty and contain no NUL bytes.
