# Quality and release

## 1. Done means tested

A piece of work is done only when all of these were run and passed:

- a signed-in browser, the real API and PostgreSQL (not a mock, a generated specification or a hardcoded status);
- save and reload show the saved data;
- a retry after a lost reply makes no duplicate;
- the wrong job or the wrong facility is refused;
- queues update correctly;
- English and French;
- desktop and phone widths.

UI work also needs screenshots and accessibility evidence (see [03-ui.md](03-ui.md)). The report names the commit, the changed endpoints and screens, the exact test results and what is still not proven.

A merge, a passing CI run or a page that renders is **not** acceptance, and never clinical, legal or production approval.

## 2. Order of work

One workflow at a time, each through the same steps (backend plan): contract first; a failing test; the change; a parity or end-to-end proof; merge; deploy to the demo and live (backup first). The first workflow, triage to doctor's queue to consultation, is proven; its remaining gaps are listed in [triage and emergency intake](05-modules/triage-and-emergency-intake.md).

## 3. Acceptance evidence

Binding policy: `docs/quality/MODULE_ACCEPTANCE_POLICY.md`.

- Each module has an acceptance matrix, `registers/acceptance/modules/<fileStem>.json`. Item states: `unverified` (default, even when code exists), `blocked` (with owner and next action), `verified` (a real test at an exact commit with command, result, artifact and reviewer), `not_applicable` (signed reason).
- On 13 December 2026 all 1,852 items are unverified and no module is engineering-accepted.
- A pull request that changes `services/`, `apps/`, `packages/` or `contracts/openapi/` must change the matrix of every module it touches, in the same pull request, and refresh the status file with `python tools/refresh_acceptance_status.py --write`.
- The module file in [05-modules/](05-modules/README.md) is updated in the same pull request (state, gaps, settings).

## 4. Checks that bind every pull request

| Check | What it guards |
|---|---|
| `tools/check_acceptance_pr_updates.py` | Source changes come with an acceptance matrix change |
| `tools/verify_module_acceptance.py` | Matrix consistency; no unsupported acceptance claims |
| `tools/refresh_acceptance_status.py --check` | Status counts are current |
| `tools/verify_spec_extraction.py` | The extracted requirements still quote architecture v2.1 and UI/UX v1.1 at the exact lines (why those two files are frozen) |
| `tools/build_facility_settings.py --check` | The settings catalogue is built from its parts |
| `tools/check_hardcoded_settings.py` | No hospital value written in code |
| `tools/check_duplicate_migration_versions.py` | Migration numbers unique per service |
| `tools/migration_checksum_gate.py` with `registers/migration-sha256-lock.json` | Merged migrations are never edited |
| `tools/spec_coverage.py` (to add with this folder) | Every requirement and screen is in exactly one module file or in the dropped list |

Prefer GitHub Actions for checks; run at most one local CI job at a time.

## 5. Issue #71 release gates

Fourteen modules wait for an independent review of their source and clinical content. Each runs only when `MEDICURIA_<M>_ENABLED` and a real `MEDICURIA_<M>_AUTHORIZATION_REF` are configured; without them the product refuses the module, which is the intended behaviour. The demo switches all fourteen on with synthetic references. Agents never invent a reference or switch a gate on.

| Module | Code | State on 13 December | Input still needed besides the reviewer's reference |
|---|---|---|---|
| Allergies | M07 | Off in production | Allergy terminology and severity lists approved by clinical governance |
| Medication prescribing | M08 | Off | Real formulary and interaction content |
| Medication administration | M09 | Off | Real dose policy approved in the product; bedside device list |
| Nursing care | M10 | Off | Published roster feed (or the shift rule switched off) |
| Laboratory | M11 | Off | Test catalogue and critical limits approved by the laboratory manager; alert relay |
| Imaging and radiology | M12 | Off | PACS and scheduling connections |
| Pharmacy dispensing | M13 | Off | Real formulary and stock codes; release authority token exchange |
| Surgery and theatre | M14 | Off | Not checked in detail |
| Blood bank | M15 | Switched on by the owner, 11 December | Independent review outstanding |
| Specialty clinical packages | M17 | Off | Approved specialty clinical definitions (none exist) |
| Patient portal | M18 | Switched on by the owner, 11 December | Patient identity adapter and consent policy |
| Billing and cashier | M19 | Switched on by the owner, 11 December | Approved currency set-up |
| Insurance and claims | M20 | Off | Payer set-up and claims route |
| Devices and gateways | M36 | Switched on by the owner, 11 December | Real device registry and proofs |

Source: `docs/engineering/GO_LIVE_GAPS_2026-12-06.md` §3, the governance service and `apps/web/lib/issue71-module-gate.mjs`. The owner's switch-on of 11 December does not replace the independent review.

## 6. Hazards

The architecture hazard register (v2.1 §22.3) stays in force. Each hazard is listed in the module files that control it. The clinical safety lead assigns severity, likelihood and acceptable residual risk before the clinical pilot; this specification does not.

| Hazard | Main control |
|---|---|
| Wrong patient or action | Identity checks, wristband and device checks, merge review |
| Stale allergy or order | Safety revision lock and versioned pharmacy release |
| Duplicate dose, dispense or payment | Stable business IDs and retry keys |
| Incorrect unit, dose or rule | Versioned clinical content, unit validation, approval |
| Missed critical result | Acknowledgement owner and escalation |
| Conflicting offline records | Ownership epochs and conflict queue |
| Unauthorised disclosure | Patient and purpose policies, export gates |
| Loss or corruption after recovery | Independent backup and reconciliation |
| Alert overload or hidden pending action | One critical alert design, explicit pending states |
| Repeated external action after a restore | Quarantine and reconcile before resuming |

Further hazard and standards material: `docs/certification/HAZARD_LOG.md`, `docs/certification/STANDARDS_MAP.md`.

## 7. Performance and resilience tests still to run

From the architecture test matrix: a 72-hour soak with peak and surge; database failover with measured recovery point and time; restore of an independent backup with records, files, keys and audit reconciling; internet outage and reconnect; expired offline grant; failed critical-result notification; a bad release contained. None has been run on the target topology.

## 8. Deployment

Procedures are in `AGENTS.md` §7. In short:

- **Demo** (https://medicuria.hospital:13443): build one service at a time; recreate only named services; check staff sign-in after every swap.
- **Live** (app.medicuria.com): `pg_dumpall` and the secrets volume first; pack the change with LF line endings and compare SHA-256 hashes on the server; migrations with psql; check sign-in and public pages from outside.
- Deploy only a build that passed and keeps sign-in working. No force push. Never `docker compose down -v`. Never enable demo login or synthetic in-process sign-in on live. Never seed test or real patient data on live without the owner's yes.

## 9. Cutover to a real hospital

From `docs/engineering/GO_LIVE_GAPS_2026-12-06.md` §5:

1. Decide the day-one modules; everything else stays dark.
2. Collect every installation input (`deploy/production/REQUIRED_INPUTS.md`).
3. Close the code gaps that block real work (patient portal identity adapter, signing mounts, notification values, permission gaps).
4. Start with an empty database; demo data and demo grants never carry over.
5. Load real configuration through the product (facility profile, wards, beds, jobs, formulary, tariffs, currency, dose policy, message templates), applying the hospital's chosen settings.
6. Authorise Issue #71 modules only after the reviewer signs.
7. Prove recovery: back up, restore on another machine, record recovery point and time.
8. Real staff sign in with their staff IDs; the demo sign-in and persona catalogue are unreachable.
9. Supervised start with a named engineer on site; paper stays the record of care at first.
10. Legacy history import is later and optional; Health IDs come from OHN.

## 10. French and clinical review

The French review queue (`docs/certification/FRENCH_REVIEW_QUEUE.json`) has 4,792 entries, none reviewed by a native speaker; 3,802 also need a clinician's terminology review. This is a release input, not an engineering task.

## Optional backlog

The UI/UX v2.4 package defined 1,518 test scenarios, all not run. They may be used as a source of test cases; they are not a release gate unless the owner makes them one.
