# Live deploy hand-off — main 23d0910a4 (9 December 2026)

Deploy app.medicuria.com from `origin/main`. The local synthetic demo already runs this build. All 12 rebuilt services report ready and healthy.

## Checks already run

- `npx tsc --noEmit -p apps/web` is clean.
- Java 25 test-compile is clean for clinical, operations, pharmacy, portal, insurance, referrals, specialty, nutrition and analytics.
- Node tests: 39 failing, against a baseline of 131. Most are PostgreSQL-only suites or older catalogue pins.

## Steps, in order

1. **Apply the migrations.** There is no tracking table, so run each file once with psql as the admin role, in the order listed.

   | Database | Files |
   |---|---|
   | clinical | V471, V472, V473, V474, V480, V481, then R471, R472, R481 (`db/runtime-authority`) |
   | operations | V441, V442, V443, V444 |
   | insurance | V134 |
   | pharmacy | V008 |
   | portal | V117 |
   | referrals | V007 |
   | specialty | V107 |
   | identity | `hospital_role_profiles_v2.sql`, after v1 |

2. **Rebuild and swap the services.** Run `deploy/synthetic/upgrade.sh` with these services: `oidc-issuer clinical-core operations-core pharmacy-core portal-core insurance-core referrals-core specialty-core nutrition-core analytics-core web`.
   - `package-lock.json` was regenerated because the root workspaces include the mobile apps again. Without it, `npm ci` in the web image fails.

3. **Refresh the personas and grants**, only on a stack that uses the synthetic personas:
   1. `docker compose … run --rm --no-deps --entrypoint sh secrets-init /init/refresh-personas.sh`
   2. `docker compose … --profile tools run --rm --no-deps --entrypoint sh seed /init/refresh-ops-grants.sh`
   3. Restart `oidc-issuer` and `clinical-core`.

4. **Optional environment variables for the lab critical-result sweep.** The sweep stays off unless all three are set:
   - `MEDICURIA_M11_CRITICAL_SWEEP_ACTOR_ID`
   - `MEDICURIA_M11_CRITICAL_SWEEP_FACILITIES`
   - `MEDICURIA_M11_CRITICAL_SWEEP_SECONDS` (30–900)

5. **Never set `MEDICURIA_SYNTHETIC_IN_PROCESS` on a live server.** It enables an in-process synthetic sign-in.

## Open for the owner

- **Draft PR #545** (`repair/clinical-workspaces-dec08`): no current session opened it.
- **Dependabot PR #544:** bumps `actions/setup-node` in about 100 workflow files.
- **Portal currency names** need an approved portal-to-operations service identity. Until then patients see the ISO code.
