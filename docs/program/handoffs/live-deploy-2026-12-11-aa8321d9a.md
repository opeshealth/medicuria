# Live deploy 2026-12-11, main aa8321d9a

Contents: mass-casualty casualty board (PR 605): operations-core, migration V505, pilot-role permissions.
PR 608 (phone fixes, merged later as b90899441) changes no server file and needs no deploy.

## Database (by hand, demo first)
operations V505__m29_mass_casualty_board.sql: run with ROLLBACK first, then for real, on both. Two new tables, both ENABLE and FORCE row security.

## Backups
- Demo: D:/MedicuriaBackups/pre-aa8321d9a-202612111102/all.sql.gz (complete)
- Live: /opt/medicuria/backups/pre-aa8321d9a-202612111121 (all.sql.gz complete, secrets.tgz)

## Services
operations-core rebuilt and swapped on both; personas refreshed; operations grants 167. Web unchanged (built from 0f4530233).
Live: /opt/medicuria/current -> releases/aa8321d9a; readiness 1 of 1.

## Checks
- Demo: 75 screens as 3 job accounts, all 200, 0 CSP violations, 0 page errors. Casualties address 401 without a token.
- Live: /login 200, /api/health 200, casualties and emergency-status 401 without a token; screen run and log count are in the session report.

## Not checked
Casualty board not used signed in, by a person or on a phone. No write on live.
