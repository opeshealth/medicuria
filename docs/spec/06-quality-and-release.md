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

## 1a. What the automatic checks are

The checks run on GitHub. The folder `.github/workflows/` holds 171 of them (files counted on 24 December 2026). The ones a developer meets most:

| Check | What it does |
|---|---|
| `release-gate` | Fast checks on every pull request to `main`: migration numbers, module boundaries, hardcoded values, settings, acceptance records, job menus, TypeScript |
| `unwired-tests` | Runs the tests no other workflow names, and fails when a new test is not wired |
| `architecture-boundaries` | A module may use another only through its `api` package or events |
| `<module>-ci`, `<module>-pg18` | Java tests of one module, with a real PostgreSQL 18 |
| `...-browser` | Opens the real screens of a full installation with fictional patients |
| `training-visit-browser` | One visit from reception to the released result and the medicines |
| `publish-images` | After a merge: builds each changed service once and publishes the image |

A red check is read, not ignored: some browser checks still expect an older layout, and that has to be decided case by case.

**Run on your own computer**

```sh
node --test tests/<name>.test.mjs          # one web or contract test
python tests/<name>.py                     # one register or SQL test
python tools/local_ci.py --only <workflow> # one GitHub job in Docker
```

Details: [LOCAL_CI.md](../quality/LOCAL_CI.md). Java tests need Java 25 and Maven; those with a database also need PostgreSQL 18. People test with the [testing guide](../handover/TESTING-GUIDE-2026-12-26.md) and report with the [bug sheet](../handover/BUG-SHEET.md).

## 2. Order of work

One workflow at a time, each through the same steps (backend plan): contract first; a failing test; the change; a parity or end-to-end proof; merge; deploy to the demo and live (backup first). The first workflow, triage to doctor's queue to consultation, is proven; its remaining gaps are listed in [triage and emergency intake](05-modules/triage-and-emergency-intake.md).

## 3. Acceptance evidence

Binding policy: `docs/quality/MODULE_ACCEPTANCE_POLICY.md`.

- Each module has an acceptance matrix, `registers/acceptance/modules/<fileStem>.json`. Item states: `unverified` (default, even when code exists), `blocked` (with owner and next action), `verified` (a real test at an exact commit with command, result, artifact and reviewer), `not_applicable` (signed reason).
- On 24 December 2026 all 1,857 items are unverified and no module is engineering-accepted.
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
| `tools/spec_coverage.py` | Every requirement and screen is in exactly one module file or in the dropped list |

Prefer GitHub Actions for checks; run at most one local CI job at a time.

## 5. Issue #71 release gates

Fourteen modules wait for an independent review of their source and clinical content. Two installation values open each one: `MEDICURIA_<M>_ENABLED` and `MEDICURIA_<M>_AUTHORIZATION_REF`. Without them the module answers "not authorized". That is intended.

- On the web side, blood bank, patient portal, billing and devices are open unless they are switched off (`apps/web/lib/issue71-module-gate.mjs`).
- The owner decides what is switched on. On 19 December the owner decided that all modules run. Agents and developers never invent a reference and never switch a gate.
- Switching a module on does not replace the independent review. That review is outstanding for all fourteen.

| Module | Code | Input still needed besides the reviewer's reference |
|---|---|---|
| Allergies | M07 | Allergy terminology and severity lists approved by clinical governance |
| Medication prescribing | M08 | Real formulary and interaction content |
| Medication administration | M09 | Real dose policy approved in the product; bedside device list |
| Nursing care | M10 | Published roster feed (or the shift rule switched off) |
| Laboratory | M11 | Test catalogue and critical limits approved by the laboratory manager; alert relay |
| Imaging and radiology | M12 | PACS and scheduling connections |
| Pharmacy dispensing | M13 | Real formulary and stock codes; release authority token exchange |
| Surgery and theatre | M14 | Not checked in detail |
| Blood bank | M15 | Independent review outstanding |
| Specialty clinical packages | M17 | Approved specialty clinical definitions (none exist) |
| Patient portal | M18 | Patient identity adapter and consent policy |
| Billing and cashier | M19 | Approved currency set-up |
| Insurance and claims | M20 | Payer set-up and claims route |
| Devices and gateways | M36 | Real device registry and proofs |

Source: `docs/engineering/GO_LIVE_GAPS_2026-12-06.md` §3, the governance service and `apps/web/lib/issue71-module-gate.mjs`.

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

How to install, release, go back, back up and restore: [09-operations.md](09-operations.md).

- Deploy only a build whose checks passed on that exact commit and that keeps sign-in working. No force push.
- No test or real patient data on a hospital's system without the owner's yes.

## 9. Cutover to a real hospital

The order for any hospital, from `docs/engineering/GO_LIVE_GAPS_2026-12-06.md` §5. The dates of the first hospital are in the [handover](../handover/HANDOVER-2026-12-13.md).

1. Decide the day-one modules; everything else stays switched off.
2. Collect every installation input (`deploy/production/REQUIRED_INPUTS.md`).
3. Close the gaps that block real work ([not built, not proven](12-not-built-not-proven.md)).
4. Start with an empty database; demo data and demo grants never carry over.
5. Load real configuration through the product (facility profile, wards, beds, jobs, formulary, tariffs, currency, dose policy, message templates), applying the hospital's chosen settings.
6. Authorise Issue #71 modules only after the reviewer signs.
7. Prove recovery: back up, restore on another machine, record recovery point and time.
8. Real staff sign in with their staff IDs; the demo sign-in and persona catalogue are unreachable.
9. Supervised start with a named engineer on site; paper stays the record of care at first.
10. Legacy history import is later and optional; Health IDs come from OHN.

## 10. French and clinical review

The French review queue (`docs/certification/FRENCH_REVIEW_QUEUE.json`) has 5,074 entries, none reviewed by a native speaker; 4,128 also need a clinician's terminology review. This is a release input, not an engineering task.

## Optional backlog

The UI/UX v2.4 package defined 1,518 test scenarios, all not run. They may be used as a source of test cases; they are not a release gate unless the owner makes them one.
