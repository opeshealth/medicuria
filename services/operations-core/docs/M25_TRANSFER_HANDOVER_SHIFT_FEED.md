# M25 patient-transfer handover proofs, trip timeline, dispatch board, shift-authority consumer contract

Engineering evidence only; not hospital, clinical, legal or provider acceptance. No consent form, patient identifier or clinical content is stored by this service.

## Added (V035, additive, M25 only)
* `transport_assignments.transfer_kind` (`PATIENT` default | `NON_PATIENT`), set once at `ASSIGN` from the trip field `transferKind`; anything other than an explicit `NON_PATIENT` is a patient transfer (fail closed). A trigger forbids changing it later, so declaring `NON_PATIENT` at `ARRIVE`/`HANDOVER` does not waive anything.
* `transport_transfer_proofs` (FORCE RLS, runtime role `SELECT` only): external proofs of kind `PATIENT_TRANSFER_CONSENT` and `RECEIVING_FACILITY_ACCEPTANCE`, bound to trip, exact aggregate version, an opaque external reference, validity window, optional revocation, and an independent approver. Issued by the consent / receiving-facility system, never by this service or a staff API.
* `HANDOVER` of a `PATIENT` trip (on top of the existing `transport_handover` evidence) additionally requires, at the trip's current version: unrevoked, in-window consent and acceptance proofs whose references equal the trip's `consentRef` and `receivingFacilityRef`, whose approver is neither the trip creator nor the actor performing the handover. Errors: `patient_transfer_consent_required`, `receiving_facility_acceptance_required`.
* Reads (JWT + current workforce grant + `m25:read`): `GET /api/v1/operations/M25/transport/board` (active trips, driver response, latest vehicle fix with `CURRENT`/`STALE`/`NO_FIX`, GPS provider status) and `GET .../trips/{id}/timeline` (audited transitions, dispatch response with reason, proof status VALID/EXPIRED/REVOKED; opaque references, costs and coordinates are not returned).
* Screens: read-only `TransportBoardPanel` on the existing M25-S01/S03 (board) and M25-S04/S05 (timeline); reached through two allow-listed GET routes of the operations proxy.

## GPS provider adapter (fail closed)
`GpsProviderAdapter.unconfigured()` is the only implementation: `status()` is `NOT_CONFIGURED` and `fetch()` throws `gps_provider_not_configured`. No vendor is selected, no credentials exist. Position data still arrives only through the HMAC-signed callback of `M25_VEHICLE_TELEMETRY.md`.

## Shift-authority consumer contract (M24 feed, PR #177)
Source: `GET /api/v1/hr/shift-authority` (permission `m24:shift_authority_read`). `ShiftAuthorityFeed.parse` accepts a body only if `source="M24_PUBLISHED_ROSTER"`, `carriesPermissions=false`, `generatedAt` is at most 5 minutes old and not in the future, every row has UUID `actor_id`/`shift_id`, ISO instants and `ends_at>starts_at`, and there are at most 5000 rows. Anything else is `shift_authority_feed_invalid`; a missing or invalid feed means no driver is considered on shift. The feed can only narrow authority; it grants nothing.
Today `ASSIGN` still requires a current `workforce_grants` row (unchanged). The writer that derives `workforce_grants` from this feed belongs to platform P03 and is not implemented here (see the GitHub issue filed for the integration lead).

## Tests
`TransportHandoverPgTest` (restricted role, real PostgreSQL): missing/partial/self-approved/wrong-version/wrong-reference/expired/revoked proofs refuse handover, valid proofs allow it, undeclared kind is PATIENT, late `NON_PATIENT` declaration does not waive, kind immutable, runtime cannot issue proofs, foreign facility sees `not_found`, timeline ordered and without references. `ShiftAuthorityFeedTest` (pure). FORCE-RLS table count 48 (CI check updated from 47).

## Not done
* Consent capture, receiving-facility integration, geofencing and any clinical priority rules (policy decisions).
* A real GPS vendor adapter (needs vendor, sandbox, credentials, privacy review).
* The `workforce_grants` writer (P03).
