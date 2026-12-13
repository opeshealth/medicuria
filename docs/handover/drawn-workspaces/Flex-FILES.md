# enable-nurse-2: nurse drawn controls switched on (owner order 14 Dec 2026)
Base: claude/drawn-nurse (599e6d585 lineage). Whole files, same repo paths. LF endings. Medication round not touched (other agent).
Shared files (NurseDashboard.tsx, WardRound.tsx) carry `enable-nurse-2` marked blocks only.

## Copy-in order
1. apps/web/components/nursing/nurse-not-connected.module.css, NurseNotConnected.tsx (new: NOT_CONNECTED EN/FR, NotConnectedButton)
2. apps/web/components/dashboards/nurse/NurseMorePages.tsx, NurseDashboard.tsx
3. apps/web/components/nursing/NursePage.tsx, NurseDoctorOrders.tsx, NurseHandoverRound.tsx, NurseIdentityProfile.tsx, NurseSamples.tsx,
   NurseStockRequests.tsx, NurseTriage.tsx, NurseTriageAgain.tsx, WardRound.tsx
4. tests/nurse_dashboard.test.mjs, nurse_total_replacement_2.test.mjs, ward_round.test.mjs (assertions moved from "disabled" to "on"), nurse_enable_controls.test.mjs (new)

## Controls switched on  [x] = built
- [x] Home: Triage next patient, Resume (say why when nothing waits); Find patient stays off only without the M01 right
- [x] Incidents: Report incident, Report (row); Team: Messages; Reports: Print shift report, Export to Excel (NotBuiltButton -> on, says nothing saved)
- [x] Samples view (dashboard) Print dispatch list; Inpatients Print handover sheet
- [x] Doctor's orders: Repeats hourly chip (list says not connected), Cannot do on medicine rows (reason form -> not saved)
- [x] Ward orders card: already a "No list connected yet" card (no control)
- [x] Samples: Comment field typeable (said not saved on send), Print dispatch list
- [x] Stock requests: Save draft, Draft/Picking/Part issued/Received/Rejected tabs (list says not connected)
- [x] Identity profile: More on each row
- [x] Handover round: Send handover
- [x] Triage: Send to select; Triage again: Send to (consultation points from the triage service; choice said not saved)
- [x] Ward round: Print round sheet, Use without connection
- [x] Latest activity: no disabled control (empty table says not connected)
- [ ] MRN cells, New document: no disabled control found in nurse code; "New document" in 3-nurse.html belongs to the shared doctor patient-file template

## Tests (overlay of claude/drawn-nurse + these files)
tsc --noEmit (apps/web): 0 errors. nurse_dashboard 25/25, nurse_total_replacement_2 4/4, nurse_total_replacement_3 10/10, nurse_drawn_tasks 5/5,
ward_round 14/14, m10_nurse_workspace_navigation 3/3, kit_accessibility 27/27, nurse_enable_controls 2/2.
nurse_ward_patient_selection 9/10: the failing case reads services/ and deploy/ files absent from the overlay (pre-existing).

## Not done
- Full string/punctuation/icon diff against 3-nurse.html: the file holds ~7000 strings for every role's templates and sample rows; a raw diff
  gives ~6000 unmatched, mostly other roles and sample data. A per-nurse-page parity diff still has to be done.
- No browser screenshots taken in this run.
