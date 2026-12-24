# Handover 2026-12-09: live issuer, mobile, UI completion

> **Older document.** Parts of it are wrong now. For the current handover, read [HANDOVER-2026-12-13.md](HANDOVER-2026-12-13.md).

Written by the "Platform audit and UI/UX cleanup" Claude session before an account switch. Read this together with
`HANDOVER-2026-12-09-batches-1-2.md` (the deployment session's handover).

## State at the time of writing

| Where | Version | Notes |
|---|---|---|
| `origin/main` | `bfce3612c` | UI completion commit (see below) |
| Live, app.medicuria.com | `bfce3612c` web rebuild started; all other services on `785f4cd16` | Check: `readlink /opt/medicuria/current`, `docker inspect medicuria-synthetic-web-1 --format '{{.Created}}'` |
| Local demo, medicuria.hospital | was being rebuilt to `93e6cdde7` by the deployment session from `D:\medicuria-export-93e6cdde7` | Not yet on `bfce3612c`. Local and live must run the same SHA (owner request). |

Live server: reached by SSH key (address and key are held by the owner, not written here). Releases in `/opt/medicuria/releases/<sha>`, symlink
`/opt/medicuria/current`, settings `/opt/medicuria/live.env` (now also `MEDICURIA_SYNTHETIC_ISSUER=https://app.medicuria.com/oidc`).
Deploy: new release folder = copy previous + `git diff --name-only` delta tarball, move the symlink, then from `deploy/synthetic`:
`set -a; . /opt/medicuria/live.env; set +a; bash ./upgrade.sh <services>`. Never `down -v`.

## Done in this session

1. **Sign-in service on the public address** (`785f4cd16`). The synthetic issuer is `https://app.medicuria.com/oidc`; the TLS edge
   (`deploy/synthetic/e2e/edge-routes.mjs`) serves `/oidc/*` (prefix stripped, issuer certificate checked) and
   `/api/v1/{portal,hr,offline}`. Owner-approved narrow exception in clinical-core `SyntheticDeploymentConfig`: exactly
   `https://<MEDICURIA_SYNTHETIC_WEB_HOST>[:port]/oidc`. Existing stacks are moved with `init/move-issuer.sh` (run in `secrets-init`),
   plus one DB row (`m07_nutrition_delivery.bindings.issuer`). Live Caddy now forwards all of app.medicuria.com to the edge
   (backups: `/etc/caddy/Caddyfile.pre-issuer-*`, `/opt/medicuria/backups/pre-issuer-*`). Verified from outside: discovery, jwks,
   token (400 without grant), APIs 401 without token, unsafe paths 421, demo sign-in works.
2. **Live hospital setup**: 4 consultation points (seed `e2e/seed-demo-consultation-points.mjs`), hospital areas DUTY_ROOM, OPD, IPD,
   EMERGENCY (version 1). Live HR has no departments, so the duty room has no department link. Triage gave queue number 1 to the walk-in
   "SYNTHETIC Test Arrivee" (left in place). Consultation fee NOT set (owner to choose).
3. **UI** (`93e6cdde7`, `bfce3612c`): compact responsive dashboard tiles everywhere; spaced list rows; "Open" buttons in the sidebar
   colour (`.button-open`); shared `components/ui/DetailPanel.tsx` so records and forms open over the page, not below lists; patients
   always as list rows (triage card view removed); appointment status tabs, detail and stepped booking; consultation steps with saved
   state and "Finish consultation"; clinical documents "Patient documents" tab; new medicine page; complete prescription page.
   Tests: 1951 node tests, 4 failing before the last fixes; 2 fixed (edge-route test, mobile doc values); the other 2 are
   `image_size_adapter` (missing `metro` package, pre-existing) and `hospital_display_profile_access` (caused by the uncommitted
   `FacilityImagesApi.java`, see below).

## Not finished: pick these up

1. **Verify `bfce3612c` in a browser** on live, then on local, at 320, 768, 1024 and 1440 px, as doctor, nurse, triage nurse, cashier,
   pharmacist and admin. Nothing from `bfce3612c` has been seen in a browser. Check DetailPanel sizing (it overrides the global
   `html body dialog:modal` rule), the appointment tabs, the nurse patient list, and print from inside a panel.
2. **Deploy `bfce3612c` to the local demo** from a clean `git archive` export (never from the working tree, which holds others'
   uncommitted work), with the local environment (memory note demo-compose-env).
3. **Live printable documents and branding: half done, NOT committed, unreviewed.** The agent was stopped mid-work. Uncommitted in
   `D:\Medicuria`: `services/operations-core/.../FacilityImages*.java`, `db/migration/V501__m29_facility_images.sql`, tests
   `FacilityImages*Test.java`, `apps/web/app/api/operations/facility-images/`, `apps/web/lib/m29/facility-images-bff.ts` (does not compile:
   missing `./facility-images` client). Owner request: printables (`/ui/printables/...`) filled from real records instead of
   "SAMPLE · NOT VALID"; hospital name and address from the facility profile; admin upload of logo, seal and watermark (PNG, JPEG or
   sanitised SVG, about 1 MB, magic-byte check, audit, facility-profile editors only); A4 print stylesheet that keeps the formatting.
   Review that code before finishing it.
4. **Clinical documents, second pass (not started)**: add lab reports, imaging reports, referral letters, discharge summaries and
   prescriptions to the Patient documents tab (`components/clinical-documents`, `lib/clinical-documents`), each opening in DetailPanel
   with print. The patient chart tab restyle (summary, problems, allergies, medications, results) was also not done.
5. **Mobile APKs**: the UI/UX audit session (`local_fd8d80d9-…`) is building both apps on EAS (preview, Android APK) with the live values
   stored in the EAS `preview` environment. When the APK URLs arrive: download, compute size and SHA-256, put them under the website's
   downloads, fill `APP_BUILDS` in `D:\medicuria-website\lib\site.ts`, `npm run build`, deploy to `/var/www/medicuria-website`.
   Pushing the website repository fails until this machine is signed in to GitHub as opeshealth (never exerateanalytical).
6. **Small items**: the sign-out button was missing from the open account menu during testing; dark mode `.button-open` uses
   `--sidebar-bg`, which differs from the Search button's `--action`; the consultation drawers keep a glass look that a test protects
   (owner to decide); OperationsWorkbench browser test needs rewriting for DetailPanel; HR Employment not moved to DetailPanel.
7. **Staff ID and PIN** is another session's work (`local_34a66c83-…`); its uncommitted HR and staff-signin files were left alone.

## Rules that held

Commit as "Claude (for opeshealthsystems)" with the Co-Authored-By trailer; one writer at a time in `D:\Medicuria` on main; agents edit
only and never build, commit or deploy; never `git stash`, `reset` or `checkout` in the shared checkout; never delete institutional data.

## Update, later on 2026-12-09

- **`984021a72` (merged as `d489e9e63`)**: ward pages `/workforce/wards/<ward code>` (every bed with its state, counts, filters,
  grid and list, assign from a free bed, cleaning and service changes), linked from the nurse home and hospital-area pages;
  `components/beds/AdmissionStatus.tsx`; the clinical workspace layout (steps, main column, side column with allergies, vitals and
  medicines, admitted or not, tables as labelled rows on phones, lab test names); flat, token-only consultation drawers.
  Live web was being rebuilt to `d489e9e63` at the time of writing; check `readlink /opt/medicuria/current`. The services changed
  since `bfce3612c` (staff ID: HR migration V010 and staff-signin) are **not** redeployed on live; the staff ID session owns that.
- **Git in the shared checkout**: others' uncommitted files block `git rebase`; use `git merge origin/main` then push. Never stash.
- **Line endings**: Git converts the working copy to CRLF; a few text-matching tests fail locally on CRLF files although the committed
  files are LF (`tests/consultation_arrivals.test.mjs` on ArrivalDesk.tsx). Not a code fault.

### Still to do (newest requests)

1. **Patient chart, "everything"** (not started; the agent only researched). Owner wants: photo, name, Health ID, a QR code to continue
   on the phone (link to the chart only, no personal data), an Opes Health Network link to link or unlink the Health ID and push the
   record (URL from a new admin setting, hidden while empty), and every section: contacts and emergency contacts, allergies, problems,
   medicines and prescriptions, injections given, vitals and vitals history, lab, imaging and pharmacy orders, visits, appointments,
   documents, referrals, billing, care team, admitted or not (`AdmissionStatus`), plus an A4 print view with the QR code.
   Findings: start from `components/care-chart/PatientCareChart.tsx` (`/workforce/patients/care-chart`, takes the patient from memory,
   so add a route that takes the patient id and point Patients "Open record" at it); QR via `qrcode-generator` (already used by
   `components/print-marks/DocumentQrCode.tsx`); no patient photo field anywhere (initials avatar); no structured next-of-kin or
   emergency-contact fields (only generic contacts); diagnoses, vitals and notes are per visit; imaging, appointments, referrals and
   billing have no per-patient read; no care-team read; no OHN portal URL setting and no link/unlink/push endpoints checked yet.
2. **Clinical workspace leftovers**: a pinned Finish consultation bar on phones (`EncounterOverview.tsx`); move the patient banner
   above the back and finish buttons; browser check at 320, 768, 1024 and 1440 px.
3. **Discharge and beds**: the bed is freed only when the second person confirms the "discharged" outcome (AdtPanel), and it goes to
   Free, not To clean. Needed: in `services/clinical-core/.../facility/AdtWorkflowJdbc.java`, set the bed to To clean via
   `WardBoardJdbc` in the same transaction, with a test. Whether authorising the discharge should already free the bed is a clinical
   decision for the owner. Reserved beds are held on the stay, so the board cannot show them.
4. **Mobile APKs, owner wants them on the personal Expo account `opesware`** (the apps already have `"owner": "opesware"`; the other
   account, `opeswares-team`, is the organisation). A clean export of main with the apps' packages is in `D:\medicuria-apk-build`
   (`npm ci --ignore-scripts --workspace apps/staff-mobile --workspace apps/patient-mobile`). Builds failed to start because the install
   was incomplete (`@expo/cli` missing). When it is complete, from each app folder:
   `EAS_NO_VCS=1 EAS_PROJECT_ROOT=D:/medicuria-apk-build npx eas-cli build -p android --profile preview --non-interactive --no-wait`.
   The only build on Expo so far is the failed patient build `55de0416-…` from 09:39. See also `HANDOVER-2026-12-09-mobile-builds.md`.

### APK status (latest)

- **Patient APK ready** (1.0.0, preview, issuer https://app.medicuria.com/oidc): build `283f3b75-b347-452d-95a4-bd549a7750d5`,
  https://expo.dev/artifacts/eas/iWQ5gkHGDvduUPMZKzPiOpTcwXxrAjvhCXUHeE9qX3c.apk (built by the UI/UX audit session).
- **Staff APK**: the first build failed in Gradle (gate-witness module had no versionName); fixed on main as `e955934bf`, and a rebuild was
  uploading. Get its URL from a folder with the app's packages installed: `npx eas-cli build:list --platform android --limit 1`.
  `D:\medicuria-apk-build` predates `e955934bf`: do not build the staff app from it without re-exporting.
- Then: download both, compute size and SHA-256, fill `APP_BUILDS` in `D:\medicuria-website\lib\site.ts`, build and deploy the website.

### Final state of this session (2026-12-09, account switch)

- **Live app.medicuria.com runs `d489e9e63`** (web rebuilt 09:41 UTC, healthy). Services other than web are on earlier releases.
- **Downloads on www.medicuria.com**: Caddy now serves `/downloads/*` from `/var/www/medicuria-downloads` (APK content type; backup
  `/etc/caddy/Caddyfile.pre-downloads-*`). The large files stay out of the website repository and website releases.
  - `medicuria-patient-1.0.0.apk`: 61,749,230 bytes, SHA-256 `64e4a8efd54e6037afa936fee1fd2c36291712b52a4c25715ae0a4b596846e39`,
    from Expo build `283f3b75-…`. Already downloadable at https://www.medicuria.com/downloads/medicuria-patient-1.0.0.apk.
  - `APP_BUILDS.patient` is filled in `D:\medicuria-website\lib\site.ts` (committed locally in that repository; pushing needs GitHub
    signed in as opeshealth). DEPLOYED as website release `f8a63bf` (current symlink). For the next build, deploy `out/`
    as a new folder under `/var/www/medicuria-website/releases/<sha>` and move the `current` symlink.
- **Staff APK**: build `8fa4d422-548c-49f7-bb74-cf93b7753f3d` (opesware/medicuria-staff, preview, includes the gate-witness
  versionName fix) was queued on Expo. When it finishes: on the server, `curl -fsSL -o /var/www/medicuria-downloads/medicuria-staff-1.0.0.apk
  <artifact URL>`, check it starts with `PK`, take `stat -c %s` and `sha256sum`, fill `APP_BUILDS.staff` the same way, rebuild and deploy the site.
