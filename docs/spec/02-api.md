# API

Checked against the contracts and the code on 28 December 2026. Sections 1 and 2 are the rules, section 3 is what is true today.

## 1. Contract first

- Write or update the OpenAPI 3.1 contract **before** the handler or the screen: fields, permissions, errors, state changes and retry behaviour.
- The contract is the source. A few contracts are written by a script (`tools/gen_*_openapi.py`); change the script and run it, not the file.
- A generated specification, a mock or a hardcoded status is not a working feature.
- The marked parts of `docs/api/README.md` and the page `docs/api/triage-to-consultation.md` are written by `tools/render_api_reference.py` and checked in CI. Do not edit them by hand.

## 2. Rules for new contracts

New contracts follow all of them. Existing ones move towards them by **adding** fields and headers, never by breaking a client.

- **Versions:** the path carries the version (`/api/v1/...`). A breaking change needs a new version, a migration note and a period in which both work.
- **Errors:** RFC 9457 `application/problem+json` with `type`, `title`, `status`, `code` and `correlationId`. Existing `code` and `error` fields stay. No stack traces, no unnecessary patient data.
- **Status codes:** 401 not signed in; 403 not permitted; 409 business conflict; 412 stale version; 422 invalid content; 429 too many requests; 503 temporarily unavailable. 429 and 503 say when to try again.
- **Retries:** an `Idempotency-Key` header on every command that can be sent twice, scoped by tenant, caller and operation. The same key with a different body is a conflict. A `commandId` in the body, where it exists, does the same work and stays.
- **Record versions:** `ETag` and `If-Match` where a record carries a version; a write returns the new version.
- **Lists:** cursor paging, a limit on every query, upload and export, and a fixed list of sort and filter fields.
- **Long work:** 202 and a status address. Accepted is not completed.
- **Security:** bearer tokens checked on the server; one security-scheme name in all contracts; machine accounts with only the rights they need.
- **Time:** exchanged with an offset, shown in the hospital's time zone setting (default Africa/Douala).
- **Patient sex:** `male` and `female` only. An absent value is allowed only for emergency or mass-casualty registration.
- **Calls to partners:** signed, with an event identifier, protection against replay and a limited number of retries.

## 3. What is true today

- `contracts/openapi/` holds 135 contracts, all OpenAPI 3.1.0, with 2,552 operations (one address with one method). 1,593 describe a successful answer. The other 959 are only addresses: most of laboratory, imaging, pharmacy, insurance, stores and billing. `medicuria-programmes-v1.overrides.yaml` is an input for a script, not a contract.
- **No contract:** devices. **Partly covered:** specialty packages, patient portal, blood bank, identity and access, and some clinical-core addresses.
- **Errors** have several shapes; 13 contracts use `application/problem+json`. A stale version is mostly answered with 409, rarely 412. The web proxy answers 404 or 401 in places where 403 is right.
- **Retries** use `Idempotency-Key` in some services and `commandId` in others. Paging is mixed. The contracts use 16 names for security schemes.
- **Checks:** static tests in CI compare many contracts with the source code. One workflow, triage to consultation, is also checked against a running service.
- **Not built:** a linter, a check for breaking changes, a rendered catalogue of all contracts, partner keys, a FHIR server. A sandbox with invented data exists for the triage workflow only ([sandbox](../api/SANDBOX.md)).

## 4. Where to find a contract

The files are named after their module or service. The [module map](../architecture/MODULE-MAP.md) gives the main contract of each module; the row "Contracts" on the [module's page](05-modules/README.md) lists the others. Nine shared or small contracts (staff session, hand-offs, shared operations types and similar) are on no page: look in the folder.

## 5. Next, in this order (target)

1. A described answer for every operation, and contracts for what has none.
2. The linter, the check for breaking changes, and contract checks on every pull request.
3. The catalogue, the version policy, and partner keys and limits.
4. Generated clients for the web and phone apps.
5. FHIR R4 for Patient, Encounter, Observation, MedicationRequest and DiagnosticReport.

## Open decisions for the owner

- Approve an OpenAPI linter and a check for breaking changes as build tools.
- Approve `application/problem+json` as the one error format, added without breaking existing clients.
