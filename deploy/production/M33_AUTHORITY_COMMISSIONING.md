# M33 connections and first administrators

Role approval (M33-S03), accounts, privileges, sessions and break-glass read and write the identity database through the web server. This page gives the two connections, the first administrators and the authority tables that no screen writes.

## Web connections

The chart passes them when `web.opsOidc.clientId` is set and `web.m33.enabled` is true (default). Without the staff client every one of these routes answers 503 in any case.

| Secret | Login may set only | Used by |
| --- | --- | --- |
| `web/identity-admin-dsn` | `medicuria_identity_admin_runtime` | M33-S03 grants and role profiles |
| `web/identity-m33-screens-dsn` | `medicuria_identity_m33_screens_runtime`, `medicuria_identity_break_glass_runtime` | M33-S01, S02, S04, S06, S07 and G-S09 |

Format: `postgresql://LOGIN:URL-ENCODED-PASSWORD@HOST:PORT/DATABASE`. Add no `?` options: the route refuses them, because `sslmode` there would replace the certificate check. The server name is always verified against `shared/db-ca-pem`. The host must be inside `database.cidrs` and the port must be `database.port`. The network policy opens nothing else.

The DBA first applies the identity scripts as one non-superuser owner, in this order: `staff_sessions_v1.sql`, `workforce_grant_admin_v1.sql`, `workforce_grant_revocation_reason_v1.sql`, `workforce_grant_feed_reader_v1.sql`, `hospital_role_profiles_v1.sql`, `break_glass_v1.sql`, `break_glass_audit_reader_v1.sql`, `m33_screens_v1.sql`, `m33_p03_session_registry_v1.sql`, `authority_commissioning_v1.sql`. Each file names the NOLOGIN roles it needs. Then the two logins (example names; set passwords with `\password`):

```sql
CREATE ROLE site_m33_admin LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
GRANT medicuria_identity_admin_runtime TO site_m33_admin WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;
CREATE ROLE site_m33_screens LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
GRANT medicuria_identity_m33_screens_runtime, medicuria_identity_break_glass_runtime TO site_m33_screens WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;
GRANT CONNECT ON DATABASE medicuria_identity TO site_m33_admin, site_m33_screens;
```

Read-only preflight in the web pod. Exit 0 means both logins are separate, restricted, on a primary and have the expected functions and no table writes:

```sh
kubectl exec deploy/web -- node /app/services/identity/sync/m33_web_check.mjs
```

| Code | Check |
| --- | --- |
| `not_configured` | The secret is absent or has `?` or `#` in it |
| `unavailable` | Network, host name, certificate, password |
| `login_not_restricted` | Role attributes, memberships, standby server |
| `grants` | The identity scripts above |
| `distinct_logins_required` | Both secrets name one login |

## First administrators: two named people

The product seeds no administrator. `authority_commissioning_v1.sql` lets two database operators add them. One proposes and the other confirms within 24 hours. The database refuses the same login and the same person name on both sides. It records the login, name, time and content in an append-only hash chain. The DBA who can create both logins remains a trusted person: give each login to a different named person and keep the written appointment.

1. The DBA creates the role and one personal login for each of the two operators:

```sql
CREATE ROLE medicuria_identity_commissioner NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE ROLE op_first LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE ROLE op_second LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
GRANT medicuria_identity_commissioner TO op_first, op_second WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;
```

2. The first operator, in `psql` with `sslmode=verify-full`, proposes. `person` is the staff identifier that the identity provider puts in the session of that administrator:

```sql
BEGIN;
SET LOCAL ROLE medicuria_identity_commissioner;
SELECT set_config('medicuria.cell','CELL-UUID',true), set_config('medicuria.facility','FACILITY-UUID',true);
SELECT medicuria_identity.propose_authority(gen_random_uuid(),'CELL-UUID','FACILITY-UUID','GRANT_ADMIN',
 '{"person":"STAFF-UUID","request":true,"approve":false,"revoke":false,"active":true,"validUntil":"DATE-TIME"}',
 'Appointment letter reference','Full name of the first operator');
COMMIT;
```

3. The second operator compares the proposal with the appointment and confirms. `false` instead of `true` rejects it:

```sql
BEGIN;
SET LOCAL ROLE medicuria_identity_commissioner;
SELECT set_config('medicuria.cell','CELL-UUID',true), set_config('medicuria.facility','FACILITY-UUID',true);
SELECT commissioning_id,kind,payload,reason,proposed_person FROM medicuria_identity.authority_commissionings WHERE status='PENDING';
SELECT medicuria_identity.decide_authority('PROPOSAL-UUID','CELL-UUID','FACILITY-UUID',true,'Full name of the second operator');
COMMIT;
```

4. Repeat for a second administrator with `approve` and `revoke`. One person cannot hold `request` and `approve`, so role approval needs at least two administrators. They then install the standard role profiles on M33-S03 and approve staff there.
5. Withdraw a person with a new proposal that has `"active":false`. After commissioning, set both operator logins to `NOLOGIN` until the next change. An authority lasts at most 400 days, so the two operators renew it every year. 400 days is an engineering choice: one year and a margin.

| Kind | Payload keys | Opens |
| --- | --- | --- |
| `GRANT_ADMIN` | `person`, `request`, `approve`, `revoke`, `active`, `validUntil` | Grants and role profiles |
| `SCREENS_ADMIN` | `person`, `onboard`, `verify`, `requestPrivilege`, `approvePrivilege`, `revokeSession`, `active`, `validUntil` | Accounts, privileges, sessions |
| `BREAK_GLASS_AUTHORITY` | `person`, `request`, `review`, `active`, `validUntil` | Break-glass request or review |
| `BREAK_GLASS_PERMISSION` | `code`, `active` | Which permissions break-glass may give. Privacy and clinical governance decide |
| `BREAK_GLASS_REVIEW_SHIFT` | `shift` (UUID), `from`, `until` | Due time in the review queue |
| `PERMISSION` | `code`, `active` | A permission outside the standard role profiles |
| `ROLE_CODE`, `PROCEDURE_CODE` | `code` | The choices on M33-S02 and M33-S04 |

Every key is required. Booleans are JSON booleans. `request` with `approve`, `onboard` with `verify`, `requestPrivilege` with `approvePrivilege`, and break-glass `request` with `review` are refused for one person. A catalog code cannot be removed. `PERMISSION` and `BREAK_GLASS_PERMISSION` can be made inactive.

## Every authority table without a screen

| Table | Unusable while empty | Who fills it |
| --- | --- | --- |
| `medicuria_identity.admin_authorities`, `permission_catalog` | Grant request, approval, revocation, role profiles | The two operators, as above |
| `medicuria_identity.m33_authorities`, `m33_role_catalog`, `m33_procedure_catalog` | Accounts, privileges, session revocation | The two operators |
| `medicuria_identity.bg_authorities`, `bg_eligible_permissions` | Break-glass request and review | The two operators, on the governance decision |
| `medicuria_hr.gate_authorities` | M24 gate attendance | Two operators with `commissioning/m24_gate_authority.sql`, see [M24 gate attendance](../../docs/deployment/M24_GATE_ATTENDANCE.md) |
| `medicuria_referral.authority_proofs` | M16: no referral can be created, because a consent proof is required | Two people through `/api/v1/referrals/evidence` (`m16:evidence_request`, `m16:evidence_issue`), on login `medicuria_referral_evidence_issuer` (R001) |
| `medicuria_privacy.authority_evidence` | M32 directive verification and activation | Two people through `/api/v1/privacy/evidence` (`m32:evidence_request`, `m32:evidence_issue`), on login `medicuria_privacy_evidence_issuer` (R001) |
| `medicuria_operations.mortuary_authority_evidence` | M27 custody and release steps | Two people through `/api/v1/operations/M27/authority-evidence` (`m27:evidence_request`, `m27:evidence_issue`), on login `medicuria_operations_evidence_issuer` (R001, R002) |

The last three are legal or clinical evidence about one patient or one body. Nothing is pre-filled, and a DBA must not type them in. Since 4 December 2026 each has a two-person issuer: one person records the external reference, a different person issues it, and the issuer login may insert only a row that matches that pending request. Each issued row is signed with Ed25519 and audited with an outbox event in the same transaction. Revocation is the only later change. Every issuer stays closed until the hospital provides all of these:

- the issuer login with its own password, which the service reads from `MEDICURIA_REFERRAL_EVIDENCE_ISSUER_*`, `MEDICURIA_PRIVACY_EVIDENCE_ISSUER_*` or `MEDICURIA_OPS_EVIDENCE_ISSUER_*`;
- a private key from the secret store at `MEDICURIA_M16_EVIDENCE_SIGNING_KEY_FILE`, `MEDICURIA_M32_...` or `MEDICURIA_M27_...` with its `..._KEY_ID`, and the public key published to the verifiers;
- the facility settings `mXX.evidence.issuers` and `mXX.evidence.maxValidityDays`, each proposed by one `mXX:evidence_configure` holder and approved by another;
- the three permissions for the right staff, granted through M33.

The issuer attests that two authorized people reviewed an external reference. It does not inspect the external document, and it does not replace the responsible authority.

## Other web variables

Every server-side variable of the web code was compared with the chart on 3 December 2026.

- Fixed: the two connections above, and `MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS`, which was passed only with `web.identity`. Without it no exchanged clinical token was cached.
- From the hospital's identity provider: `web.opsOidc.clientId` with its secret, and `web.identity.*`. Without the first, every staff route answers 503.
- From an approved patient identity provider: `MEDICURIA_PATIENT_SESSION_COOKIE` (M18 patient portal). The chart has no value for it. The portal stays closed.
- From the PACS supplier: `imaging.pacs.*`, which also sets `MEDICURIA_M12_PACS_VIEWER_ORIGIN`.
- Follow from the service being enabled: `MEDICURIA_<SERVICE>_API_ORIGIN` and `_OIDC_AUDIENCE`. Fleet, HR, nutrition and pharmacy are absent while their service is off.
- Issue #71: `MEDICURIA_Mxx_ENABLED` and `_AUTHORIZATION_REF` through `gatedModules`.
- Never supplied: the `MEDICURIA_ALLOW_*` development switches.

## Not proven

No cluster, hospital identity database, identity provider or real administrator has used this. Tests use a disposable PostgreSQL 18.6 server and rendered chart files.
