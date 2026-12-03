# MEDICURIA M35 — Source engineering handoff (2026-11-07)

Owner: ChatGPT, branch `work/chatgpt-m35-integration-management-2026-11-07`, [draft PR #45](https://github.com/Opesware-Technologies/medicuria/pull/45).

**Commit at API contract addition:** stacked on PR #36; no merge to main.
**Implementation:** services/integration-management-core (Java25 LTS, Spring Boot 4.1.2, JDBC, OIDC JWT issuer/audience),
PostgreSQL 18.6 (V001–V004; 10 FORCE RLS relations), browser CSRF/origin
allowlist, six bilingual responsive screen workstations at `/workforce/integrations/M35-S01..M35-S06`.
**API contract:** `contracts/openapi/medicuria-m35-integrations-v1.yaml`.

## Business/technical authority notes
- **Control plane:** partner KYB and two-person enablement, API product version publication, developer app approval with credential status fixed to NOT_ISSUED, versioned mapping validation, source-attested quarantine and two-person replay review.
- **Safety:** 10 FORCE RLS PostgreSQL tables, immutable evidence and audit/outbox, scoped JWT permissions, independent reviewers, no browser access to source ingest, no PHI messages.
- **Replay:** APPROVED_PENDING_DELIVERY does not execute a network request. CredentialsIssued=false and dispatched=false are explicit API fields.
- **Remaining:** actual KYB issuer, product gateway, OAuth client registration/secrets/HSM, FHIR/HL7 transport adapters, broker/worker, quarantine replay sender, external audit certification, security and hospital pilot approval.

## Engineering evidence
- Dedicated workflow verifies Java25/27 plus PostgreSQL18.6 with synthetic authorities.
- Dedicated web workflow verifies all canonical routes, Next16.4.5/React19.3.1 in an isolated CI-only PR23/24 dependency overlay. The root lockfile is never rewritten by this branch.
- All actual clinical/legal, identity and medical evidence integrations and hospital acceptance **DENIED until institutionally supplied and verified**.
- No claim of production medical or API interoperability certification. Root engineering CI still fails separately due to PR23/24-owned dependency integration.
- Separate Claude M24/M28/M30/M38/M39/M40 assignments and ChatGPT M27/M32/M34 PRs are not modified.

## V004 attestation integrity
- Source-message proof now binds exact event type in addition to partner, external event ID and digest. PostgreSQL admission checks the independently attested event fields before INSERT, so direct SQL cannot forge a different event classification.
- A proposed replay's independent approval rechecks the current, non-revoked source attestation. No network replay is dispatched and no API credentials are generated.

## Facility settings (3 December 2026)

Values that a hospital chooses are now settings of the facility, edited in M35-S01 under Hospital settings (integration-management-core V008). Reading uses `GET /api/v1/integrations/facility-settings`; changing uses `POST /api/v1/integrations/facility-settings/{key}` and needs `m35:configure`, the current version and a reason. No saved value means the default below, which is the value that was fixed in code. The next request uses a change. The previous value, reason and person are kept in a permanent history in the same transaction.

- `retry_base_seconds`: 30 (1 to 3600). Basis: Value fixed in code before this change; unchanged until an administrator saves another one.
- `retry_cap_seconds`: 900 (1 to 21600). Basis: Value fixed in code before this change; unchanged until an administrator saves another one.
- `default_deadline_seconds`: 3600 (60 to 86400). Basis: Value fixed in code before this change; unchanged until an administrator saves another one.
- `partner_types`: HOSPITAL, LABORATORY, PAYER, GOVERNMENT, VENDOR (must keep none). Basis: Value fixed in code before this change; unchanged until an administrator saves another one.

Evidence: PostgreSQL 18.6 with the restricted runtime logins, full service test runs with 0 failures and 0 skipped: operations-core 465, reliability-core 31, offline-sync-core 44, integration-management-core 49. Web type check clean; tests/facility_settings_web.test.mjs 8 of 8. Author-run, synthetic data, not independently reviewed. Rendered browser check not run. New French text is unreviewed. Full inventory: docs/program/handoffs/audit-2026-12-02/HARDCODED_VALUES.md.
