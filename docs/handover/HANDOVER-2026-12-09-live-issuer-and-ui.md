# Handover 2026-12-09: live issuer, mobile, UI completion

Written by the "Platform audit and UI/UX cleanup" Claude session before an account switch. Read this together with
`HANDOVER-2026-12-09-batches-1-2.md` (the deployment session's handover).

## State at the time of writing

| Where | Version | Notes |
|---|---|---|
| `origin/main` | `bfce3612c` | UI completion commit (see below) |
| Live, app.medicuria.com | `bfce3612c` web rebuild started; all other services on `785f4cd16` | Check: `readlink /opt/medicuria/current`, `docker inspect medicuria-synthetic-web-1 --format '{{.Created}}'` |
| Local demo, medicuria.hospital | was being rebuilt to `93e6cdde7` by the deployment session from `D:\medicuria-export-93e6cdde7` | Not yet on `bfce3612c`. Local and live must run the same SHA (owner request). |

Live server: Contabo 77.216.223.153, `ssh root@... -i ~/.ssh/id_ed25519`. Releases in `/opt/medicuria/releases/<sha>`, symlink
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
