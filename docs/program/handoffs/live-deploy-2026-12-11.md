# Live deploy record — main 72f4891c2 (11 December 2026)

app.medicuria.com and the local demo (medicuria.hospital) both run `72f4891c2`. Both moved from `0871922e4`.
The owner asked for this deploy directly ("Yes, demo then live", then "deploy live").

## What is in it

- PR 589: mobile gateway `/api/mobile/v1`, issuer exchange clients, `deploy/synthetic/init/mobile-gateway.sh`.
- PR 591: visitor gate passes (hr-payroll-core `V502__m24_visitor_passes.sql`, `/api/v1/hr/visitors/*`), patient app screens.
- PR 592: the pharmacist keeps the medicines list (maker half) and the pharmacy technician reads it; the pharmacy reads every page of
  the approved list; each medicine shows its listed selling unit in words.
- PR 593: specialist doctor includes the doctor job, radiologist includes the radiographer job, cashier `m20:read`, IT administrator `m32:read`.

## What was done on the live server

1. Backup first: `/opt/medicuria/backups/pre-72f4891c2-202612110043` (`pg_dumpall.sql.gz`, checked with `gzip -t`; `secrets.tgz`).
2. Release folder `/opt/medicuria/releases/72f4891c2` = copy of `0871922e4` plus the 279 changed files by `git archive`. No file was deleted.
3. HR database: `V502__m24_visitor_passes.sql` by psql as `postgres` (the owner of the other HR tables). `visitor_passes` and
   `visitor_blocks` have row security enabled and forced.
4. Built `hr-payroll-core oidc-issuer web` (previous images tagged `:pre-72f4891c2`).
5. Moved `/opt/medicuria/current`, then `refresh-personas.sh` (job accounts, pilot roles, mobile gateway), `refresh-ops-grants.sh`
   (152 grants), and recreated `oidc-issuer clinical-core hr-payroll-core web`. Readiness 4 of 4.
6. Scripts and logs on the server: `/opt/medicuria/live-build-72f4891c2.{sh,log}`, `/opt/medicuria/live-swap-72f4891c2.{sh,log}`.

The demo got the same steps; its backup is `D:/MedicuriaBackups/pre-gateway-202612110040` and its old images are tagged `:pre-gateway`.

## Checked from outside (live)

- `/login` 200; issuer discovery 200.
- `/api/mobile/v1/clinical/triage/consultation-points` and `/api/mobile/v1/hr/hr/visitors/on-site` answer 401 `identity_denied` without a token.
- Doctor, Pharmacist, Pharmacy technician, Nurse, Cashier and Medical director job accounts sign in on the web.
- The approved medicines list (416) is read by Doctor, Pharmacist, Pharmacy technician and Medical director; Nurse and Cashier are refused.

## Not checked

- No signed-in call through the mobile gateway; nothing on a phone.
- No live screen was opened in a browser after the deploy.
- No medicine was added on live to prove the pharmacist's new permission.
- There is still no stock of the hospital's medicines on live, so nothing can be dispensed.

## Roll back

Move `/opt/medicuria/current` back to `releases/0871922e4`, retag the `:pre-72f4891c2` images as `:latest`, recreate the four services.
V502 is additive and can stay. The gateway lines appended to the secrets volume are ignored by the old images; restore `secrets.tgz`
from the backup only if the account refresh itself must be undone.
