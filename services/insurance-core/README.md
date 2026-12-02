# M20 Insurance, payer authorization and claims (insurance-core)

Built at the product owner's direction. Source for this module was unknown (Issue #71). Not claimed complete; not production-authorized.

## What ships EMPTY / fail-closed (never invented)
- `payer_rules` has no seed rows: accepted codes (rule_kind CODE), prior-authorization requirements (AUTH_REQUIRED) and appeal grounds (APPEAL_GROUND) are configuration. A payer cannot be activated without at least one CODE rule; a claim cannot validate for an unconfigured payer; an unknown code or appeal ground is refused.
- Currency for authorization estimates is a CODE rule with `code_system=CURRENCY` (ISO code); absent => `currency_not_configured`.
- No tariffs, deadlines, coverage logic or claim format exist in code. Response deadlines are only what the user records.
- `BillingLedgerPort` (the only M19 seam): default `Unavailable` refuses (`billing_ledger_unavailable`). Claim lines/amounts are copied from it; settlements are posted through it, idempotently. `HttpBillingLedgerAdapter` (the M19 HTTP ledger client) is registered by `BillingLedgerConfig` ONLY when `medicuria.insurance.billing-ledger.base-url` is set (https, or http for 127.0.0.1/localhost only; optional `timeout-seconds`, default 10). See "M19 ledger adapter" below.
- `PayerGateway`: default `Unconfigured` refuses (`payer_endpoint_not_configured`) before any state change. No payer endpoint, protocol or credential is built in.
- Identity: validated JWT only (issuer, audience, expiry, 15-minute grant window, closed permission vocabulary `m20:*`). No auth provider or patient-identity contract is defined here.

## Safety properties (tested on PostgreSQL)
FORCE RLS on 16 tables, restricted non-owner runtime role (checked per transaction), idempotent commands, audit + outbox in the same transaction, optimistic versions, forward-only lifecycles enforced by DB triggers, immutable claim versions/validations/eligibility/settlements/audit/outbox, maker-checker (payer activation, authorization decision, claim validation, adjudication confirmation, appeal decision), settlement amount must equal the confirmed approved amount (no override path).

## Deliberately not built
Gateway-initiated eligibility (270/271-style), remittance parsing, document/file storage (evidence is reference + SHA-256 only), settlement-variance override, browser UI for payer configuration, unified printable catalog reconciliation (DOC-M20-* vs HT-INS-*).

## Migrations
`db/migration/V130` (schema, RLS, grants) and `V131` (guards), within the reserved V130-V139 range.

## M19 ledger adapter (configuration)
Set `medicuria.insurance.billing-ledger.base-url` (env `MEDICURIA_INSURANCE_BILLING_LEDGER_BASE_URL`) to the M19 operations service origin. Unset or blank keeps the refusing default; a malformed or non-https URL (other than loopback) stops startup (`m20_billing_ledger_url_invalid`).

Bearer token: set `MEDICURIA_INSURANCE_BILLING_LEDGER_TOKEN_ENDPOINT`, `_CLIENT_ID`, `_CLIENT_SECRET_FILE` and `_AUDIENCE` to obtain a client-credentials token for the M20 service principal, for the facility of the verified request (`ServicePrincipalBillingLedgerBearer`). A partial configuration stops startup. Without a token endpoint the verified JWT of the request is forwarded and M19 refuses it unless it carries m19 grants. With neither, calls refuse. M19 verifies the token itself and takes cell, facility and grants only from it.

M19 service-principal needs: `m19:read` (charge feed `GET .../ledger/encounters/{encounterRef}/charges`) and `m19:payer` (settlement `POST .../ledger/claims/{claimId}/settlements`, `Idempotency-Key` = command id) in a current workforce grant for the same cell and facility. A token without them is answered 401/403 and surfaces as `billing_ledger_unavailable`; M19 business refusals (4xx) surface as `billing_ledger_rejected:<m19 code>` (for example `code_system_not_configured:<code>`, `settlement_amount_mismatch`, `claim_allocation_not_found`).
