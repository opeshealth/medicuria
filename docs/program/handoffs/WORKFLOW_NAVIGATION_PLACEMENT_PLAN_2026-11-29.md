# Workflow navigation placement plan — 29 November 2026

This plan covers 40 module workspaces and 12 shared screens. The route inventory below records the starting point for the navigation changes in PR #473.

## Desktop verification and release work

| Order | Work | Evidence required |
| --- | --- | --- |
| 1 | Follow sign-in from clinical, operations and patient workspaces. Give staff a route back when a service declines a request or becomes unavailable. | Check the expected issuer redirect, a real declined callback, a real unavailable staff identity service and the original API response using trusted HTTPS. |
| 2 | Walk the doctor's notes-to-vitals transition, nursing rounds, the pharmacy queue, laboratory work and the patient portal. Keep the selected record, unsaved inputs, permission checks and language consistent. | Exercise normal navigation, back, discard, interrupted requests and sign-in changes. Record which checks used a browser fixture and which reached the installed service. |
| 3 | Visit every registered route with an appropriate existing account. Check the sidebar, page actions, readable type, keyboard access and overflow. Record missing accounts, component errors and downstream permission denials individually. | Produce a result per screen, including the identity context, HTTP outcome and observed layout. A visible page and a form save have separate results. |
| 4 | Publish the checked build to the desktop installation, retest failures there, and push the source and evidence to the existing pull request. | Record the deployed build, source commit, remaining deployment dependencies and outstanding independent reviews. |

## Snapshot and preservation result

- Requested baseline/main snapshot: `ada211be776af7a4071f6f3be52444dc4c7e59ac`. Current checkout HEAD: `ada211be776af7a4071f6f3be52444dc4c7e59ac`. Local origin/main may be stale; no fetch or merge was performed by this audit.
- Working AppShell snapshot SHA256: `34d01c2a94229e4895c336cc039230ba67f8d167996d2ed80be763b00cf5c697`; root is concurrently editing it, so this report is an inventory/planning snapshot, not a final rendered after-state.
- Catalog: 40 modules; 261 screens (12 shared). Exact baseline-to-working route bindings unchanged: 261/261. Missing screen IDs: none. Changed/new bindings: none.
- No missing canonical route binding was found at this snapshot. No statement that all action commands execute successfully is implied.

## Authoritative navigation requirements

- UI/UX §3, lines47–55: separate workforce/patient/platform shells; capability-aware and tenant-scoped navigation; backend remains authoritative; patient/context strip, breadcrumb/title, urgent exceptions, quick actions and working content; dashboards prioritise tasks.
- UI/UX §3 patient-switch rule: save-draft/discard/cancel, invalidate patient-specific caches and re-authorise; Back/Forward/deep links preserve context without PHI in URLs.
- UI/UX §6.3, line271 onward: preserve tab states, keyboard behavior, selected indicators, labelled overflow and accessible focus. Moving a control does not authorise deleting it.
- Current user instruction supersedes older typography baseline:20px reading/control text; no glow, icon fills, distortion or squeezed labels.

## Proposed placement, retaining functionality

1. Left: primary work-area navigation only. Use the existing catalog group destinations/state; no 40-module directory and no 261-screen tree in the left rail. Patient and platform shells retain their separate security/context boundaries.
2. Right workspace area: move the current work-area choices here using exactly the existing module labels, source-specified outline icons and canonical destinations. Show authorised/checked-on-opening items according to server-derived ShellState; do not infer roles from names or icons.
3. Within the chosen module: preserve every existing screen/task tab and action. Keep domain-owned task navigation once, and shared task navigation only where the domain does not supply equivalent full coverage. M13 requires the shared complete task navigation: its new contextual next/back links are not a complete7-screen navigator.
4. Preserve context: worklist → selected record → review → return. Opaque reference handoffs are one-use memory where already implemented; each destination re-authorises and reloads actual data. Do not add PHI to navigation URLs.
5. Preserve keyboard focus, aria-current, responsive wrapping, EN/FR labels, Back/Forward and deep links. Re-run role-denied, unsigned and unknown-outcome cases after relocation. No hidden overflow should make actions unreachable.

## Review acceptance before moving any remaining controls

The user requested a written plan first and preservation of all existing buttons and tabs. Root has prepared a primary-left/related-right source change but has not published it; review this plan before relocating further controls. This plan is a review artifact, not user approval or production acceptance.

- Preserve all261screen IDs/routes, all40module choices and every domain tab/action. A move changes placement only; do not remove an action because the old sidebar looked crowded.
- Record each relocated choice’s original and new navigation region, label, icon, route and visibility condition. An omitted or wrong destination is P1; permission denial is not permission to remove a valid choice for all users.
- Compare the same authorised role, context and locale before/after. Prove current area and task remain discoverable; exercise keyboard focus, Back/Forward and mobile overflow without squeezing or hiding controls.
- Keep domain task navigation where it already provides complete coverage. If it is incomplete, retain the shared complete task list until an equivalent reviewed placement exists.
- Runtime action parity requires clicked workflows and readbacks where applicable. AST totals and route inventory below are evidence of source preservation only, not acceptance.

## P1 doctor-context blockers received directly from the doctor auditor

- **M04-S02 sibling context split:** `apps/web/components/encounters/EncounterWorklist.tsx:90` passes selected patient/encounter through `apps/web/components/encounters/encounter-context.ts:6` (validated, one-use in-memory context). `apps/web/components/encounters/EncounterCommands.tsx:59` consumes it in the lower encounter-state panel. `apps/web/app/workforce/clinical/[screenId]/page.tsx:218` also mounts the sibling `LongitudinalReadWorkspace`; `apps/web/app/workforce/clinical/LongitudinalReadWorkspace.tsx:40` starts independent empty patient/encounter state and does not consume the handoff. Therefore the upper overview may remain blank while the lower panel loads the selected encounter. Required bounded design: consume once at the parent and seed both siblings; do not make two components race to consume a one-use handoff. No fix or executed browser proof is claimed here.
- **M05 return continuity:** `apps/web/lib/m05/task-context.ts:29` / `:39` pass scoped context, but return to M05-S01 reaches `LongitudinalReadWorkspace`, which does not consume it. `apps/web/components/notes/M05TaskLinks.tsx:23` also needs modified-click handling review so a new-tab gesture does not consume a same-tab-only handoff. Preserve existing routes and server checks.
- **M06 wrong-record prerequisite:** existing findings at `apps/web/components/observations/ObservationCapture.tsx:52`–`:66` and picker changes`:116`–`:117` retain revision across scope changes. Connect M06 workflows only after selected-context binding is addressed; carry actual selected observation/code references, never infer them. Existing review/trend screens start independent state. This is carried forward from the earlier persistence report, not newly resolved.
- **M05 development remount:** doctor auditor identified `apps/web/components/notes/NoteWorkbench.tsx:85`–`:90` consuming and then clearing handoff during StrictMode effect replay. Review a retained mount reference rather than inventing replacement context. Source finding only, no acceptance claim.

## Human journeys to retain

- Registration/scheduling: find patient → open the chosen record → appointment calendar → chosen slot; context must not leak to another patient.
- Clinician: encounter worklist → notes/diagnoses or observations → review/sign where authorised → return to worklist. Preserve unsaved-edit and authority-denial controls.
- Nurse: ward worklist → care plan/task → review/handover; medication administration remains its existing separately authorised workflow.
- Pharmacy: dispensing queue → existing reservation/preparation → clinical release review → handover → exceptions/reconciliation → return; reservation never implies release, and unknown consume response must block repeat.
- Laboratory: order/worklist → specimen workflow → result entry → verification/release → return; existing independent release rules remain unchanged.
- Finance: billing/invoice → cashier → reconciliation; keep every tab, including cashier canonicalM19-S04.
- HR: staff directory/employment → roster → attendance review → payroll; existing reviewer rights remain separate. Nurse own-attendance additions remain paused and are not claimed implemented.
- Platform operations: hospital cell/context → lifecycle/reliability/audit workspace, without granting clinical access.

## Source AST inventory (not UX parity)

Counts are TSX syntax nodes in apps/ and packages/, excluding dependency/build output directories. They count authored occurrences, not rendered controls, dynamic list lengths, functionality or permission-specific availability. Changes can be legitimate additions; equal counts cannot prove action preservation.

| AST measure | Baseline | Working snapshot |
|---|---:|---:|
| TSX files | 264 | 264 |
| `button` tags | 908 | 908 |
| `input` tags | 500 | 500 |
| `select` tags | 318 | 318 |
| `textarea` tags | 43 | 43 |
| `form` tags | 169 | 169 |
| `a` tags | 52 | 52 |
| `Link` tags | 195 | 196 |
| `nav` tags | 83 | 84 |
| `onClick` bindings | 974 | 975 |
| `onSubmit` bindings | 167 | 167 |
| `onChange` bindings | 1343 | 1343 |

P1 review conditions: any removed/changed canonical screen binding; an existing command/tab that becomes unreachable after the move; a record action applied under stale context; authority-denial rendering private cached data; a pending/unknown command offered as a fresh retry. None can be waived by matching AST totals. Existing M06/M12 persistence issues remain referenced in FORM_PERSISTENCE_FINDINGS_2026-11-28.json and are paused, not resolved by navigation relocation.

## Forty source-specified module icons

All icons below are extracted from original UI/UX module persona rows, not invented substitutions. Use outline rendering, preserved aspect ratio and accessible text labels.

| Module | Source title | Icon | UI/UX line |
|---|---|---|---:|
| M01 | Patient registration and master identity | `Users` | 492 |
| M02 | Appointments and resource scheduling | `CalendarDays` | 507 |
| M03 | Triage emergency intake and queues | `Activity` | 521 |
| M04 | Encounters ADT and beds | `BedDouble` | 535 |
| M05 | Clinical notes and diagnoses | `FileText` | 551 |
| M06 | Observations and vitals | `HeartPulse` | 565 |
| M07 | Allergies intolerances and reconciliation | `ShieldAlert` | 579 |
| M08 | Medication prescribing and reconciliation | `Pill` | 593 |
| M09 | Medication administration | `ClipboardCheck` | 609 |
| M10 | Nursing care plans and handovers | `ClipboardList` | 623 |
| M11 | Laboratory specimens and results | `FlaskConical` | 637 |
| M12 | Imaging radiology and PACS | `ScanLine` | 655 |
| M13 | Pharmacy dispensing and inventory | `Package` | 671 |
| M14 | Surgery theatre anesthesia and recovery | `Scissors` | 687 |
| M15 | Blood bank and transfusion | `Droplet` | 702 |
| M16 | Referrals and care transitions | `ArrowRightLeft` | 717 |
| M17 | Specialty clinical packages | `Stethoscope` | 731 |
| M18 | Patient portal mobile and proxy access | `UserRound` | 768 |
| M19 | Charges invoices cashier and payments | `Receipt` | 786 |
| M20 | Insurance payer authorization and claims | `BadgeCheck` | 802 |
| M21 | Procurement and suppliers | `ShoppingCart` | 817 |
| M22 | General stores inventory | `Boxes` | 832 |
| M23 | Assets biomedical maintenance and facilities | `Wrench` | 846 |
| M24 | HR staffing and payroll | `BriefcaseBusiness` | 860 |
| M25 | Transport and ambulance | `Ambulance` | 875 |
| M26 | Catering and dietary orders | `Utensils` | 889 |
| M27 | Mortuary and decedent release | `Archive` | 902 |
| M28 | Hospital operations and BI | `ChartNoAxesCombined` | 916 |
| M29 | Facility department location and services | `Building2` | 930 |
| M30 | Terminology formularies and clinical rules | `BookOpen` | 943 |
| M31 | Forms templates documents and signatures | `Files` | 957 |
| M32 | Consent privacy and disclosure | `ShieldCheck` | 972 |
| M33 | Identity access and workforce privileges | `KeyRound` | 986 |
| M34 | Audit provenance and retention | `History` | 1002 |
| M35 | Interoperability and API developer product | `Plug` | 1016 |
| M36 | Devices analyzers and bedside gateways | `Monitor` | 1031 |
| M37 | Notifications communication and escalation | `Bell` | 1045 |
| M38 | Offline sync and ownership reconciliation | `RefreshCw` | 1058 |
| M39 | Tenant cell routing and fleet releases | `Network` | 1072 |
| M40 | Reliability backup recovery and telemetry | `Database` | 1086 |

## Exact canonical route binding inventory

The after column is the working catalog snapshot, not proof of final UI placement. Every route below must remain available through its authorised workspace.

| Screen | Before and working canonical destination | Binding |
|---|---|---|
| G-S01 | `/workforce/clinical/G-S01` | UNCHANGED |
| G-S02 | `/workforce/clinical/G-S02` | UNCHANGED |
| G-S03 | `/workforce/clinical/G-S03` | UNCHANGED |
| G-S04 | `/workforce/clinical/G-S04` | UNCHANGED |
| G-S05 | `/workforce/clinical/G-S05` | UNCHANGED |
| G-S06 | `/workforce/clinical/G-S06` | UNCHANGED |
| G-S07 | `/workforce/clinical/G-S07` | UNCHANGED |
| G-S08 | `/workforce/clinical/G-S08` | UNCHANGED |
| G-S09 | `/workforce/clinical/G-S09` | UNCHANGED |
| G-S10 | `/workforce/clinical/G-S10` | UNCHANGED |
| G-S11 | `/workforce/clinical/G-S11` | UNCHANGED |
| G-S12 | `/workforce/clinical/G-S12` | UNCHANGED |
| M01-S01 | `/workforce/clinical/M01-S01` | UNCHANGED |
| M01-S02 | `/workforce/clinical/M01-S02` | UNCHANGED |
| M01-S03 | `/workforce/clinical/M01-S03` | UNCHANGED |
| M01-S04 | `/workforce/clinical/M01-S04` | UNCHANGED |
| M01-S05 | `/workforce/clinical/M01-S05` | UNCHANGED |
| M01-S06 | `/workforce/clinical/M01-S06` | UNCHANGED |
| M02-S01 | `/workforce/clinical/M02-S01` | UNCHANGED |
| M02-S02 | `/workforce/clinical/M02-S02` | UNCHANGED |
| M02-S03 | `/workforce/clinical/M02-S03` | UNCHANGED |
| M02-S04 | `/workforce/clinical/M02-S04` | UNCHANGED |
| M02-S05 | `/workforce/clinical/M02-S05` | UNCHANGED |
| M03-S01 | `/workforce/clinical/M03-S01` | UNCHANGED |
| M03-S02 | `/workforce/clinical/M03-S02` | UNCHANGED |
| M03-S03 | `/workforce/clinical/M03-S03` | UNCHANGED |
| M03-S04 | `/workforce/clinical/M03-S04` | UNCHANGED |
| M03-S05 | `/workforce/clinical/M03-S05` | UNCHANGED |
| M16-S01 | `/workforce/clinical/M16-S01` | UNCHANGED |
| M16-S02 | `/workforce/clinical/M16-S02` | UNCHANGED |
| M16-S03 | `/workforce/clinical/M16-S03` | UNCHANGED |
| M16-S04 | `/workforce/clinical/M16-S04` | UNCHANGED |
| M16-S05 | `/workforce/clinical/M16-S05` | UNCHANGED |
| M18-S01 | `/portal/patient?screen=M18-S01` | UNCHANGED |
| M18-S02 | `/portal/patient?screen=M18-S02` | UNCHANGED |
| M18-S03 | `/portal/patient?screen=M18-S03` | UNCHANGED |
| M18-S04 | `/portal/patient?screen=M18-S04` | UNCHANGED |
| M18-S05 | `/portal/patient?screen=M18-S05` | UNCHANGED |
| M18-S06 | `/portal/patient?screen=M18-S06` | UNCHANGED |
| M18-S07 | `/workforce/clinical/M18-S07` | UNCHANGED |
| M18-S08 | `/portal/patient?screen=M18-S08` | UNCHANGED |
| M18-S09 | `/portal/patient?screen=M18-S09` | UNCHANGED |
| M04-S01 | `/workforce/clinical/M04-S01` | UNCHANGED |
| M04-S02 | `/workforce/clinical/M04-S02` | UNCHANGED |
| M04-S03 | `/workforce/clinical/M04-S03` | UNCHANGED |
| M04-S04 | `/workforce/clinical/M04-S04` | UNCHANGED |
| M04-S05 | `/workforce/clinical/M04-S05` | UNCHANGED |
| M04-S06 | `/workforce/clinical/M04-S06` | UNCHANGED |
| M04-S07 | `/workforce/clinical/M04-S07` | UNCHANGED |
| M05-S01 | `/workforce/clinical/M05-S01` | UNCHANGED |
| M05-S02 | `/workforce/clinical/M05-S02` | UNCHANGED |
| M05-S03 | `/workforce/clinical/M05-S03` | UNCHANGED |
| M05-S04 | `/workforce/clinical/M05-S04` | UNCHANGED |
| M05-S05 | `/workforce/clinical/M05-S05` | UNCHANGED |
| M06-S01 | `/workforce/clinical/M06-S01` | UNCHANGED |
| M06-S02 | `/workforce/clinical/M06-S02` | UNCHANGED |
| M06-S03 | `/workforce/clinical/M06-S03` | UNCHANGED |
| M06-S04 | `/workforce/clinical/M06-S04` | UNCHANGED |
| M06-S05 | `/workforce/clinical/M06-S05` | UNCHANGED |
| M07-S01 | `/workforce/clinical/M07-S01` | UNCHANGED |
| M07-S02 | `/workforce/clinical/M07-S02` | UNCHANGED |
| M07-S03 | `/workforce/clinical/M07-S03` | UNCHANGED |
| M07-S04 | `/workforce/clinical/M07-S04` | UNCHANGED |
| M07-S05 | `/workforce/clinical/M07-S05` | UNCHANGED |
| M08-S01 | `/workforce/clinical/M08-S01` | UNCHANGED |
| M08-S02 | `/workforce/clinical/M08-S02` | UNCHANGED |
| M08-S03 | `/workforce/clinical/M08-S03` | UNCHANGED |
| M08-S04 | `/workforce/clinical/M08-S04` | UNCHANGED |
| M08-S05 | `/workforce/clinical/M08-S05` | UNCHANGED |
| M08-S06 | `/workforce/clinical/M08-S06` | UNCHANGED |
| M08-S07 | `/workforce/clinical/M08-S07` | UNCHANGED |
| M09-S01 | `/workforce/clinical/M09-S01` | UNCHANGED |
| M09-S02 | `/workforce/clinical/M09-S02` | UNCHANGED |
| M09-S03 | `/workforce/clinical/M09-S03` | UNCHANGED |
| M09-S04 | `/workforce/clinical/M09-S04` | UNCHANGED |
| M09-S05 | `/workforce/clinical/M09-S05` | UNCHANGED |
| M10-S01 | `/workforce/clinical/M10-S01` | UNCHANGED |
| M10-S02 | `/workforce/clinical/M10-S02` | UNCHANGED |
| M10-S03 | `/workforce/clinical/M10-S03` | UNCHANGED |
| M10-S04 | `/workforce/clinical/M10-S04` | UNCHANGED |
| M10-S05 | `/workforce/clinical/M10-S05` | UNCHANGED |
| M14-S01 | `/workforce/clinical/M14-S01` | UNCHANGED |
| M14-S02 | `/workforce/clinical/M14-S02` | UNCHANGED |
| M14-S03 | `/workforce/clinical/M14-S03` | UNCHANGED |
| M14-S04 | `/workforce/clinical/M14-S04` | UNCHANGED |
| M14-S05 | `/workforce/clinical/M14-S05` | UNCHANGED |
| M14-S06 | `/workforce/clinical/M14-S06` | UNCHANGED |
| M17-S01 | `/workforce/specialties/M17-S01` | UNCHANGED |
| M17-S02 | `/workforce/specialties/M17-S02` | UNCHANGED |
| M17-S03 | `/workforce/specialties/M17-S03` | UNCHANGED |
| M17-S04 | `/workforce/specialties/M17-S04` | UNCHANGED |
| M17-P01-S01 | `/workforce/clinical/M17-P01-S01` | UNCHANGED |
| M17-P01-S02 | `/workforce/clinical/M17-P01-S02` | UNCHANGED |
| M17-P01-S03 | `/workforce/clinical/M17-P01-S03` | UNCHANGED |
| M17-P02-S01 | `/workforce/clinical/M17-P02-S01` | UNCHANGED |
| M17-P02-S02 | `/workforce/clinical/M17-P02-S02` | UNCHANGED |
| M17-P02-S03 | `/workforce/clinical/M17-P02-S03` | UNCHANGED |
| M17-P03-S01 | `/workforce/clinical/M17-P03-S01` | UNCHANGED |
| M17-P03-S02 | `/workforce/clinical/M17-P03-S02` | UNCHANGED |
| M17-P03-S03 | `/workforce/clinical/M17-P03-S03` | UNCHANGED |
| M17-P04-S01 | `/workforce/clinical/M17-P04-S01` | UNCHANGED |
| M17-P04-S02 | `/workforce/clinical/M17-P04-S02` | UNCHANGED |
| M17-P04-S03 | `/workforce/clinical/M17-P04-S03` | UNCHANGED |
| M17-P05-S01 | `/workforce/clinical/M17-P05-S01` | UNCHANGED |
| M17-P05-S02 | `/workforce/clinical/M17-P05-S02` | UNCHANGED |
| M17-P05-S03 | `/workforce/clinical/M17-P05-S03` | UNCHANGED |
| M17-P06-S01 | `/workforce/clinical/M17-P06-S01` | UNCHANGED |
| M17-P06-S02 | `/workforce/clinical/M17-P06-S02` | UNCHANGED |
| M17-P06-S03 | `/workforce/clinical/M17-P06-S03` | UNCHANGED |
| M17-P07-S01 | `/workforce/clinical/M17-P07-S01` | UNCHANGED |
| M17-P07-S02 | `/workforce/clinical/M17-P07-S02` | UNCHANGED |
| M17-P07-S03 | `/workforce/clinical/M17-P07-S03` | UNCHANGED |
| M17-P08-S01 | `/workforce/clinical/M17-P08-S01` | UNCHANGED |
| M17-P08-S02 | `/workforce/clinical/M17-P08-S02` | UNCHANGED |
| M17-P08-S03 | `/workforce/clinical/M17-P08-S03` | UNCHANGED |
| M11-S01 | `/workforce/clinical/M11-S01` | UNCHANGED |
| M11-S02 | `/workforce/clinical/M11-S02` | UNCHANGED |
| M11-S03 | `/workforce/clinical/M11-S03` | UNCHANGED |
| M11-S04 | `/workforce/clinical/M11-S04` | UNCHANGED |
| M11-S05 | `/workforce/clinical/M11-S05` | UNCHANGED |
| M11-S06 | `/workforce/clinical/M11-S06` | UNCHANGED |
| M11-S07 | `/workforce/clinical/M11-S07` | UNCHANGED |
| M11-S08 | `/workforce/clinical/M11-S08` | UNCHANGED |
| M11-S09 | `/workforce/clinical/M11-S09` | UNCHANGED |
| M12-S01 | `/workforce/clinical/M12-S01` | UNCHANGED |
| M12-S02 | `/workforce/clinical/M12-S02` | UNCHANGED |
| M12-S03 | `/workforce/clinical/M12-S03` | UNCHANGED |
| M12-S04 | `/workforce/clinical/M12-S04` | UNCHANGED |
| M12-S05 | `/workforce/clinical/M12-S05` | UNCHANGED |
| M12-S06 | `/workforce/clinical/M12-S06` | UNCHANGED |
| M12-S07 | `/workforce/clinical/M12-S07` | UNCHANGED |
| M13-S01 | `/workforce/clinical/M13-S01` | UNCHANGED |
| M13-S02 | `/workforce/clinical/M13-S02` | UNCHANGED |
| M13-S03 | `/workforce/clinical/M13-S03` | UNCHANGED |
| M13-S04 | `/workforce/clinical/M13-S04` | UNCHANGED |
| M13-S05 | `/workforce/clinical/M13-S05` | UNCHANGED |
| M13-S06 | `/workforce/clinical/M13-S06` | UNCHANGED |
| M13-S07 | `/workforce/clinical/M13-S07` | UNCHANGED |
| M15-S01 | `/workforce/blood-bank/M15-S01` | UNCHANGED |
| M15-S02 | `/workforce/blood-bank/M15-S02` | UNCHANGED |
| M15-S03 | `/workforce/blood-bank/M15-S03` | UNCHANGED |
| M15-S04 | `/workforce/blood-bank/M15-S04` | UNCHANGED |
| M15-S05 | `/workforce/blood-bank/M15-S05` | UNCHANGED |
| M15-S06 | `/workforce/blood-bank/M15-S06` | UNCHANGED |
| M36-S01 | `/workforce/devices/M36-S01` | UNCHANGED |
| M36-S02 | `/workforce/devices/M36-S02` | UNCHANGED |
| M36-S03 | `/workforce/devices/M36-S03` | UNCHANGED |
| M36-S04 | `/workforce/devices/M36-S04` | UNCHANGED |
| M36-S05 | `/workforce/devices/M36-S05` | UNCHANGED |
| M21-S01 | `/workforce/clinical/M21-S01` | UNCHANGED |
| M21-S02 | `/workforce/clinical/M21-S02` | UNCHANGED |
| M21-S03 | `/workforce/clinical/M21-S03` | UNCHANGED |
| M21-S04 | `/workforce/clinical/M21-S04` | UNCHANGED |
| M21-S05 | `/workforce/clinical/M21-S05` | UNCHANGED |
| M21-S06 | `/workforce/clinical/M21-S06` | UNCHANGED |
| M22-S01 | `/workforce/clinical/M22-S01` | UNCHANGED |
| M22-S02 | `/workforce/clinical/M22-S02` | UNCHANGED |
| M22-S03 | `/workforce/clinical/M22-S03` | UNCHANGED |
| M22-S04 | `/workforce/clinical/M22-S04` | UNCHANGED |
| M22-S05 | `/workforce/clinical/M22-S05` | UNCHANGED |
| M23-S01 | `/workforce/clinical/M23-S01` | UNCHANGED |
| M23-S02 | `/workforce/clinical/M23-S02` | UNCHANGED |
| M23-S03 | `/workforce/clinical/M23-S03` | UNCHANGED |
| M23-S04 | `/workforce/clinical/M23-S04` | UNCHANGED |
| M23-S05 | `/workforce/clinical/M23-S05` | UNCHANGED |
| M25-S01 | `/workforce/clinical/M25-S01` | UNCHANGED |
| M25-S02 | `/workforce/clinical/M25-S02` | UNCHANGED |
| M25-S03 | `/workforce/clinical/M25-S03` | UNCHANGED |
| M25-S04 | `/workforce/clinical/M25-S04` | UNCHANGED |
| M25-S05 | `/workforce/clinical/M25-S05` | UNCHANGED |
| M26-S01 | `/workforce/clinical/M26-S01` | UNCHANGED |
| M26-S02 | `/workforce/clinical/M26-S02` | UNCHANGED |
| M26-S03 | `/workforce/clinical/M26-S03` | UNCHANGED |
| M26-S04 | `/workforce/clinical/M26-S04` | UNCHANGED |
| M27-S01 | `/workforce/clinical/M27-S01` | UNCHANGED |
| M27-S02 | `/workforce/clinical/M27-S02` | UNCHANGED |
| M27-S03 | `/workforce/clinical/M27-S03` | UNCHANGED |
| M27-S04 | `/workforce/clinical/M27-S04` | UNCHANGED |
| M27-S05 | `/workforce/clinical/M27-S05` | UNCHANGED |
| M37-S01 | `/workforce/clinical/M37-S01` | UNCHANGED |
| M37-S02 | `/workforce/clinical/M37-S02` | UNCHANGED |
| M37-S03 | `/workforce/clinical/M37-S03` | UNCHANGED |
| M37-S04 | `/workforce/clinical/M37-S04` | UNCHANGED |
| M19-S01 | `/workforce/revenue/billing?screen=M19-S01` | UNCHANGED |
| M19-S02 | `/workforce/revenue/billing?screen=M19-S02` | UNCHANGED |
| M19-S03 | `/workforce/revenue/billing?screen=M19-S03` | UNCHANGED |
| M19-S04 | `/workforce/revenue/billing?screen=M19-S04` | UNCHANGED |
| M19-S05 | `/workforce/revenue/billing?screen=M19-S05` | UNCHANGED |
| M19-S06 | `/workforce/revenue/billing?screen=M19-S06` | UNCHANGED |
| M19-S07 | `/workforce/revenue/billing?screen=M19-S07` | UNCHANGED |
| M20-S01 | `/workforce/insurance/M20-S01` | UNCHANGED |
| M20-S02 | `/workforce/insurance/M20-S02` | UNCHANGED |
| M20-S03 | `/workforce/insurance/M20-S03` | UNCHANGED |
| M20-S04 | `/workforce/insurance/M20-S04` | UNCHANGED |
| M20-S05 | `/workforce/insurance/M20-S05` | UNCHANGED |
| M20-S06 | `/workforce/insurance/M20-S06` | UNCHANGED |
| M24-S01 | `/workforce/clinical/M24-S01` | UNCHANGED |
| M24-S02 | `/workforce/clinical/M24-S02` | UNCHANGED |
| M24-S03 | `/workforce/clinical/M24-S03` | UNCHANGED |
| M24-S04 | `/workforce/clinical/M24-S04` | UNCHANGED |
| M24-S05 | `/workforce/clinical/M24-S05` | UNCHANGED |
| M24-S06 | `/workforce/clinical/M24-S06` | UNCHANGED |
| M33-S01 | `/workforce/access-admin/M33-S01` | UNCHANGED |
| M33-S02 | `/workforce/access-admin/M33-S02` | UNCHANGED |
| M33-S03 | `/workforce/access-admin/M33-S03` | UNCHANGED |
| M33-S04 | `/workforce/access-admin/M33-S04` | UNCHANGED |
| M33-S05 | `/workforce/access-admin/M33-S05` | UNCHANGED |
| M33-S06 | `/workforce/access-admin/M33-S06` | UNCHANGED |
| M33-S07 | `/workforce/access-admin/M33-S07` | UNCHANGED |
| M28-S01 | `/workforce/clinical/M28-S01` | UNCHANGED |
| M28-S02 | `/workforce/clinical/M28-S02` | UNCHANGED |
| M28-S03 | `/workforce/clinical/M28-S03` | UNCHANGED |
| M28-S04 | `/workforce/clinical/M28-S04` | UNCHANGED |
| M28-S05 | `/workforce/clinical/M28-S05` | UNCHANGED |
| M29-S01 | `/workforce/clinical/M29-S01` | UNCHANGED |
| M29-S02 | `/workforce/clinical/M29-S02` | UNCHANGED |
| M29-S03 | `/workforce/clinical/M29-S03` | UNCHANGED |
| M29-S04 | `/workforce/clinical/M29-S04` | UNCHANGED |
| M30-S01 | `/workforce/clinical/M30-S01` | UNCHANGED |
| M30-S02 | `/workforce/clinical/M30-S02` | UNCHANGED |
| M30-S03 | `/workforce/clinical/M30-S03` | UNCHANGED |
| M30-S04 | `/workforce/clinical/M30-S04` | UNCHANGED |
| M30-S05 | `/workforce/clinical/M30-S05` | UNCHANGED |
| M31-S01 | `/workforce/clinical/M31-S01` | UNCHANGED |
| M31-S02 | `/workforce/clinical/M31-S02` | UNCHANGED |
| M31-S03 | `/workforce/clinical/M31-S03` | UNCHANGED |
| M31-S04 | `/workforce/clinical/M31-S04` | UNCHANGED |
| M31-S05 | `/workforce/clinical/M31-S05` | UNCHANGED |
| M31-S06 | `/workforce/clinical/M31-S06` | UNCHANGED |
| M32-S01 | `/workforce/clinical/M32-S01` | UNCHANGED |
| M32-S02 | `/workforce/clinical/M32-S02` | UNCHANGED |
| M32-S03 | `/workforce/clinical/M32-S03` | UNCHANGED |
| M32-S04 | `/workforce/clinical/M32-S04` | UNCHANGED |
| M32-S05 | `/workforce/clinical/M32-S05` | UNCHANGED |
| M34-S01 | `/workforce/clinical/M34-S01` | UNCHANGED |
| M34-S02 | `/workforce/clinical/M34-S02` | UNCHANGED |
| M34-S03 | `/workforce/clinical/M34-S03` | UNCHANGED |
| M34-S04 | `/workforce/clinical/M34-S04` | UNCHANGED |
| M34-S05 | `/workforce/clinical/M34-S05` | UNCHANGED |
| M35-S01 | `/workforce/clinical/M35-S01` | UNCHANGED |
| M35-S02 | `/workforce/clinical/M35-S02` | UNCHANGED |
| M35-S03 | `/workforce/clinical/M35-S03` | UNCHANGED |
| M35-S04 | `/workforce/clinical/M35-S04` | UNCHANGED |
| M35-S05 | `/workforce/clinical/M35-S05` | UNCHANGED |
| M35-S06 | `/workforce/clinical/M35-S06` | UNCHANGED |
| M38-S01 | `/workforce/offline/status` | UNCHANGED |
| M38-S02 | `/workforce/offline/queue` | UNCHANGED |
| M38-S03 | `/workforce/offline/conflicts` | UNCHANGED |
| M38-S04 | `/workforce/offline/transfers` | UNCHANGED |
| M38-S05 | `/workforce/offline/history` | UNCHANGED |
| M39-S01 | `/workforce/fleet/fleet` | UNCHANGED |
| M39-S02 | `/workforce/fleet/provisioning` | UNCHANGED |
| M39-S03 | `/workforce/fleet/qualification` | UNCHANGED |
| M39-S04 | `/workforce/fleet/releases` | UNCHANGED |
| M39-S05 | `/workforce/fleet/migration` | UNCHANGED |
| M40-S01 | `/workforce/reliability/health` | UNCHANGED |
| M40-S02 | `/workforce/reliability/incidents` | UNCHANGED |
| M40-S03 | `/workforce/reliability/backups` | UNCHANGED |
| M40-S04 | `/workforce/reliability/recovery` | UNCHANGED |
| M40-S05 | `/workforce/reliability/validation` | UNCHANGED |
| M40-S06 | `/workforce/reliability/telemetry` | UNCHANGED |

## Required before/after verification

- Compare the same 261 catalog destinations and 40 module choices after root completes placement; identify actual current-area links rather than assuming left-rail counts should remain equal.
- Render each authorised role/work area in EN/FR at320/768/1024/1440; click its task tabs, keyboard through controls, test deep-link reload and Back/Forward.
- Verify clinical record handoffs and denied/outage states with controlled fixtures, then existing authorised synthetic API/database integration. No real patient writes are requested by this plan.
- Publish exact head/test evidence. No production, hospital, clinical or device qualification is established by this document.

## Approved M06 P1 context-binding batch (before implementation)

Limit changes to ObservationCapture.tsx and ObservationLifecycle.tsx plus focused tests. Bind loaded revision to exact selected patient/encounter; invalidate revision, values and displayed rows on context changes or authority denial. Reject late summary/list/lineage responses by request epoch and scope. Lock pending controls and synchronously block double commands. Preserve every existing command, transition, endpoint, label and action; no clinical thresholds or approval changes. Verify controlled real React negative cases for changed patient, pending edits, delayed reads and401/403. This is engineering verification only; no live clinical writes or production acceptance.

## Final native task-navigation audit (read-only source findings)

All40 modules were classified against their actual canonical renderer and authored navigation arrays. This is source equivalence evidence, not proof that all role-specific live tasks were clicked. Only suppress the generic menu where the retained native menu provides complete coverage. Preserve every native extra link and every clinical/action control.

| Module | Native coverage | Decision / evidence |
|---|---|---|
| M01 | Registry S02/S04/S05/S06 only | Keep generic; S01/S03 not in native menu. |
| M02 | S01–S05 full | SchedulingWorkbench.tsx:371 full screens.map. |
| M03 | No complete module menu | Keep generic. |
| M04 | BedBoard menu appears only on S04/S05 | Keep generic across all seven renderers. |
| M05 | Loaded-context next/back links only | Keep generic. |
| M06 | Back links, separate capture/lifecycle panes | Keep generic. |
| M07 | S01–S05 full | AllergyWorkbench.tsx:184 SCREENS. |
| M08 | S01–S07 full | MedicationWorkbench.tsx:148 SCREENS. |
| M09 | S01–S05 full | DoseAdministrationWorkbench.tsx:80 SCREENS; duplicate confirmed by coordinator browser. |
| M10 | S01–S05 full | NursingWorkbench workflow bar; existing suppression retained. |
| M11 | Conditional order/specimen/result next/back links | Keep generic nine-task coverage. |
| M12 | No complete module menu | Keep generic. |
| M13 | Conditional queue/review/handover/stock links | Keep generic seven-task coverage. |
| M14 | No complete module menu | Keep generic. |
| M15 | S01–S06 full | BloodBankWorkbench.tsx:166 screens. |
| M16 | S01–S05 full | ReferralWorkbench.tsx:204 screens. |
| M17 | Main S01–S04 only, excludes24 package screens | Keep generic28-task coverage. |
| M18 | Eight patient tabs conditionally mounted; staff S07 separate | Keep generic; not complete equivalent workforce navigation. |
| M19 | S01–S07 plus existing setup | BillingWorkbench.tsx:70; existing suppression retained. |
| M20 | S01–S06 full | InsuranceWorkbench.tsx:212; root corrected existing links to primary /workforce/insurance/<id>, preserving all six and removing debug IDs from labels. |
| M21 | Operations back link only | Keep generic. |
| M22 | Operations back link only | Keep generic. |
| M23 | Operations back link only | Keep generic. |
| M24 | S01–S06 full | hr/ui.tsx:64; links already canonical and retained unchanged. |
| M25 | Operations back link only | Keep generic. |
| M26 | S01–S04 full | nutrition/ui.tsx:66; links already canonical and retained unchanged. |
| M27 | Back to mortuary directory/operations only | Keep generic. |
| M28 | S01–S05 full | analytics/ui.tsx:59; existing suppression retained. |
| M29 | Frame/operations back links only | Keep generic. |
| M30 | S01–S05 full | content/ui.tsx:61; rendered href now catalog-resolved by NAV.id; legacy href retained only for active slug/fallback. |
| M31 | Template/operations back links only | Keep generic. |
| M32 | S01–S05 full | PrivacyWorkbench.tsx:192 screens. |
| M33 | Five screens use full7 menu, but GrantAdmin S03/S05 use only2 | Keep generic module-wide; otherwise five destinations disappear on those two views. |
| M34 | S01–S05 full | AuditWorkbench.tsx:249 screens. |
| M35 | S01–S06 full | IntegrationWorkbench.tsx:153 screens. |
| M36 | S01–S05 full | M36Workbench.tsx:357 plus lib/m36/screens.ts. |
| M37 | S01–S04 full | NotificationWorkbench.tsx:154 screens. |
| M38 | S01–S05 full | offline/ui.tsx:59 NAV. |
| M39 | Five canonical tasks plus existing S06 | fleet/ui.tsx:60 NAV; preserve extra existing configuration link. |
| M40 | Six canonical tasks plus existing S07 | reliability/ui.tsx:61 NAV; preserve extra existing posture link. |

Final link-repair command: `node --test tests/m24_hr_frontend.test.mjs tests/m26_nutrition_frontend.test.mjs tests/m30_content_frontend.test.mjs tests/m20_insurance_web.test.mjs` —35 passed,0 failed,0 skipped. Existing NAV arrays, active-state logic and fallback destinations are preserved; only M30 rendered hrefs now bind to the existing catalog; M24/M26 already-canonical links remain unchanged. No Next build or live API write was performed by this repair worker. Final publisher and clicked role journeys remain coordinator-owned.
