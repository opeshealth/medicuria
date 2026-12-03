# clinical-core production composition root (2026-11-09)

Entry point: `org.medicuria.production.ProductionCompositionRoot.main`. Engineering evidence only; no production, clinical or security acceptance is claimed and every acceptance status stays `unverified`. Key custody, the M32 decision source and the care-relationship source are external inputs that do not exist yet (see "Still needed").

## What it serves

| Area | Routes | Notes |
| --- | --- | --- |
| Health | `/health/live`, `/health/ready` | ready needs a current keyset and both databases. The body carries `bedProjection` (worker state and lag); a late projection does not make the service unready |
| Registry (M01) | `/api/v1/clinical/patients[...]` | posture comes from the roster |
| Triage (M03) | `/api/v1/triage/...` | intake, commands, reads, worklist views, annotations, emergency intake, acuity policy |
| Longitudinal (M04/M05/M06) | `/api/v1/clinical/patients/{p}/encounters/{e}/...` | plus `POST .../provision`, the production onboarding route |
| Beds and ADT (M04) | `/api/v1/clinical/wards`, `/beds`, `/bed-assignments`, `/encounters/{e}/bed*`, `/adt/...` | placement guarded by encounter state and M01 patient gate |
| Diagnoses, attachments (M05) | `/api/v1/clinical/encounters/{e}/diagnoses`, `/attachments`, `/authority-grants` | |
| Observation governance (M06) | `/api/v1/clinical/observation-policies`, `/observation-quarantine` | reviewed policies apply; M37 escalation is not wired, so a critical-flagged capture is refused |
| Allergies (M07), imaging (M12) | allergy routes, `/api/v1/imaging/...` | always mounted; answer 503 `module_not_authorized` unless `MEDICURIA_M0x_ENABLED=true` AND `MEDICURIA_M0x_AUTHORIZATION_REF` are both set. M12's PACS and scheduling ports are the refusing defaults |

Nursing (M10) is mounted at `/api/v1/clinical/nursing/...` behind `MEDICURIA_M10_ENABLED` and `MEDICURIA_M10_AUTHORIZATION_REF`. No M24 shift-feed fetcher exists, so it uses `ShiftAuthority.UNAVAILABLE` and shift-bound commands are refused even with the gate open.

Not mounted: `ClinicalHttpGateway` (`/api/v1/facility/context`, `/api/v1/patients/{id}`) needs an `ApprovedPolicy` that is not supplied; the registry routes cover patient reads.

The router dispatches on each handler's own route pattern. There is no prefix fall-through: an unclaimed path is a 404, and a test checks that a sample of every route has exactly one owner.

## Configuration

Missing or invalid values refuse start with a stable code and exit status 78, before a port is bound.

| Variable | Required | Meaning |
| --- | --- | --- |
| `MEDICURIA_DEPLOYMENT_PROFILE` | yes | exactly `production` or `nonproduction` |
| `MEDICURIA_CELL_ID`, `MEDICURIA_CELL_TENANT_ID` | yes | canonical UUIDs. One process serves one tenant, because grant rows carry no tenant |
| `MEDICURIA_CLINICAL_BIND`, `MEDICURIA_CLINICAL_PORT` | yes | explicit address; wildcards refused. Plain HTTP: TLS terminates at the cell edge |
| `MEDICURIA_CLINICAL_DB_URL`, `_USER`, `_PASSWORD` | yes | login must be NOSUPERUSER, NOBYPASSRLS, NOCREATEROLE, NOCREATEDB (verified at start). `production` requires `sslmode=verify-full` |
| `MEDICURIA_ROSTER_DB_URL`, `_USER`, `_PASSWORD` | yes | a login that may `SET ROLE medicuria_identity_grant_feed_reader` |
| `MEDICURIA_OUTBOX_DB_URL`, `_USER`, `_PASSWORD` | no | login of the `medicuria_outbox_dispatcher` role. Unset: the bed projection worker does not run, and readiness and the bed board report `NOT_RUNNING` |
| `MEDICURIA_OIDC_ISSUER`, `MEDICURIA_OIDC_AUDIENCE` | yes | HTTPS issuer; `production` allows no explicit port |
| `MEDICURIA_OIDC_JWKS_URI` | yes | same origin as the issuer, under its path, ending `/jwks`, `/jwks.json` or `/certs` |
| `MEDICURIA_OIDC_JWKS_PINS` | yes | `kid=rfc7638-thumbprint[,...]` |
| `MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS` | yes | longest time since login (`auth_time`) that a token is admitted, a positive whole number of seconds. Missing or invalid: start refused. There is no default and no documented policy value: the hospital's session owner must set it. Also set it on the web BFF, which otherwise does not cache clinical tokens |
| `MEDICURIA_KMS_PROVIDER` | yes | a registered `ClinicalKmsProvider.Factory` name. `production` refuses anything not `productionGrade()` |
| `MEDICURIA_KMS_LONGITUDINAL_KEY_ID`, `_TRIAGE_KEY_ID`, `_FINGERPRINT_KEY_ID`, `_QUARANTINE_KEY_ID` | yes | active key per purpose |
| `MEDICURIA_KMS_RETIRED_KEY_IDS` | no | ids that may still be opened |
| `MEDICURIA_NOTE_SIGNING_CODES` | no | `note.sign=CODE\|CODE;note.cosign=CODE`. Unset: every signature refused |
| `MEDICURIA_M32_PROVIDER`, `MEDICURIA_CARE_SCOPE_PROVIDER` | no | a registered port name. Unset: the port refuses (a warning is logged). Set but not loadable: start refused |

Non-production key adapter: `MEDICURIA_KMS_PROVIDER=file-nonprod`, `MEDICURIA_NONPROD_KMS_ACK=I-ACKNOWLEDGE-THESE-KEYS-ARE-NOT-CUSTODIED`, and exactly one of `MEDICURIA_NONPROD_KMS_KEYS` (`id=base64;...`) or `MEDICURIA_NONPROD_KMS_KEYS_FILE`. Key ids must start `nonprod-`. Refused under the `production` profile.

Real adapters plug in through `java.util.ServiceLoader` (`ClinicalKmsProvider.Factory`, `ConsentEvidencePort.Factory`, `PatientCareScopePort.Factory`).

## Token profile

RS256, header exactly `alg`, `typ` (`at+jwt`), `kid`. Flat claim object with string `aud`. Required: `iss aud sub tenant_id facility_id jti iat nbf exp auth_time mfa`; `azp sid scope client_id` are tolerated; anything else is refused. `sub`, `tenant_id` and `facility_id` are canonical UUIDs. `mfa` must be true. `OidcTemporalFence` applies: token lifetime is at most one hour and `exp` is enforced as before, while `auth_time` must not be in the future or older than `MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS`. Token freshness and login age are separate limits. An IdP that cannot emit this flat shape needs a token-exchange step, which is not built.

A key is accepted only if its kid is pinned and its thumbprint matches. A pinned kid with a different key fails the whole document. IdP key rotation therefore needs a configuration change. The keyset refreshes hourly; after a failed refresh the last good set stays valid for at most 6 hours, then every token is refused.

Revocation is enforced by reading `workforce_grants_feed` on every admission, with no cache. `jti` replay is not tracked, because bearer tokens are reused within their lifetime.

## Findings carried over

* The clock is truncated to microseconds in the root (the case audit chain hashes instants PostgreSQL stores at microsecond precision). A test boots with a clock that has nanoseconds and runs two commands on one encounter.
* `workforce_grants` has no patient list. `TrustedAccessContext.permittedPatientIds` needs its own source, hence `PatientCareScopePort`.
* `hospital_facilities` is not readable by the runtime role, so the grant row is the evidence that an actor's facility belongs to the cell.

## Still needed

| Item | Blocks | Input required |
| --- | --- | --- |
| Real `ClinicalKmsProvider` | the `production` profile starting at all | KMS/HSM product, credentials, key hierarchy |
| `ConsentEvidencePort` adapter | longitudinal, triage, provisioning | M32 purpose vocabulary, legal-basis mapping, service-to-service authentication to `/api/v1/privacy/authorization/evaluate` |
| `PatientCareScopePort` adapter | same routes | an authoritative care-relationship source |
| M24 shift-authority fetcher | shift-bound M10 nursing commands | authenticated service call to `/api/v1/hr/shift-authority` |
| M37 escalation adapter | recording values that breach a reviewed critical policy | M37 integration |
| `MEDICURIA_NOTE_SIGNING_CODES` | note signing | hospital credentialing codes (V046 registry) |
| Connection pool | load; each request opens connections through `DriverManager` | deployment sizing decision |
| Packaging | shipping an image; the pom builds classes only | deployment decision |
| Independent security review of this root | any enablement | reviewer |
