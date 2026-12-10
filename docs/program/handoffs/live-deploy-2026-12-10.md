# Live deploy record — main 94811d579 (10 December 2026)

app.medicuria.com and the local demo (medicuria.hospital) both run `94811d579`. The live server moved from `1c73a8089`.

## What was done on the live server

1. Backup first: `/opt/medicuria/backups/pre-94811d579-202612101120` (`pg_dumpall.sql.gz`, `secrets.tgz`).
2. Release folder `/opt/medicuria/releases/94811d579` = copy of `1c73a8089` plus the 551 changed files taken with `git archive` (so line
   endings are the repository's). No file was deleted between the two commits.
3. Clinical database: `V498__order_flow_settings.sql`, then `R498__order_flow_settings_runtime_scope.sql`.
4. Built `clinical-core staff-signin audit-relay pharmacy-core web` (previous images tagged `:pre-94811d579`).
5. Moved `/opt/medicuria/current`, then with the compose files `compose.yaml compose.e2e.yaml compose.live.yaml compose.staff-signin.yaml
   compose.identity.yaml` (the identity overlay is new on live):
   - `run --rm --no-deps staff-signin-init` (row security V003, owner conversion in place)
   - `run --rm --no-deps identity-init` (creates `identity_synthetic_test`)
   - `run --rm --no-deps --entrypoint sh secrets-init /init/refresh-personas.sh` (job accounts, pilot roles)
   - `--profile tools run --rm --no-deps --entrypoint sh seed /init/refresh-ops-grants.sh`
   - `up -d --no-build --no-deps --force-recreate staff-signin oidc-issuer clinical-core audit-relay pharmacy-core m13-feed-relay web`
6. Scripts and logs are on the server: `/opt/medicuria/live-build-94811d579.{sh,log}`, `/opt/medicuria/live-swap-94811d579.{sh,log}`.

`upgrade.sh` takes one extra compose file only; live now needs three (`live`, `staff-signin`, `identity`), so use the scripts above as the model.

## Checked from outside

- Sign-in page 200 with the job cards; issuer discovery 200; readiness 6 of 6.
- Hospital director reads the order-flow settings (version 0, both on); Doctor is refused (403); Pharmacist queue and laboratory orders answer 200.
- Doctor, Doctor colleague, Specialist doctor, Nurse and Triage nurse jobs were put on the four live consultation points.

## Not done on live (and one item done later)

- (Done later the same day, owner said yes.) HR seed for the job accounts: backup `/opt/medicuria/backups/pre-hr-seed-202612101138`, then
  `seed-demo-roster.mjs` twice (42 staff SYNK-001..042 linked; 546 day shifts on 9-23 December, 24 December published) and
  `seed-demo-profiles.mjs` (17 clinical profiles, 75 credentials verified). 0 failed steps.
- No order, prescription or dispense was created on live as a test.
- The 18 services whose only change is an image label were not rebuilt.

## Roll back

Move `/opt/medicuria/current` back to `releases/1c73a8089`, retag the `:pre-94811d579` images as `:latest` and recreate the five services.
The V498 guards also accept the old behaviour, so the migration can stay. The old staff-signin image does not set the sign-in cell, so
after V003 it would read no rows: restore `signin_synthetic_test` from the backup if staff-signin itself must go back.

## Later the same day: web only, `998f3360f` then `7a2cd4ce1`

- `998f3360f` (PR 578): Doctor home queue beside results, seal watermark. Web only; release folder copied from `94811d579`.
- `7a2cd4ce1` (PRs 579, 581, 582 and the logo PR 580): compact row controls, one button colour set, queue on the list pattern,
  critical-alert banner, one font, clean cards, new logo. Web only. Backup before: `/opt/medicuria/backups/pre-33c306a27/all.sql.gz`.
  Release folder copied from `8b3d971a6` (itself from `998f3360f`) plus the changed files by `git archive`. No migrations.
- Releases `33c306a27` and `8b3d971a6` were built on the server but never made current.
- Check after the swap: `/login` 200 from outside; the new alert and font code is in the running web image. Not checked on live in a browser.
