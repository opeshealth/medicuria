# Live and demo deploy 2026-12-12, main 8bde4ec6b

Owner's words in the session: "Yes, restart it" (live sign-in issuer) and "merge all open PR and deploy locally and on live server".

## Merged into main before the deploy
- PR 618: the doctor's Call works for a consultation point without a door label; the sign-in issuer container collects finished health-check processes (`init: true`).
- PR 614: staff account and emergency-access lists need an authority.
- PR 615: persona table gate passes; three more queue tests in the triage lane.
- PR 617: every OpenAPI contract is 3.1.
- PR 616: start scripts keep a stack's data; backups encrypted and checked.
- PR 606: CI repairs (was a draft; merged with main's persona table kept, its two duplicate note files dropped, and `tests/m33_screens_read_authority.test.mjs` wired into the m33 screens workflow). The acceptance-update check reports that this merge changes source without a module acceptance note.

No pull request was open afterwards.

## Database
No migration between 9b9c04956 and 8bde4ec6b. Nothing was run against any database on live or on the demo.

## Live (app.medicuria.com)
- Before anything else the sign-in issuer container was restarted: Docker had not been able to run its health check for 720 attempts because 9,459 finished health-check processes had piled up under the Java process. After the restart: healthy, discovery 200, login 200.
- Backup: `/opt/medicuria/backups/pre-0af5365e2-202612120129`: `all.sql.gz` (47 databases, `gzip -t` passed) and `secrets.tgz` (171 files), `authority.tgz` (56), `clinical-peer-tokens.tgz` (5), `m37-roster-token.tgz` (2). Mode 600.
- Release folder `/opt/medicuria/releases/8bde4ec6b` = copy of 9b9c04956 plus 94 changed files, none deleted. All 94 compared with git by SHA-256: no difference. The first upload had Windows line endings in 80 files (packed with line-ending conversion on); the comparison caught it before any swap, the build was stopped, the files were packed again with exact bytes and compared again.
- Built on the server: clinical-core, web (`live-build-8bde4ec6b.sh`, about 20 minutes on a loaded server). Previous images tagged `pre-8bde4ec6b`.
- Swapped (`live-swap-8bde4ec6b.sh`): oidc-issuer first (recreated for `init: true`), then clinical-core and web. Readiness 3 of 3. `/opt/medicuria/current -> releases/8bde4ec6b`. No volume removed. No persona or grant refresh (the catalogue change is one display label).
- Checks after the swap: `/login` 200; issuer discovery 200; `/api/clinical/triage/consultation/queue` 401 `authentication_required`; `/api/identity-and-access/screens/accounts` and `/api/m33/screens/accounts` 401 `identity_denied`; `/workforce/doctor` redirects to `/login`; old and new module addresses answer the same (`route_denied` for an unknown sub-path); web image label `8bde4ec6b`; no error lines in the web log in the first 4 minutes; 31 containers up, none unhealthy; finished-but-uncollected processes on the server 151 before the swap, 1 after.
- Not checked on live: no signed-in screen run and no write. The Call fix is deployed there but was not pressed there.

## Local demo (https://medicuria.hospital:13443)
- Was on 3380508a8 (two releases behind live). Folder `D:\Medicuria\.claude\worktrees\cmp` moved to 8bde4ec6b.
- Backup: `D:/MedicuriaBackups/pre-8bde4ec6b-202612120140`: `all.sql.gz` (47 databases, 6.7 MB, `gzip -t` passed), `secrets.tgz` (186 files), `authority.tgz` (56).
- Compose files: compose.yaml, compose.e2e.yaml, compose.ha.yaml, compose.staff-signin.yaml, compose.identity.yaml. Each service's environment was compared with the running container before the swap: nothing lost, added or changed.
- Built one at a time: clinical-core, operations-core, portal-core, web. Swapped two at a time: oidc-issuer; clinical-core and operations-core; portal-core and web. Readiness 5 of 5. 33 containers up, none unhealthy.
- Checks: `/login` 200; queue API 401 without a session; issuer discovery 200. Signed in through the browser as the demo doctor and the demo nurse: each lands on its own "My work" page and the queue API answers 200. As the doctor, Call on a waiting patient at a point with no door label answers 200 with state CALLED (it answered 503 before this release).
- `tests/demo_login_browser.cjs` fails on this demo for reasons that predate this release: it expects 24 role cards and `/workforce` as the staff landing page; the login page has 59 cards and staff land on `/workforce/<job>`. The patient part of that test passes. The test needs updating to the job-role model.

## Found while deploying
- Live load average stays between 9 and 12 on 4 cores with nobody signed in. `audit-relay` uses about 25% of a core continuously (13 hours of processor time in under two days) and a second Java worker about 20%; health checks account for much of the rest. Not investigated further.
- The live database is still in an anonymous Docker volume. PR 616 adds the guard scripts and the procedure for moving it to a named volume (`deploy/recovery/NAMED_DATABASE_VOLUME.md`); the move itself has not been done.
- Encrypted nightly backups (PR 616) need `MEDICURIA_BACKUP_PASSPHRASE_FILE` on the server before they can run; no schedule is installed on live.

## Roll back
Live: `ln -sfn releases/9b9c04956 /opt/medicuria/current`, retag `medicuria-synthetic/clinical-core:pre-8bde4ec6b` and `web:pre-8bde4ec6b` as `latest`, recreate clinical-core, web and oidc-issuer with `--no-build --no-deps --force-recreate` from that folder. Demo: check out 3380508a8 in the `cmp` folder, retag the four `pre-8bde4ec6b` images and recreate the same services.
