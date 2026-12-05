# UI v2.4 layout pass A: registration, scheduling, triage, encounters, beds (2026-12-05)

Presentation only. No change to requests, permissions, clinical rules, payloads or data-* hooks. Not built, not committed.

## Changes

1. **Raw ISO dates now use the hospital date helper** (`showTime` / `useFacilityProfile` from `lib/facility-profile`, M29 format and facility time zone), kept inside `<time dateTime=...>`:
   - `components/TriageCaseWorkspace.tsx`: arrival time and audit-trail times.
   - `app/workforce/clinical/TriageQueueWorkspace.tsx`: "Arrived" column and payment "checked" time.
   - `app/workforce/clinical/TriageReassessmentReview.tsx`: "Occurred" column.
   - `app/workforce/clinical/ClinicalReadWorkspace.tsx`: triage arrival row.
2. **One navy primary per action group.** New `components/shared-pickers/actions.module.css` (`.secondary`: white fill, navy text, outlined, 44px, focus ring, pressed and disabled states). Applied to the secondary buttons in each group:
   - Registry: MergeGovernance (choose, refresh, show, reject), MergeReversal (refresh, back), PatientAttributes (discard, retire, select), PatientIdentityPanel (row pick, refresh, more), ProvisionalIdentity (refresh), RegistryWorkbench (refresh, row pick, more, use candidate).
   - Scheduling: reload, no-show, cancel.
   - Triage: EmergencyIntakeWorkbench "next patient".
   - Beds: AdtPanel (refresh, lookup, withdraw), BedBoard (refresh, ward/bed pick, release, take out of service, put back in service, lookup).
   - Encounters: EncounterWorklist (refresh, load more).

## Checked, no change needed

- 44px controls: shared CSS already sets 44 to 48px on buttons, inputs and links in these screens.
- Tables at 375px: all tables sit in a scroll block (`syn-live-table-scroll`, `syn-audit-scroll`, `tableWrap`); no page overflow.
- Headings: one h1 per screen, h2 per panel, h3 inside panels.
- Focus: `:focus-visible` outlines present in all styles used here.

## Not done (outside my files)

- Card radius and the base button colour come from `app/workforce/referrals/referrals.module.css`, `scheduling.module.css`, `clinical-read.css`, `triage-review.css` and `ops001-workspace.css`, which I do not own. Those files paint every button navy; the `.secondary` class above overrides that per button.
- Groups left as is because the primary is a clinical judgment: RegistryWorkbench request/verify, TriageCommandPanel S05 accept/acknowledge/finalise, WardAdminPanel create/grant (separate forms).
- EmergencyIntakeWorkbench "open emergency encounter" left unstyled: a test checks its exact markup (it is always disabled anyway).

## Tests (node --test)

Pass: m01_attributes_web, m01_m04_web, m01_s01_s03_web, m02_scheduling_extensions_web, m02_scheduling_web, m03_connected_screens_web, m03_emergency_intake_web, m04_bed_projection_status, m04_encounter_screens_web, m04_encounter_workspace_navigation, facility_zone_screens, canonical_261_route_registry.
Not run: m04_clinical_entry (needs the `typescript` package at the repo root).
`tsc --noEmit` in apps/web: no errors in the files above.
