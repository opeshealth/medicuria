# Clinical workspace repair, 8 December 2026

The inspected baseline is b30197f09737e276abe3faae5ba3eb013f9c3ac4. This change reuses the existing visit chart, domain workbenches, authorization checks and hospital-owned clinical contracts. It is a draft engineering repair for the standalone MEDICURIA application.

## Findings and changes

| Reproduced or source-confirmed failure | Implemented change | Evidence environment |
|---|---|---|
| The doctor could call a person but a confirmed start only refreshed the queue. The name was plain text, the row offered five chart shortcuts, and the frontend discarded the visit identifier. | A clickable patient, one next action, a secondary queue menu and a status filter. A confirmed start opens the authorized chart for the corresponding patient and visit. An ambiguous visit requires selection. Triage details travel to the chart. | Baseline and repaired React in Chromium with synthetic responses. English desktop and French mobile. Called, no answer, recall, stale start, start and resume exercised. |
| Charts and editors were hard to reach from the queue. The prescription editor could omit the selected patient's name. | Clinical actions move to the visit. The note, prescription and lab order editors receive the active record context. | A synthetic note draft, saved History section and readback. The lab request included the selected test, patient and visit. The prescription editor showed the patient and selected training medicine. |
| Selecting a different bed left the previous patient's unsaved observations on the nursing form. Numeric-only handling conflicted with categorical consciousness observations. | Bind capture to the selected encounter, clear old inputs on a change, submit the correct observation type and reuse uncertain commands on retry. | Two-bed browser regression. Eighteen commands targeted the selected encounter. The lost-receipt test checked the command identifier and expected revision. |
| Bench and critical-result shortcuts could open generic worklists. Switching specimens could preserve result-entry drafts. | Carry the selected work item to the correct destination and clear drafts when a different specimen is opened. | Real React with two synthetic specimens, including opening the second specimen and the selected critical notification. |
| A pharmacy queue row could lose the selected prescription. Selecting an order for a patient with several prescriptions could open an empty screen. | Preserve the selected order and matching dispense. Retrieve the latest dispense under the same facility and cell scope. Record the intended disclosure audit for named queue items. | Two prescriptions for one patient in Chromium. Java 25 and PostgreSQL 18.6 verified scoped records and disclosure audit. |
| Missing-status lab values and amended originals could appear as current verified results. Unavailable or unread detail responses could display as waiting for results or not dispensed. Patient-wide sources appeared inside a visit chart. | Show current verified laboratory results. Distinguish successful empty reads, unavailable reads and unloaded details. Label encounter matches, other visits, unknown links and patient-wide sections using the data the source actually supplies. | Chromium exercised missing, entered, amended and verified statuses, service failures, two visits, missing visit links and another patient. |
| The shared sidebar expanded its active task group and duplicated its navigation depth. | Keep a flat role rail. Render permitted task pages in the main content. Worklist status filters remain within their own page. A small frosted treatment applies to header and navigation with solid fallbacks. | Shell rendering across 169 multipage group entries and 42 configured area-to-role mappings. Chromium clicked referral follow-up and checked mobile page width and forced-colour fallback. |
| The notification bell could not open an individual message, could treat a failed acknowledgement as success, and could fall back to the operations queue. | Link the bell and personal inbox to an exact scoped notification. Confirm acknowledgement at the service, refresh both surfaces, handle missing items, and keep clinical review in its owning workflow. | Chromium detail click, reload, refused acknowledgement and unavailable item. 37 Java notification tests ran on PostgreSQL 18.6 with zero skips, including personal inbox and scoped detail. |
| Canonical document templates lost field groups. The unified catalogue also counted groups as fields in one path. | Compare all 18 canonical templates to prior source, restore 105 field placements across 12, and correct the displayed count and French-title handling. The specimen label regains collection and label fields. | All 18 canonical group checks passed. Specimen-label Chromium before/after and nine unification/French checks. Printing actual issued clinical documents remains a separate gate. |

## Commands and current boundaries

Run the web checks from the repository root. The browser programs accept CHROME_PATH and PLAYWRIGHT_CORE_PATH.

```sh
npm ci
npm run build
npm run lint --workspace=apps/web
node --test tests/clinical_handoff_regressions.test.mjs tests/m11_lab_workspace_navigation.test.mjs tests/m13_pharmacy_workspace.test.mjs tests/ops_proxy_route_execution.test.mjs
node tests/m03_consultation_missed_call.browser.mjs
node tests/consultation_chart_result_visibility.browser.mjs
node --test tests/hospital_documents_contract.test.mjs tests/print_bound_sources.test.mjs tests/m13_pharmacy_prints.test.mjs
python3 tools/verify_spec_extraction.py
python3 tools/verify_module_acceptance.py
```

The focused handoff/BFF group passed 24 of 24. The final production web build and TypeScript check passed. The notification integration suites were NotificationInboxPgTest and NotificationDeliveryPgTest. The pharmacy integration method was PharmacyPgIntegrationTest#queueReturnsTheMatchingDispenseIdentifierAndStatus. These ran against synthetic PostgreSQL datasets with restricted roles.

The combined 31-test document/print group improved from 27 to 28 passing. Two broader catalogue assertions still disagree with the present manifest and field metadata. The scheduling proxy test still expects a slot route to be disallowed. Earlier dashboard and shell source/markup assertions also fail on the original checkout. Three existing browser suites for note persistence, lab navigation and pharmacy navigation timed out on the original checkout and this repair. Preserve those failures for reconciliation. Passing focused tests do not grant independent clinical acceptance.

The installed hospital identity provider, deployed bundle, sender-to-receiver services, hospital forms, laboratory ranges, formulary, printer and physical handover were not exercised together. Complete a full signed prescription through dispense/handover, a released and amended lab report with clinician review, and signed clinical document issuance on an authorized synthetic deployment. Some queue tickets arrive without an encounter association. The immediate UI fix requires explicit selection in this case. A durable association across a later session depends on the queue/encounter domain owners. Acknowledging a message does not sign a result review. Worklist read limits and source scope still govern what each viewer can see.
