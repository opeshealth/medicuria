# Live and demo deploy 2026-12-12, staff sign-in on Spring Boot (main 21c527334)

Owner's instructions: the whole backend on Java Spring Boot; finished work merged to main and deployed on the demo and on live straight away.

## Merged into main before the deploy
PR 631: the staff sign-in service runs on Spring Boot (embedded Tomcat, a Spring MVC controller calling the unchanged sign-in steps). Pages, cookies, headers, PIN rules, limits and the database are unchanged. Anything that is not a sign-in page answers a plain 404. It also adds the first CI lane for the sign-in database tests, and the debt list shrinks by 5.

## Evidence
- Sign-in database tests on PostgreSQL 18.6: 66 tests, 0 failures, 0 skipped (local); the CI lane "Sign-in service tests on Spring Boot and PostgreSQL 18.6" passed.
- Triage → consultation journey on PR 631, which signs in through this service: passed.
- PR 631 checks that are red are also red on main for its last three runs: engineering checks, P07 M04-M06, SEDM, certification evidence, previously unwired tests.

## What changed in the deployment
- Image `staff-signin` only. No other service, no database change, no secret changed.
- The container keeps its read-only disk and gets a small in-memory `/tmp` (`compose.staff-signin.yaml`), which Tomcat needs. Java heap limit 160 MB, up from 96 MB. Memory in use is about 180 MB, up from about 70 MB.

## Local demo (https://medicuria.hospital:13443)
- Backup: `D:/MedicuriaBackups/pre-21c527334-202612121944/all.sql.gz`, 7,071,238 bytes, 47 databases, dump complete.
- Folder `D:\Medicuria\.claude\worktrees\cmp` moved to 21c527334. Built staff-signin only; the previous image is tagged `pre-21c527334`.
- Ready, healthy, "Tomcat started on port 8095", 0 unhealthy containers.
- Read-only check through the front door:
  - Sign-in page 200 (French title "Connexion · Medicuria"), change-PIN page 200, health 200, GET /signin 404.
  - Login start → issuer → sign-in page 303.
  - Staff sign-in for clinician and triage nurse: queues 200 (5 entries, 4 items).

## Live (app.medicuria.com)
- Backup: `/opt/medicuria/backups/pre-21c527334-202612121950/all.sql.gz`, 4,680,080 bytes, 47 databases, dump complete.
- Release folder `/opt/medicuria/releases/21c527334-signin` is a copy of decadcc0f with `services/staff-signin` and `compose.staff-signin.yaml` from 21c527334. All 29 files were compared by SHA-256, and `current` points at it.
  - The first copy was packed on Windows with CRLF line endings, so the check failed. Its image was built and ran healthy.
  - The files were replaced with exact LF copies (check passed), and the image was rebuilt and swapped from them. It contains no CRLF.
- Ready, healthy, Tomcat on 8095, 31 containers up, 0 unhealthy.
- Checked from outside: sign-in page 200, health 200, /signin GET 404, login start → issuer → sign-in page 303. Nobody signed in on live and nothing was written.

## Rollback
Image `staff-signin:pre-21c527334` on both machines. On live, point `current` back at `releases/decadcc0f` and recreate staff-signin.

## Not done
- PR 630 (triage NEWS2 escalation, the second-clinician setting, migration V503) is merged but not yet on the demo or live. It is the next deploy.
