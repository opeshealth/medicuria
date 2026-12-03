# M01 identity extensions: fail-closed interface specification (2026-11-08)

Status: SPECIFICATION ONLY. No handler, table, migration or screen implements anything below. Contract stub: `contracts/openapi/medicuria-m01-identity-extensions-fail-closed-v1.json`. Guard test: `tests/m01_identity_extensions_contract.test.mjs`.

Common rules for every interface here:

- Tenant, cell, facility and actor come only from the verified bearer; request bodies never carry them.
- Authentication and role authorization run first (401/403). A fully authorized caller still receives `501 not_implemented_fail_closed` with the named gate. No read, write, outbound call, identifier issuance or approval happens.
- Commands, once implemented, are idempotent (`commandId`), optimistic-versioned, written with the transactional outbox and immutable audit, and maker-checker where noted.
- Nothing here may be wired into a screen as a connected action; screens show "not connected".

## 1. Identity unmerge

Route: `POST /api/v1/clinical/patients/merge-requests/{mergeRequestId}/unmerge`. Gate: `UNMERGE_POLICY_APPROVAL`.

Intended behaviour once governance approves a policy: a requester (not the original merge requester or approver) supplies evidence and a reason code; a second person approves; the merged source revision is restored from the immutable superseded-state lineage while the merge record and audit stay append-only (history is never rewritten). Blocked now because no clinical-governance policy defines who may unmerge, the time window, or how records created against the surviving identity after the merge are re-attributed. Re-attribution of clinical content is explicitly out of scope until that policy exists.

## 2. Guardian and proxy relationships

Route: `POST /api/v1/clinical/patients/{patientId}/guardian-relationships`. Gate: `GUARDIANSHIP_LEGAL_BASIS`.

Intended behaviour: record a relationship (code, evidence reference, validity period) between two registered patients. A relationship is data only: it never implicitly grants record access, consent or decision rights; those remain separate consent/privacy (M32) decisions. Blocked now because the legal basis (age of majority, custody, court orders, proxy documentation) is jurisdictional and not defined in the repository. No relationship codes are invented here.

## 3. Health ID and MPI exchange

Route: `POST /api/v1/clinical/patients/{patientId}/health-id-link`. Gate: `HEALTH_ID_MPI_PROVIDER_CREDENTIALS`.

Intended behaviour: through an M35 integration adapter, resolve or link an externally issued national Health ID / MPI identifier and store it as an external identifier with provenance. Blocked now because no provider, credentials, certified exchange profile or national specification is available. MEDICURIA never issues, guesses or fabricates a Health ID; the keyed-HMAC duplicate-lookup index (PR #180) is an internal blocking key and must not be sent to any external party.

## 4. Consent-gated cross-facility lookup

Route: `POST /api/v1/clinical/cross-facility/patient-lookups`. Gate: `CROSS_FACILITY_CONSENT_AND_LEGAL_BASIS`.

Intended behaviour: a clinician with a purpose of use cites a verifiable consent reference (M32); the server checks the consent, the legal basis and a federation trust agreement, and only then asks the other facility. The audit trail records requester, consent, purpose and outcome on both sides. A refusal and "no match" must be indistinguishable to the caller to prevent enumeration. Blocked now because consent verification contract, legal basis and inter-facility trust agreements do not exist. Tenant isolation is not relaxed anywhere: this would be a mediated, audited exchange, never a cross-tenant read.

## Open decisions for the coordinator

1. Who owns the unmerge policy approval (clinical governance)?
2. Which jurisdiction(s) define guardianship evidence?
3. Which national Health ID / MPI provider and exchange profile applies?
4. Where is the M32 consent verification contract that M01 can call?
