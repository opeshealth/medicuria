# Handover: owner's feature list, batches 1–2 (2026-12-09)

> **Older document.** Parts of it are wrong now. For the current handover, read [HANDOVER-2026-12-13.md](HANDOVER-2026-12-13.md).

Written at the weekly-limit cut-off. Repository: https://github.com/opeshealth/medicuria. Folder: `D:\Medicuria`. The local branch `restore/owner-dec-7-8` follows `main`; always push with `git push origin HEAD:main`.

## Live state
- **app.medicuria.com:** release **93e6cdde7** (web-only UI release by the deploy session). It contains everything below, including 785f4cd16 (sign-in service at https://app.medicuria.com/oidc) and bad23ff27.
- **Local demo (https://medicuria.hospital:13443, viewed through the relay at http://localhost:3999):**
  - Web was rebuilding to 93e6cdde7 from a clean export in `D:\medicuria-export-93e6cdde7`; the log is `C:\Users\FLEXNE~1\AppData\Local\Temp\claude\s\125081542036\scratchpad\local-93e.txt`. If it did not finish, rerun `upgrade.sh web` from that folder with the local environment below.
  - Clinical-core, operations-core and portal-core run batch 2 (ff4b13a2b) plus the composition fix.

## What was delivered (all on main)
- **Batch 1 (7773ca886):**
  - The owner's 7–8 December design is merged back. Never override the owner's design; merge by enhancing.
  - Shared patient context, so there is no second patient search.
  - Forms and record details open in front (InFrontDialog).
  - Lab patient task page: call, sample, results. Lab verify/report body fix.
  - Doctor "My patients" (`assigned=me`, V492).
  - Mobile redirects use com.medicuria.*.
- **Batch 2 (ff4b13a2b):**
  - Arrivals: QR self-registration, gate or triage registration, daily queue number per consultation point (V484 and the related migrations).
  - Fee at the cashier before triage, with an emergency bypass (operations V486).
  - Doctor queue by department, with demographics, vitals and answers.
  - Call by app or voice with the door number; queue display (V490).
  - Nurse shift assignments and "My patients" (V494); task direction (V496); handover carry-over (V497).
  - Inpatient folio accrual: bed days, ward rounds, procedures; eMAR is off by default to avoid double charging (V499, V500).
  - Hospital areas (V498).
  - "Saves are real": one command id per intent.
- **Later commits:**
  - bad23ff27: the hospital-areas page skips reads the role cannot make.
  - Synthetic composition: the nurse-assignment route is wired (included in ff4b13a2b).
- **Live configuration done by the deploy session:**
  - the 4 consultation points (seed `deploy/synthetic/e2e/seed-demo-consultation-points.mjs`);
  - 4 hospital areas: DUTY_ROOM, OPD, IPD, EMERGENCY.

## Open items
1. **Database tests:** the clinical-core PostgreSQL integration tests for batches 1–2 were running against the throwaway container `medicuria-b2-pg` (port 55432); the log is `...\scratchpad\cc-pg.txt`. Check the result, then `docker rm -f medicuria-b2-pg`. Never run two local_ci or database runs at once. The operations-core FolioPgTest and ConsultationFeePgTest need `MEDICURIA_OPS_PG_TEST=1` and have never run.
2. **Patients-always-in-a-list (owner rule: "list is the standard everywhere"):** the deploy session's agents are converting card views (triage cards, nurse cards, census, AreaPage, needs-attention). Uncommitted edits by its agents are in `D:\Medicuria`. Don't touch them; the deploy session commits them.
3. **Next release:** when the deploy session sends its next SHA, deploy it to both live and local and confirm both. They must always run the same code.
4. **Consultation fee:** not set. The owner chooses it in hospital settings → "Facturation et devise".
5. **Triage registration picker:** it lists patients outside the nurse's care scope; choosing one is correctly refused. Filter the picker.
6. **Hospital-areas menu link:** only roles R01, R05, R06, R07 and R20 get it. Triage and the administrator do not.
7. **Mobile:** code done (39684be71, 91c39ba79). The EAS preview APKs were building in the UI/UX audit session against the live issuer; it will publish the URLs. iOS needs an Apple Developer account.
8. **Cleanup** after the local build:
   - delete `D:\medicuria-export-93e6cdde7`;
   - an old `D:\medicuria-export` needs the owner's approval to delete (the safety check blocked it).
9. **Owner decisions:**
   - quick-pick diagnosis codes;
   - glass drawer versus the flat rule;
   - lab request and certificate templates;
   - pre-consultation questionnaire content;
   - eMAR per-dose billing;
   - head-of-department persona;
   - deposit account (PATIENT_DEPOSITS) and the BED_DAY, WARD_ROUND and PROCEDURE tariff mappings.

## How to deploy
- **Local:** from `deploy/synthetic` (or a clean `git archive` export, when other agents have uncommitted edits):
  ```
  export MSYS_NO_PATHCONV=1 MEDICURIA_SYNTHETIC_BIND_ADDRESS=0.0.0.0 MEDICURIA_SYNTHETIC_WEB_HOST=medicuria.hospital \
    MEDICURIA_SYNTHETIC_OIDC_PORT=443 MEDICURIA_E2E_BFF_BACKENDS=1 MEDICURIA_SYNTHETIC_FAILOVER=1 \
    MEDICURIA_SYNTHETIC_PILOT_ROLES=1 MEDICURIA_SYNTHETIC_HTTP_PORT=80 MEDICURIA_BACKUP_HOST_DIR=D:/MedicuriaBackups
  bash ./upgrade.sh web clinical-core operations-core portal-core
  ```
- **Migrations:** applied by hand (there is no flyway history). `docker cp` each file into `medicuria-synthetic-postgres-1`, then run `psql -h postgres -U postgres -d <db> -v ON_ERROR_STOP=1 --single-transaction` with `PGPASSWORD=$(cat /run/medicuria/postgres_password)`.
- **Refresh, then restart oidc-issuer and the services:**
  - `C="docker compose -p medicuria-synthetic -f compose.yaml -f compose.e2e.yaml -f compose.ha.yaml"`
  - `$C run --rm --no-deps --entrypoint sh secrets-init /init/refresh-personas.sh`
  - `$C --profile tools run --rm --no-deps --entrypoint sh seed /init/refresh-ops-grants.sh` (`--entrypoint sh` is required, or seed.sh runs instead)
- **Live:** by SSH key; address and key are held by the owner, not written here.
  1. Create `/opt/medicuria/releases/<sha>`: copy the previous release, then extract a `git diff --name-only` delta.
  2. Point `/opt/medicuria/current` at it.
  3. Run `set -a; . /opt/medicuria/live.env; set +a; bash deploy/synthetic/upgrade.sh <services>`.
  4. Back up the databases before any migration.
- **Browser check:** the relay is at localhost:3999. After a demo sign-in, the callback lands on medicuria.hospital; replace the origin with `http://localhost:3999` in the same tab.

## Sessions
- **Platform audit and UI/UX cleanup** (`local_dc7b0616-64a2-486b-8d63-304f328aa1c6`): deploy session; owns the issuer and the current UI agents.
- **UI/UX audit** (`local_fd8d80d9-720d-4b79-9594-0733918b593f`): mobile and EAS builds.

## Update at sign-off
- **Local demo:** the web app was rebuilding to **bfce3612c** (the release live gets) from the clean export `D:\medicuria-export-bfce3612c`; the log is `...\scratchpad\local-bfce.txt`. Not confirmed swapped. If web still runs an older build, rerun `upgrade.sh web` from that folder with the local environment above.
- **Clinical-core database tests** (partial run, about 69 classes finished when the session stopped; the container `medicuria-b2-pg` is still up, remove it with `docker rm -f medicuria-b2-pg`):
  - **Passed (batch 1–2 tests):** NurseShiftAssignmentPgIntegrationTest (8/8), NurseShiftAssignmentRulesTest (5/5), LabHttpPgIntegrationTest (4/4), NursingTaskDirectionPgIntegrationTest (3/3), and the other ObservationSources tests.
  - **Failed, to investigate:**
    - EncounterWorklistPgIntegrationTest: 1 error, "clinical resource unavailable". This may be the V492 `assigned=me` change from batch 1.
    - NursingHttpPgIntegrationTest: 1 error, "M24 did not start". This is a test harness problem: the M24 peer did not start locally.
    - MedicationPgIntegrationTest: 10 errors.
    - MedicationHttpPgIntegrationTest, ImagingHttpPgIntegrationTest, NutritionContextDeliveryPgIntegrationTest: 1 failure each.
    - MedicationContentBindingPgIntegrationTest: 1 error.
  - It is not yet known whether these failures are older than batches 1–2. Run the same tests on c3b8b83f0 to compare.
- **Old export folders to delete after the build:**
  - `D:\medicuria-export-93e6cdde7` and `D:\medicuria-export-bfce3612c`;
  - `D:\medicuria-export` needs the owner's approval.
- **Other handovers:**
  - `docs/handover/HANDOVER-2026-12-09-live-issuer-and-ui.md` (deploy session);
  - `docs/handover/HANDOVER-2026-12-09-mobile-builds.md` (mobile session).
- **Uncommitted, unreviewed facility-images edits** by a stopped agent remain in `D:\Medicuria`, in operations-core and the BFF. Review them before committing; do not build from the working tree.

## Final state (2026-12-09, about 10:10 UTC)
- **Live:** `/opt/medicuria/current` points to **d489e9e63** (ward pages and flat clinical workspace, staff sign-in pages, Gradle fix). Everything after it on main is docs only. Checked over ssh; web is healthy.
- **Local demo:**
  - The web app was building **d489e9e63** from the clean export `D:\medicuria-export-d489e9e63` (log `...\scratchpad\local-d489.txt`).
  - Earlier attempts went wrong: stopping the 93e6cdde7 build did not stop Docker's build, so that image won, and the bfce3612c build hung.
  - Check with `docker exec medicuria-synthetic-web-1 cat /app/apps/web/.next/BUILD_ID`: the BUILD_ID file must be newer than 10:00 UTC. The page "Appointment booked. The lists are up to date." text must also be found under `/app/apps/web/.next`.
  - If not, rerun `upgrade.sh web` from that folder.
  - Local staff-signin (a73cc18a2) is not part of the local stack yet; live runs it.
- **Clinical-core database run (complete):** PostgreSQL 18.6 with the restricted runtime role, all 196 migrations, the M24 peer. **716 tests: 10 failures, 15 errors, BUILD FAILURE.** Failing classes:
  - **Batch 2, to fix first:** `triage.ConsultationMissedCallPgIntegrationTest`. Two tests get 503 `service_unavailable`, with the log line "payment clearance read refused: SafetyRefused unavailable". The fee clearance gate correctly refuses when no billing peer is reachable, but this test has no fake clearance reader. Give the test a stub that says "cleared"; do not weaken the gate.
  - **Possibly batch 1:** `longitudinal.EncounterWorklistPgIntegrationTest` fails with "clinical resource unavailable" (the `assigned=me` work, V492).
  - **Harness:** `nursing.NursingHttpPgIntegrationTest` fails with "M24 did not start".
  - **Not yet triaged:**
    - `medication.MedicationPgIntegrationTest` (10 errors) and `medication.MedicationHttpPgIntegrationTest`;
    - `doseadministration.MedicationContentBindingPgIntegrationTest`;
    - `imaging.ImagingHttpPgIntegrationTest`;
    - `allergy.NutritionContextDeliveryPgIntegrationTest`;
    - `production.CellWriteFencePgIntegrationTest`;
    - `registration.ClinicalWiringPgIntegrationTest`, `registration.PatientReferenceIntegrityPgIntegrationTest` and `registration.PatientReversalAndProofPgIntegrationTest`;
    - `safety.PatientSafetyStatePgIntegrationTest`.
    Compare against c3b8b83f0 (before batch 1) to see which failures are older. The reports are in `services/clinical-core/target/surefire-reports`.
  - **Passed (batch 1–2):**
    - NurseShiftAssignment (8), NursingTaskDirection (3), LabHttp (4);
    - QueueCalls (2 + 11), ConsultationEncounterTriage (4), ConsultationArrivalHttpHandler (9);
    - TriageArrivalGate (1), TriagePg (10).
  - The throwaway database `medicuria-b2-pg` has been removed.
- **Export folders to delete:**
  - after the local build: `D:\medicuria-export-93e6cdde7`, `D:\medicuria-export-bfce3612c` and `D:\medicuria-export-d489e9e63`;
  - `D:\medicuria-export` needs the owner's approval.
- **Update, 10:37 UTC:** the local demo web now runs **d489e9e63**, the same as live.
  - Built from `D:\medicuria-export-d489e9e63`; BUILD_ID `VGTlK2vtZH6y-MGXllX9V`, built 10:10Z.
  - The d489e9e63 page text is present; readiness `READY: 1 of 1`; web is healthy.
  - Local and live now run the same web code. Local has no staff-signin service yet.
