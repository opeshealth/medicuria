# Enable drawn controls: doctor non-clinical pages (2-doctor.html)
Base: origin/claude/drawn-doctor-pages. Full files at repo paths.

## Copy-in
1. All files under apps/web/ here, over the base.
2. DELETE (old UI, owner order; the base test already requires it): apps/web/components/dashboards/doctor/pages/{PatientQueuePage,AppointmentsPage,FollowUpsPage,InpatientsPage,WorkdayPage,TasksPage,TeamPage,ReportsPage,HandoverPage,IncidentsPage,HelpPage,NotificationsPage}.tsx. Nothing imports them. PatientsPage, ReferralsPage, PageKit stay (still used by the nurse route).
3. tests/doctor_dashboard.test.mjs, tests/doctor_drawn_pages.test.mjs: updated expectations.

## What changed
- drawn/Kit.tsx: `Btn why` = button ON; on use shows NotSaved ("Not connected to the hospital system yet: nothing was saved." / "Pas encore relié au système de l'hôpital : rien n'a été enregistré."). New `Btn blocked` keeps a real check off with its reason. NOT_SAVED, NotSaved exported.
- PatientActions.tsx: duplicate check before Register, choose a patient before Open record, emergency access with no permission -> `blocked` (safety kept).
- All drawn form fields that were `disabled` are on (Handover form, Inpatients drawers: ward round, bed, admit, transfer, discharge; New task; Incident form; Notification type filter and preference checkboxes). The "always notified" urgent checkbox stays checked and locked.
- DoctorDashboard.tsx: Resume consultation is on (says "You have no consultation in progress" when none); "View all" with no list is on and says not connected. Latest activity and Today's orders lists were already drawn and say "not connected yet".
- DoctorProfile.tsx: preference choices without a service are on and show the notice.
- drawn.module.css: `.notSaved`.

## Controls now on, "not connected"
Appointments Book; Follow-ups Book follow-up -> Book, Call; Handover Make a task, Ask, Ask first; Help Send; Incidents Save draft, Send; Inpatients Theatre list, Death record, Save round, Task, Admit to bed, Release, Reserve, Needs cleaning, Request admission, Transfer, Sign discharge; Profile Save preferences, Mobile view; Stock requests New request; Tasks Remind (x3), Report as incident, Add comment, Stop repeat, Assign; Team Assign task, Messages, Ask for a swap; Workday Ask for leave; generic screens date chip, Save draft, Submit; Profile schedule swap.
## Real (unchanged)
Queue, Attend, worklists, placement/occupancy/board, registry search, tasks perform/assign/cancel, M37 inbox, staff directory/rosters, me/workday.

## Tests (overlay, removed afterwards)
- tsc --noEmit apps/web: 0 errors.
- node --test doctor_dashboard, doctor_drawn_pages, doctor_home_drawing: 31/31 pass (base had 3 failures: 2 fixed by expectation update, 1 by the deletions).
- Not run: browser screenshots, phone width, axe.

## FAILURES against the drawing inventory
Theatre list and Death record (Inpatients page buttons) are drawn screens not built; Profile "Mobile view" not built; Stock requests "New request" form not built; Follow-ups/Appointments booking forms open but save nothing. No screenshot comparison was made this round.

## Round 2 (build the failures)
- DELETED in this draft (copy-in step 2 above): the 12 old files in apps/web/components/dashboards/doctor/pages/ (PatientQueuePage, AppointmentsPage, FollowUpsPage, InpatientsPage, WorkdayPage, TasksPage, TeamPage, ReportsPage, HandoverPage, IncidentsPage, HelpPage, NotificationsPage).
- NEW drawn/DoctorMoreScreens.tsx + drawn/more-screens.module.css:
  - TheatreList (yTheatre): Back, title and line, "Today, <date>" card, Search this list / Showing, the 6 drawn columns with their icons; rows: "not connected yet". SafetyChecklist drawer (3 drawn checks, Save in order -> notice) is built for when rows exist.
  - DeathRecord (yDeath): Back, title, patient area, the drawn note, Confirmation (date and time, Place: 4 drawn options, 4 signs), Cause of death (Direct cause, Due to, Underlying condition, Manner: 4 drawn options), Family and next steps (Family member told, 2 checks), Sign death record with the drawn checks -> PIN drawer -> Sign -> notice.
  - MobileProfile (mobilePage): title, Back to profile, 4 phones (Profile with the 9 rows, Preferences with the 4 choices and Save -> notice, Staff ID card, Schedule) with the drawn top bar and bottom tabs; filled only from the profile read.
- NEW apps/web/components/shared-drawn/StockRequestForm.tsx + .module.css (same file as the pharmacy draft): doctor Stock requests "New request" opens it.
- DoctorInpatients.tsx: Theatre list and Death record open the screens. DoctorProfile.tsx: Mobile view opens the phones.
- tests/doctor_drawn_pages.test.mjs: asserts the three openings and New request.

## Drawing text check (round 2 screens)
Every drawn label, column, option, note and button word of Theatre list, Record a death and My profile on a phone is present. What is not shown, on purpose: the drawing's sample records (patients Paul N., Alice F., Daniel M., Samuel K.; operations; surgeons; "2 of 3 done"; Dr. Jean K. Mensah, STF-0007, Padre Pio Hospital, "Valid to 12/2027", the schedule days and times, "12 days", "Mon 08:00", "DOCTOR"). Real values from the profile read take their place. Where there is no read, the screen says "not connected". This conflicts with the owner's "no text missing" and needs an owner decision.
