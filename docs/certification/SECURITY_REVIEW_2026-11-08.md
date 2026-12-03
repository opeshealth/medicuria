# MEDICURIA security review against OWASP ASVS 4.0 Level 2 and CWE Top 25

Date: 2026-11-08. Base: origin/main 3cce8b8f06071d246d0303ed03a8f1f286ae8490. Reviewer: original Claude (automated code review, one pass).

This is an engineering code review. It is NOT a penetration test, NOT an ASVS certification, and does not make any module "verified". All module acceptance statuses stay `unverified`.

Scope: BFF routes under `apps/web/app/api/**` for M01-M06 and M21-M27, proxy-policy libs, Java HTTP handlers/services in clinical-core, operations-core, scheduling-core, nutrition-core, referrals-core, hr-payroll-core, SQL migrations and runtime-authority overlays, CI workflows and fixtures. Modules M14-M20 (except M16 BFF) and M28-M40 are owned by the other Claude: findings there are reported, not fixed.

Method: reading the code; static greps (SQL concatenation, header trust, logging, secrets); a real-database every-table check (all migrations of six services applied to PostgreSQL 18.6 in container `m26-pg`, databases `sec_*`, then `pg_class.relrowsecurity/relforcerowsecurity` and `pg_proc.prosecdef` queried); `npm audit --package-lock-only --omit=dev` (registry reachable); targeted tests.

## Summary

| ID | ASVS | Finding | Sev | Status |
|----|------|---------|-----|--------|
| F-01 | 5.1.4 / 5.2.1 (CWE-176) | Shared closed-body parser (`PatientRegistryHttpHandler.parse`, used by the registry, diagnosis, bed, ADT, attachment-authority, observation-governance and emergency-intake handlers) decoded request bytes with lenient `new String(..., UTF_8)`: malformed UTF-8 was silently replaced by U+FFFD and stored in clinical records | Medium | Fixed in this PR |
| F-02 | 13.2.6 / 4.3.x (CWE-400) | Eight BFF proxies (registry, beds, diagnoses, referrals, scheduling, nutrition, hr, operations) checked `Content-Length` (absent for chunked requests) then buffered the whole body with `request.text()` before the size check | Medium (DoS) | Fixed in this PR |
| F-03 | 13.2.6 (CWE-400) | `apps/web/app/api/m33/grant-admin/[...segments]/route.ts` has the same unbounded `request.text()` pattern; also the registry-style proxies of other owners (audit, content, fleet, integrations, m18, offline, privacy, reliability) | Medium | OPEN, other owner (M14-M20, M28-M40); same helper `lib/bounded-body.ts` can be applied |
| F-04 | 1.14 / 14.2 | `npm audit --omit=dev`: 15 advisories (2 high: `image-size`, `postcss`; 12 moderate), all transitive of the mobile `expo` dependency or build tooling, no critical | Low-Med | OPEN: fix needs `expo` major bump (breaking); not applied; needs owner decision |
| F-05 | 14.1 | `mvn dependency-check` not run: no `mvn` in PATH and the OWASP plugin database needs network; Java dependencies are pinned through the Spring Boot 4.1.2 parent only | Info | OPEN: run in CI with NVD access |
| F-06 | 1.14 | operations-core has two migrations numbered V030 (`V030__m23_safety_holds.sql`, `V030__m29_publication_effective_dating_immutability.sql`). Flyway is disabled in `application.yml` and the repo's own applier sorts files, so there is no live collision, but any Flyway adoption would fail | Low | OPEN: renumbering needs the migration owner (history rewrite risk) |
| F-07 | 4.1 | M21 procurement separation of duties (requester vs approver vs matcher) is enforced in `ProcurementGuards` / service only, with no DB `CHECK`/trigger backstop (unlike M24, M22 adjustments, M27 release stages, M26 substitutions, M01, M03, M04, M05, M06 which have DB constraints) | Medium | OPEN: a DB trigger needs a design decision for which fields are compared; recorded for the M21 owner |
| F-08 | 8.3 | `MortalityReferenceClient` buffers the full upstream body (`BodyHandlers.ofByteArray()`) before the 4 KiB check; upstream is the trusted M27 service only | Low | OPEN (accepted; fix = bounded subscriber) |

Everything not listed below as a finding was read and found to match the requirement.

## Evidence by ASVS chapter

### V2/V3 Authentication and session (bearer verification)
- All six Java services build the decoder with `JwtDecoders.fromIssuerLocation(https issuer)`, `JwtValidators.createDefaultWithIssuer(issuer)` (signature via issuer JWKS, `iss`, `exp`, `nbf`, 60 s default skew) plus an explicit audience validator. Algorithm: Spring's `NimbusJwtDecoder` defaults to RS256 only, so `none` and HS256 downgrade are refused. The algorithm is pinned implicitly, not by an explicit `jwsAlgorithm(...)` call: informational, a unit test with an HS256 token against the real validator would make it explicit (recommended to the pen tester).
- Grant freshness: `medicuria_grant_expires` required and capped at now+900 s (hr, nutrition, referrals, scheduling). Operations: `OperationsSecurity` pins issuer and audience the same way (grant lifetime cap not re-verified).
- Cookie flags: `secure`, `httpOnly`, `sameSite=lax`, path `/` (`operations-auth.ts`).
- Not tested here: real IdP behaviour, JWKS rotation, token revocation lag. Needs penetration test / human review.

### V4 Access control
- Scope (cell, facility, actor) is taken from the verified JWT in every service reviewed; `@RequestHeader` use is limited to `Idempotency-Key` and the HMAC callback headers (`X-Medicuria-Key-Id/Timestamp/Signature` in notification and transport tracking callbacks, signature verified server-side). No `X-Facility`-style header is read.
- Scheduling dynamic table names go through an allow-list (`Set.of("resources","slots","appointments","waitlist")`) before concatenation.
- Maker-checker in the database: present for M01 (V023), M03 (V035), M04 (V041), M05 (V046), M06 (V050), M16, M22 (V011/V025 CHECK plus trigger), M24 (V001, eight constraints), M26 (V001), M27 (`UNIQUE(case, actor)` on release reviews so one person cannot review and authorize). Gap: F-07.
- IDOR: row access is behind FORCE RLS keyed by `medicuria.cell` / facility settings; negative tests exist in the module suites. Cross-patient IDOR on LongitudinalHttpHandler cannot be assessed (no production wiring, tracked by the integration lead).

### V5 Validation, sanitization
- Java HTTP handlers read at most limit+1 bytes (`readNBytes(4097/8193/16385/32769)`), require a single exact `Content-Type: application/json`, a numeric `Content-Length` that must equal the bytes read, closed key sets (`allow(body, required, optional)`), duplicate keys refused, at most 16 keys, flat values only (so JSON depth is bounded at 1; the triage policy parser enforces depth <= 3).
- F-01 fixed: strict UTF-8 (`CodingErrorAction.REPORT`).
- Remaining unicode observation (not fixed, needs a clinical-naming decision): no NFC normalization and C1 control characters (U+0080-U+009F) are accepted in string fields. Needs human review for patient-name matching.
- SQL injection: grep for string-concatenated SQL in the six services found only allow-listed table/column/order fragments (scheduling, referrals `changes` switch, stock `ADJ_COLS` constants, count queries with `?` parameters). No user text reaches SQL text.

### V7/V8 Errors, logging, data protection
- Java: the only request-path logging found is M37 notification logging (`m37.attempt ... recipient=`), which logs the first 8 hex characters of a SHA-256 of the recipient, not the recipient. No `printStackTrace`; two `System.out` lines are in `*Test` classes shipped under `src/main` (not request paths).
- Handlers answer errors with a fixed problem code and never echo exception messages (`catch(RuntimeException) -> 503 service_unavailable`).
- BFF: `Cache-Control: no-store` and `X-Content-Type-Options: nosniff` on every proxy response reviewed; `clinical-cell.mjs` additionally sets `Referrer-Policy`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` and `X-Robots-Tag`. The two logout routes and some proxies rely on the shared helper for headers; `auth/logout/route.ts` delegates to the identity runtime (its headers were not re-verified here).

### V9/V13 Communications and API
- Origin and CSRF: every state-changing proxy (`POST`) checks exact `Origin` (compared with the deployment-owned `MEDICURIA_WEB_PUBLIC_ORIGIN` / config, never `Host`) and the double-submit CSRF header `x-synq-ops-csrf` (analytics uses Origin + `Sec-Fetch-Site: same-origin`), JSON content type, a UUID `Idempotency-Key`. The M03/M06/M01 clinical-cell routes use `mutationPreflight` (exact Origin + JSON content type); `readTriageWorklist` is POST-as-read with the same origin check.
- SSRF / redirect: all outbound fetches use `redirect: "error"`, a fixed https origin from the environment (rejected if it carries user-info, path, query or fragment), path segments from an allow-list policy, and `AbortSignal.timeout(9000)`. `MortalityReferenceClient` follows no redirects, accepts https (or loopback http), never derives the reference, 4 KiB response cap and exact schema (F-08 only).
- Replay/idempotency: `Idempotency-Key` required on all writes; DB tables `command_idempotency`/`commands` with request digests.
- F-02 fixed, F-03 open.

### V6 Cryptography
- AES-GCM binding and key resolution in the encrypted ClinicalCaseCore aggregate were not re-audited in this pass (LongitudinalSnapshotCodec reviewed only for length bounds: strings capped at 32768 and strict UTF-8 decode). Needs a crypto specialist.

### V14 Configuration and dependencies
- Secret scan (AWS keys, PEM private keys, GitHub tokens, `sk-`, Slack tokens): no hits outside `node_modules`/`target`.
- `cc-ci-only`, `ops-ci-admin`: found only in `.github/workflows/*.yml` and one integration test (`OutboxDispatcherPgIntegrationTest`), pointing at disposable CI databases. Not present in any `application.yml`, source, Dockerfile, deploy or runtime configuration. Operators must never reuse them; recommend a CI check that fails if they appear outside those paths (not added: would need maintainer agreement).
- Dependency pins: Java pinned via Spring Boot parent 4.1.2; npm via `package-lock.json` (F-04); no `mvn` offline (F-05).

### Database: RLS, privileges (real PostgreSQL 18.6)
Every-table check, migrations applied in version order to a fresh database per service:

| Service | Tables | Tables without ENABLE+FORCE RLS | SECURITY DEFINER functions |
|---------|--------|---------------------------------|----------------------------|
| clinical-core | 54 | 0 | 0 |
| operations-core | 69 | 0 | 0 |
| scheduling-core | 15 | 0 | 0 |
| nutrition-core | 13 | 0 | 0 |
| referrals-core | 8 | 0 | 0 |
| hr-payroll-core | 23 | 0 | 0 |

`tools/audit_postgres_migrations.py` (static) also passes on main. Runtime role attributes (NOBYPASSRLS, non-owner) are set by deployment, not by migrations; verify in the target environment.

## Fixes in this PR
1. F-01: `PatientRegistryHttpHandler.parse` decodes with a REPORTing decoder and throws `IllegalArgumentException("utf8")` (handlers map it to 400). Negative test: `services/clinical-core/src/it/java/org/medicuria/registration/StrictRequestBodyParserSecurityTest.java` (3 tests: valid multibyte still parses; 0xFF, overlong C0 80, truncated C3, lone 0x80, encoded surrogate ED A0 80 refused; duplicate key, nested object and trailing data still refused). The invalid-UTF-8 test was run against the unfixed code and failed (1 failure), then passes with the fix.
2. F-02: new `apps/web/lib/bounded-body.ts` (streaming byte bound, cancels the stream when exceeded, fatal UTF-8) used by eight proxies. Negative tests: `tests/bounded_body_bff.test.mjs` (5 tests, including a chunked body with no length hint, early stream cancellation, malformed UTF-8, stream error, and a source check that no module proxy buffers `request.text()`).

## Needs a penetration test or human reviewer
- Live OIDC flow, token replay, session fixation, logout, rate limiting and lockout (no BFF-level rate limiter or lockout was found in the reviewed routes; rate limiting appears only for M37 notifications): confirm what the edge/WAF provides.
- Browser-side: CSP for rendered pages (screens set none in the routes reviewed; only JSON endpoints set CSP), clickjacking, XSS in screens.
- Crypto: AES-GCM AAD binding, key resolution, key rotation.
- Cross-tenant tests against a deployed cell with real role provisioning.
- LongitudinalHttpHandler once wired to production OIDC/DB.
- Unicode normalization policy for names (NFC, confusables).
- F-07 design decision.

## Not done
No exhaustive per-requirement ASVS matrix (about 280 L2 controls) was produced; this is a focused review. No load, fuzz or dynamic testing was run.
