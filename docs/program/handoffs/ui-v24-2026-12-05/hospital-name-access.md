# Hospital name for every staff member — 5 December 2026

Status: source written, **not compiled, not built, not applied to the running stack**. The Java was written without a compiler; the
first real check is the operations-core image build in step 2 below.

## The problem

`GET /api/operations/proxy/M29/facility-profile` answered 403 `service_access_denied` for nurse, ward manager, receptionist,
pharmacist, laboratory, imaging, HR and health-programmes roles. Their top bar and printouts had no hospital name.

Cause, in two layers:

1. The identity provider refuses an operations token to an account with no operations entitlement
   (`deploy/synthetic/oidc-issuer/Issuer.java`, `invalid_target`). The web BFF turns that into 403
   (`apps/web/lib/service-token-exchange.mjs`).
2. Even with a token, operations-core refuses a token that holds no operations module permission
   (`ModuleGrants.owned`: `grant_denied`), and then needs a current row in `medicuria_operations.workforce_grants`
   (`WorkforceAdmission`).

## Decision

A dedicated read-only display route, plus the operations audience with **no permission** for every staff account.

- New route `GET /api/v1/operations/M29/facility-profile/display`. It needs a verified operations token that names a cell and a
  facility. It needs no module permission and no workforce grant. It returns `configured`, the display `values` and `timeZone`.
- Every staff account gets the operations audience with an empty permission list. That token opens the display route and no
  other: every other operations route goes through `OperationsActor` or `BillingAdmission`, and both refuse an empty permission
  list before they read anything.

Why this and not the other options:

- Option (a) as written (an admitted grant with zero permissions) cannot exist: `ModuleGrants.owned` refuses an empty list for
  all of the roughly 190 admitted handlers. Making it work means either loosening that check everywhere, or inventing a marker
  permission and a workforce grant row for every nurse and clerk. An admitted grant then also reaches every handler that checks
  admission only. Two are confirmed: `GET /api/v1/operations/catalog` and the full `GET /api/v1/operations/M29/facility-profile`
  (which also gives who changed the profile and when). The other handlers were sampled, not all read, so option (a) would have
  needed a full audit first. It would also make every staff member depend on a shift-bounded operations roster row just to see
  the hospital name.
- A BFF-only route with its own service account would have to decide the caller's facility inside the web tier. Today only the
  services verify tokens; the display route keeps that rule.
- The authority documents (`docs/authority/`) say nothing about how shared facility identity is served; I searched them for
  the profile, the hospital name and the letterhead and found no text.

What the display route gives, and what it does not:

| Given to every signed-in staff member | Kept behind the workforce grant |
|---|---|
| hospital name, city, address, phone and email printed on documents, logo, seal | profile version |
| default language, default currency, date format, time format, time zone | who changed the profile, and when |
| | change history (`m29:read`) |
| | changing the profile (`m29:settings_manage`) |

Email and default currency are in the list on purpose: the email is the one printed on documents, and the currency is shown on
every money screen. Say so if either should be held back; it is a one-line change in `FacilityDisplayApi`.

Safety properties kept:

- Signed-out caller: refused by the security filter chain (401) before any code of ours runs.
- Facility and cell come only from the verified token. The route takes no parameter, header or body; the web proxy refuses any
  query string on it (`unsupported_filter`).
- Rows are still read through `OperationsStore.scoped` as the restricted runtime role under FORCE RLS. No migration, no new
  grant, no policy change.
- The member carries an empty permission set even when the token holds permissions, so `history` and `change` refuse it
  (`capability_denied`).
- Nothing is written, so there is no new audit event. Changes are audited as before.
- Patient portal accounts get nothing: they are skipped by the provisioning script and the issuer keeps refusing them.

One thing that is different from the other operations routes, on purpose: the display route does **not** check the operations
roster or shift. Whether a person still belongs to the hospital is decided by the identity provider when it issues the token
(15 minutes at most). A staff member who is off shift can still read the hospital name.

Not changed: the navigation. An operations token with no permission still shows operations work areas as "not your role"
(`module-status.mjs` reads the permission list), exactly as the 403 did.

## Files changed

Service (operations-core):

- `services/operations-core/src/main/java/org/medicuria/operations/FacilityMembership.java` — new
- `services/operations-core/src/main/java/org/medicuria/operations/FacilityDisplayApi.java` — new
- `services/operations-core/src/main/java/org/medicuria/operations/FacilityProfileService.java` — comment on `current` only
- `services/operations-core/src/test/java/org/medicuria/operations/FacilityDisplayAccessTest.java` — new
- `services/operations-core/src/test/java/org/medicuria/operations/FacilityMembershipTest.java` — new
- `services/operations-core/src/test/java/org/medicuria/operations/FacilityProfilePgTest.java` — one new case

Web:

- `apps/web/app/api/operations/proxy/[...segments]/route.ts` — the display route is allowed for GET
- `apps/web/lib/m29/facility-settings.ts` — `readFacilityProfile` reads the display route

Local stack:

- `deploy/synthetic/init/staff-display-access.sh` — new
- `deploy/synthetic/init/secrets.sh` — runs the script on every fresh start

Contract, register, CI and tests:

- `contracts/openapi/medicuria-operations-m29-facility-profile-v1.json` — the display path and `DisplayProfile`
- `registers/acceptance/modules/M29.json` — one `implementationProgress` entry, engineering evidence only
- `.github/workflows/unwired-tests.yml` — runs the new node test
- `tests/hospital_display_profile_access.test.mjs` — new
- `tests/m29_facility_settings.test.mjs`, `tests/test_m29_facility_profile_openapi_parity.py` — extended
- `tests/hr_attendance_capture_persistence.browser.mjs`, `tests/workspace_recommendations.browser.mjs` — stub address only

Not touched: `Issuer.java` (it already accepts an audience with no permission), every migration, `apps/web/components/`,
`apps/web/app/portal/`, `apps/web/lib/app-shell/`, `apps/web/lib/dashboards/`, anything named specialty. The settings screen
(`components/m29/FacilitySettings.tsx`) still reads the full profile with its own permission.

## Tests

Run on 5 December 2026:

| Test | Result |
|---|---|
| `node --test tests/hospital_display_profile_access.test.mjs` | 9 of 9 |
| `node --test tests/m29_facility_settings.test.mjs` | 8 of 8 |
| `python tests/test_m29_facility_profile_openapi_parity.py` | 5 of 5 |
| 31 node test files that read the changed sources | 183 pass, 5 fail: the 5 need `react`, which is not installed on this machine |
| `python tools/verify_module_acceptance.py` | no errors |

The new node test runs the real provisioning script on a throw-away personas file and the real proxy route with a stubbed
identity and upstream. The script was run with Git Bash tools (gawk); the stack image uses mawk, which was not tried.

Written and **not run** (no compiler and no database in this session):

- `FacilityDisplayAccessTest` — real security chain: signed-out refused; a member with no permission reads the display values of
  the token's facility; facility named in the query or a header is ignored; the full profile, history and change answer
  `grant_denied`.
- `FacilityMembershipTest` — scope from the token, no permission carried, bad identities and lifetimes refused.
- `FacilityProfilePgTest`, new case — on PostgreSQL: another facility and another cell see nothing; history and change refused;
  nothing written.
- The web type check (the web image build is the type check) and the two browser tests.

Not checked at all: the route on the running stack, the screens of the roles that were refused, and printouts.

## Apply to the running stack without losing data

Do **not** run `up.sh` or `e2e/up-e2e.sh`: both start with `down -v`. Do **not** run `secrets.sh` again: it makes new account
ids. Nothing below touches the database or removes a volume. No database row is needed.

These commands were written from the compose files and `upgrade.sh`. **None of them has been run.** Read each one before using it.

Work in `deploy/synthetic` of this worktree, in Git Bash, with the same `MEDICURIA_SYNTHETIC_*` environment the stack was started
with. One build at a time.

```
cd deploy/synthetic
export MSYS_NO_PATHCONV=1
DC="docker compose -f compose.yaml -f compose.e2e.yaml"
```

1. **Run the Java tests first** in the usual lane (one `local_ci.py` run at a time): `FacilityDisplayAccessTest`,
   `FacilityMembershipTest`, `FacilityProfilePgTest`. Fix what fails before going on.

2. **Rebuild and swap operations-core, then web.** `upgrade.sh` builds both before it swaps anything, so a compile error
   changes nothing.

   ```
   bash upgrade.sh operations-core web
   ```

   Keep this order. The new web reader asks for the display route; with the old operations-core it would get 404 and show no
   hospital name to anyone. After this step nothing has changed for staff yet: roles that were refused are still refused.

3. **Keep a copy of the accounts file**, outside the repository.

   ```
   $DC exec -T oidc-issuer cat /run/medicuria/personas.txt > "$HOME/personas-before-display-access.txt"
   ```

   The file holds account ids, not secrets. Do not commit it.

4. **Add the entitlement in place.** This runs the new script against the existing secrets volume. It changes the last field of
   staff lines only; it checks that every account id, name and scope is unchanged, or changes nothing.

   ```
   $DC run --rm --no-deps --entrypoint sh secrets-init /init/staff-display-access.sh /secrets
   ```

   Expected last line: `staff display access: N account(s) given the display entitlement`. Running it again prints 0.

5. **Restart the identity provider** so it reads the file. A restart, not a rebuild.

   ```
   $DC restart oidc-issuer
   ```

   Signing keys are unchanged, so people stay signed in. Someone in the middle of signing in has to start again. For a few
   seconds services cannot get tokens and screens may show "not available".

6. **Check.** Sign in as nurse, receptionist, pharmacist, laboratory technician, radiographer, HR manager and a programmes
   role:
   - the top bar shows the hospital name; a printout carries the name and seal;
   - `GET /api/operations/proxy/M29/facility-profile/display` answers 200 with `configured`, `values`, `timeZone` only;
   - `GET /api/operations/proxy/M29/facility-profile` and `.../history` answer 403 `grant_denied` for these roles;
   - `GET /api/operations/proxy/M21/items` answers 403 for these roles;
   - the menu of these roles is the same as before;
   - the facility administrator can still open and save Facility settings; procurement, stores and billing still work.

Containers: operations-core and web are rebuilt and swapped; oidc-issuer is restarted; nothing else is touched. No database
container, no init job, no seed.

Undo: put the saved file back and restart the identity provider. The new route can stay; without the entitlement it is as
closed as before.

```
$DC run --rm --no-deps -T --entrypoint sh secrets-init -c 'cat > /secrets/issuer/personas.txt' < "$HOME/personas-before-display-access.txt"
$DC restart oidc-issuer
```

## For a real identity provider

The local script only edits the synthetic issuer's file. In production the hospital's identity provider must issue every staff
account an operations-audience token with the account's cell and facility and an empty `medicuria_permissions` list. No
operations roster row is needed for it. Patient accounts must not get that audience.
