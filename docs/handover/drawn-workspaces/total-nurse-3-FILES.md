# total-nurse-3: nurse pages 2 to 6 from 3-nurse.html (13 Dec 2026)

Base: d1d320cb2. Copy on top of `total-nurse/`, then `total-nurse-2/`, then these files (whole files, same repo paths).
Shared files carry their changes in `<total-nurse-3>` blocks only.

## Copy-in order
1. `apps/web/lib/nursing/carry-out.mjs`, `carry-out.d.mts` (new: pure rules, NEWS2 via lib/triage-news.mjs)
2. `apps/web/components/nursing/nurse-carry-out.module.css` (new)
3. `apps/web/components/nursing/NurseVitalsRecord.tsx`, `NurseDoctorOrders.tsx`, `NurseSamples.tsx`, `NurseTriageAgain.tsx`, `NurseWriteHandover.tsx` (new)
4. `apps/web/components/nursing/NurseTriage.tsx` (total-nurse version + `<total-nurse-3>` blocks: Triage again enabled, `again` prop for M03-S04)
5. `apps/web/components/nursing/NursingWorkbench.tsx` (total-nurse version + `<total-nurse-3>` blocks: drawnOnly Write handover opens the full page)
6. `apps/web/components/dashboards/nurse/NurseDashboard.tsx` (total-nurse-2 version + `<total-nurse-3>` blocks: vitals Record opens the form; R06 orders and samples views are the drawn pages)
7. `apps/web/app/workforce/clinical/[screenId]/page.tsx` (total-nurse-2 version + `<total-nurse-3>` blocks: imports and R06 routes M06-S01, M08-S05, M11-S03, M03-S04)
8. `registers/acceptance/modules/{nursing-care,observations-and-vitals,laboratory,triage-and-emergency-intake}.json` (one implementationProgress line each; the triage one is the total-nurse version plus the line)
9. `tests/nurse_total_replacement_3.test.mjs` (new)

`_inv/` holds the drawing captures used for parity (not for the repo).

## Status per page
| # | Page | Status | Component | Route for R06 |
|---|------|--------|-----------|---------------|
| 1 | Vital signs: Record vital signs, NEWS2 and alert limits | DONE | NurseVitalsRecord | M06-S01 and dashboard `?view=vitals` row Record |
| 2 | Doctor's orders: carry out | DONE | NurseDoctorOrders | M08-S05 and dashboard `?view=orders` |
| 3 | Samples: collect and label | DONE | NurseSamples | M11-S03 and dashboard `?view=samples` |
| 4 | Triage again (M03-S04 reassessment), Save new triage | DONE | NurseTriageAgain (inside NurseTriage) | M03-S04, and Triage again on a triaged row |
| 5 | Write handover (full page, replaces the side panel) | DONE | NurseWriteHandover (inside NursingWorkbench drawnOnly) | M10-S04 > Write handover |

Old UI kept for other roles only: ObservationCapture, MedicationWorkbench, LabWorkbench, TriageCommandPanel/TabbedScreenStack, the handover DetailPanel.

## Nothing extra shown
Each page renders the drawn head, cards, fields, buttons, list columns, chips and charts only. The few additions are safety fields listed in CONFLICTS. Controls with no backend are shown as drawn but disabled, with the reason for screen readers (see Missing backends).

## CSS copied
From the drawing's `<NFL>` and `hoForm()` markup: the triage card classes are reused as-is (`nurse-triage.module.css`, total-nurse). New `nurse-carry-out.module.css`: `.check` (tick rows), `.readback`, `.hoBar`, `.hoGrid`, `.hoCard` (h2 with rule), `.ho3`, `.hoSbar`, `.hoArea`, `.hoTop`, `.hoWho`, `.hoInclude`, `.hoLevel`, `.hoNote`, `.acts`, `.quiet`, `.alert`, `.news`, `.sr`, `.h2`, `.rowActs`, phone rules. 1px borders, no shadows, gradients or glow; 44px desktop and 48px phone controls.

## Tokens
No new tokens. Only existing ones from `apps/web/app/globals.css` (`--ds-*`, `--drawn-*`, `--border-soft` and the existing text, surface and state tokens). No raw colour (checked by the test).

## CONFLICTS (AGENTS.md section 5 and 6 only)
- Vitals: "SpO2 taken on" (room air or oxygen) and "Consciousness (AVPU)" added: NEWS2 cannot be scored without them (section 5, automatic safety checks stay on). NEWS2 urgent or emergency shows the one `CriticalAlert` (section 6). SpO2 scale 2 not offered.
- Vitals: the drawing's own "Outside normal range" limits are not copied as a second limit set; the line lists the signs that score NEWS2 points (lib/triage-news, one source of thresholds).
- Samples: "Label number (scan or type it)" and "Tube used" fields added: the laboratory refuses a collection without the label read-back and container (section 5, sample identity). The read-back is never pre-filled.
- Repeat triage: "SpO2 taken on" kept as on the first triage (same reason as vitals).
- Write handover: Background and Assessment are required (marked *) because the M10 handover service needs all four SBAR parts; the drawing marks only Situation and What to do.
- Write handover: nothing is handed over until the receiver accepts (existing M10 rule kept).

## Missing backends (control shown, disabled, reason for screen readers)
- Doctor's orders: chip "Repeats hourly" (no repeat schedule in M10/M08); "Ward orders" card (no ward-order list); "Cannot do" on a medication row (recorded in the medication round, Give dose hands over).
- Samples: "Comment" (no collection comment field in M11); "Print dispatch list" (no dispatch sheet).
- Repeat triage: "Send to" (a reassessment does not move the patient).
- Write handover: "Save draft" keeps the draft on screen only (the drawing's own behaviour; no server draft).
- A signed triage takes no new triage observations, so repeat-triage readings travel in the REASSESSMENT_DOCUMENTED text.

## Tests and checks (overlay of d1d320cb2 + total-nurse + total-nurse-2 + these files, outside D:\Medicuria)
- `tsc --noEmit -p apps/web/tsconfig.json`: 0 errors.
- `tests/nurse_total_replacement_3.test.mjs`: 10/10 pass.
- `node --test` on nurse_*, m06_*, m10_*, m11_*, m03_*, kit_accessibility, unified_workspace_* (non-browser): 283 tests, 279 pass, 3 fail, all environmental in the overlay: m11_lab_web and unified_workspace pharmacy bar regexes fail on CRLF line endings from the Windows git archive; m06_synthetic_alert_clients needs deploy/synthetic/compose.e2e.yaml (not in overlay). Browser and PostgreSQL tests (*.browser.mjs, *_pg.mjs, harness) need a running stack and were not run.
- `tools/verify_module_acceptance.py`: no errors. `tools/check_hardcoded_settings.py`: nothing reported for the new or changed web files (other failures are services/ files absent from the overlay).

## Not yet proven
Signed-in browser run against the real API and PostgreSQL; save and reload; retry after a lost reply; wrong role and facility refused; French and phone screenshots of the built pages (no build was allowed). Drawing captures for comparison are in `_inv/`.
