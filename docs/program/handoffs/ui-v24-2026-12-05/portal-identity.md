# Patient portal: "identity could not be verified" — 5 December 2026

Status: cause found by reading code. Nothing run against the stack. Nothing committed. Sign-out added in web code, source tests only.

## Cause (confidence: high for 1, high for 2, both from source only)

1. **The portal service has no way to accept a patient session yet. It refuses every patient, always.**
   `services/portal-core/src/main/java/org/medicuria/portal/PatientPorts.java` lines 42-44: the only `PatientSessionResolver` in the whole repository is the default one, and it does `throw new Problem("patient_identity_unverified")`. No other class implements it (a repository-wide search finds the name in three files only: `PatientPorts.java`, `PatientApi.java`, `PortalTimeZoneApi.java`).
   `PatientApi.java` lines 25-32 call it for every `/api/v1/portal/me/**` route (home is line 45). `PortalPlatform.java` line 73 turns that code into HTTP 401.
   The web route passes 401 through unchanged (`apps/web/app/api/m18/patient/[...segments]/route.ts` lines 57-64), `classify` maps 401 to "signin" (`apps/web/lib/m18/patient-client.ts` line 33), and that shows the text in `apps/web/lib/m18/patient-i18n.ts` (`signin`).
   So this is not seed data, not a token or audience mismatch, and not a timeout. It is a missing piece of service code: the patient identity adapter (the code comments say it belongs to P03). The web side, the cookie (`__Host-synq_demo_patient`), the token (audience `medicuria-synthetic-portal`, permission `patient.self`, subject = the portal account id `PORTALACCT`) and the seeded account row are all consistent with each other; the service just never reads them.

2. **Second block, waiting behind the first: the seeded portal account is not active.**
   `deploy/synthetic/init/seed.sh` line 51 inserts the account without a status, so it gets the default `INVITED` (`services/portal-core/db/migration/V110__m18_portal_accounts_proxy_grants.sql` line 26). `PortalStore.decide` (`PortalStore.java` line 368) answers `ACCOUNT_NOT_ACTIVE` unless the status is `ACTIVE`. Once point 1 is solved, the home would load but every row would say "Not available (account not active)".
   This one is by design: staff must verify, then activate (`PortalStore.java` lines 169-191). The verifier may not be the inviter; the activator may be neither the inviter nor the verifier.

3. **Third block, for the health record only:** consent. `PatientPorts.java` line 45: the default `ConsentPort` always says no, so "Released results" would say "consent unverified" even for an active account. Appointments, messages and preferences do not need it for a patient's own records. Bills and free slots also have refusing defaults (lines 46-58).

The web message itself is correct for a 401, so no web mapping was changed.

The earlier "Loading for 8+ seconds" is not explained by this (a refusal answers at once). Not confirmed; a slow first call from portal-core to the sign-in service for its keys is one possible reason.

## Commands for the main session (read only)

Adjust the compose file flags to the ones the stack was started with.

```
# 1. Web has the cookie name and the portal address
docker compose exec web printenv MEDICURIA_PATIENT_SESSION_COOKIE MEDICURIA_PORTAL_API_ORIGIN

# 2. No adapter exists in source (expect 3 files, none with "implements")
git grep -n "PatientSessionResolver" -- services

# 3. The seeded account and its status (expect one row, status INVITED, subject_ref = the synthetic patient)
docker compose exec postgres psql -U postgres -d portal_synthetic_test -c "SELECT id,subject_ref,status,inviter_id,verified_by,activated_by,version FROM medicuria_portal.accounts"

# 4. What the service answers. In the browser, signed in as the patient: open developer tools, Network,
#    GET /api/m18/patient/home -> expect 401 {"error":"patient_identity_unverified"} in well under a second,
#    and the cookie __Host-synq_demo_patient present under Application > Cookies.
#    /api/m18/patient/time-zone must give the same 401 (same resolver).

# 5. Service log around that call (expect no stack trace, no database error)
docker compose logs --since 10m portal-core
```

If step 4 shows the cookie is missing, or a 503 instead of 401, the cause is different from the one above and this report is wrong for that stack.

## What I changed (web only)

Patient sign-out, which did not exist (confirmed: `/api/auth/logout` and `/api/operations/auth/logout` are staff only; nothing cleared the patient cookie).

- New `apps/web/app/api/m18/patient-logout/route.ts`: POST only. Requires the request origin to equal the configured site origin (`opsCheckOrigin`, the same check as the staff sign-out) and the header `X-Requested-With: synq-m18-patient` (the check the patient routes already use for every change; the patient has no CSRF cookie, so the staff CSRF-cookie check cannot be copied). Then it expires the patient cookie with the same attributes it was set with. It touches no staff cookie, takes no redirect target, calls nothing.
  This is safe without a server change because there is no server-held patient session: the cookie holds a token that lives 15 minutes at most. The staff operations sign-out works the same way. Limit: the token itself is not revoked, it only leaves the browser.
- `apps/web/components/m18/PatientPortal.tsx`: "Sign out" / "Se déconnecter" button at the right end of the brand bar, after the language list. It asks about unsent changes first, signs out, then goes to `/login`. If the server refuses, it stays and says so.
- `apps/web/lib/m18/patient-i18n.ts`: `signOut`, `signOutFailed` in English and French.
- `apps/web/components/m18/patient-portal.module.css`: `.signOut` (44px, outlined). Nothing removed.
- New test `tests/m18_patient_sign_out.test.mjs` (2 tests).

Tests run (`node --test`, source tests): `m18_patient_sign_out` 2 pass, `m18_patient_screens_frontend` 5, `m18_portal_frontend` 3, `m18_portal_navigation` 3, `m18_portal_page_docs` 4, `m18_portal_time_zone` 2. All pass.

## Proposal for the owner (NOT applied; needs a decision)

A. **Service work, required first (portal-core, P03 contract).** Add a real `PatientSessionResolver` bean. For the local stack the natural rule is: accept only a token whose permissions are exactly `patient.self`, take the subject as the portal account id, and take cell and facility from the token claims (`medicuria_cell`, `medicuria_facility`), with the same grant-expiry check staff tokens get. Every later check (account exists, account active, proxy grant, release, consent) already runs in `PatientStore.authorize`. For production this must come from the approved patient identity provider; `deploy/production/M33_AUTHORITY_COMMISSIONING.md` line 118 says the portal stays closed until then. This is new patient-facing access on a module under Issue #71 review, so it needs the owner's say.

B. **Activate the demo patient's account the proper way (no SQL).** The service steps exist: `POST /api/v1/portal/accounts/{id}/verify` (permission `m18:account_verify`, with an identity evidence reference) then `POST /api/v1/portal/accounts/{id}/activate` (permission `m18:account_activate`, a different person). The staff web proxy allows both (`apps/web/lib/m18/proxy-policy.ts` lines 4-6).
   Two gaps: (1) I found no staff screen that calls them; `ProxyAccessWorkbench` handles proxy grants only, so a hospital verifier has no button for this today. (2) In `deploy/synthetic/init/personas.catalog` (lines 65-66) only `portalverifier` holds both verify and activate, and the activator may not be the verifier. So with today's demo accounts activation cannot be finished. The owner needs a second activator persona (for example a "portal account activator" with `m18:read,m18:account_activate`) and a small "portal accounts" staff screen (list, verify, activate).

C. **If the owner prefers seed data for the one fictional patient instead**, the minimal idempotent SQL (portal database `portal_synthetic_test`, synthetic patient only; `:verifier` and `:activator` must be two different synthetic staff ids, both different from the inviter):

```sql
UPDATE medicuria_portal.accounts
   SET status='ACTIVE', verified_by=:'verifier', identity_evidence_ref='SYNTHETIC-SEED',
       activated_by=:'activator', version=version+1
 WHERE id=:'portalacct' AND status='INVITED';
```

   Not checked against the table's constraints, triggers or audit rules; it also skips the audit and outbox rows the real verify and activate steps write. Option B is the better one. No Health ID is created or changed by any of this: the account only points at the already seeded synthetic patient.

D. **Health record** stays closed until a real M32 consent adapter exists. Do not replace the refusing default with "always yes".

## Not verified

- Nothing was run on the stack: the 401 body, the cookie, the account row and the service log are predictions from source.
- No web build, so the new route and button are not type-checked and not seen on screen; browser tests not run.
- The host and origin the route sees behind the local TLS edge: the staff sign-out uses the same origin check and works there, so it should hold.
- Whether `/login` is the wanted landing page after patient sign-out.
- French wording needs a native read.
- The cause of the earlier 8 second "Loading".
