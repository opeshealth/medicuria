# What OHN must offer to Medicuria

For the OHN team. Source: specification OPES-MEDICURIA-OHN-NHP-003 v2.0, sections 9 to 11, and a read of the OHN source at commit `db73e020c1` on 3 December 2026.
Nothing was changed or called in OHN. Medicuria was tested only against a peer inside its own test tree. A live test with OHN has not been done.

Machine form of the specification paths: `contracts/openapi/medicuria-ohn-exchange-v1.yaml`.

## 1. What OHN accepts today

| Need | OHN module | Path below `/api/ohn/v1` | State |
|---|---|---|---|
| Publish an event | OHN-24 | `POST /events` | Present. Used by destination profile `ohn_event`. |
| Register the event schema first | OHN-24 | `POST /event-schemas` | Present. An OHN integration engineer registers the 7 outbound schemas of section 5. |
| Read feedback | OHN-24 | `POST /subscriptions/{id}/pull` | Path, role and `limit` confirmed. The answer shape was not in the copied files. See section 4. |
| Confirm storage of a delivery | OHN-24 | `POST /deliveries/{id}/acknowledge` | Present. It takes no business result. |
| Claims and prior authorisation | OHN-51 | own routes | Present in OHN. Not used by this foundation; UHC decides. |
| Eligibility | OHN-30 | own routes | Not used by this foundation; UHC decides. |
| FHIR R4 | OHN-21, OHN-41 | `/fhir/R4` | Not used by this foundation. |
| HL7 v2 | OHN-22 | `POST /legacy/messages` | Not used. Role `integration_engineer`, purpose `legacy_integration`. |
| Case reports from a hospital | OHN-56 | none | **Missing.** OHN-56 counts by pulling OHN-11, OHN-09 and OHN-10 (its ADR 0001). The ADR names OHN-24 as a later push path. |
| Specification exchange paths | none | `/api/health-exchange/v1` | **Missing.** |

## 2. Identity

**OHN platform clients (the OHN receiving side, `health_exchange_v1`).** When the connection names an exchange address and an audience, Medicuria signs an ES256 client assertion (RFC 7523 `private_key_jwt`: `iss` and `sub` the client id, `aud` the token address, a fresh `jti`, 60 seconds of life) with the key named by the client secret setting, sends it to the identity provider, then exchanges that token at `POST /api/ohn/v1/platform/external-tokens` with `{"audience","purpose"}`. The answer must name the configured role (`health_exchange_sender`), purpose (`health_exchange`) and, as `organization_id`, the OHN facility id of the connection; otherwise nothing is sent (`token_scope_mismatch`). The client credentials form below stays for a token service without the exchange.

Medicuria uses the client credentials grant at the token address of the connection. The client authenticates with HTTP Basic.
The form also carries `role`, `purpose`, `jurisdiction` and `organization`. **To confirm by OHN:** the token service must accept these four values or fix them for the client. The OHN token service was not in the copied files.

The token must hold subject, jurisdiction and organization as UUIDs (versions 1 to 8), and role and purpose. OHN-24 checks role and purpose together:

| Use | Role | Purpose | Allows |
|---|---|---|---|
| Publish | `event_publisher` | `event_publication` | `POST /events` only |
| Feedback | `event_subscriber` | `event_consumption` | pull and acknowledge only |

So Medicuria asks for two tokens. Role and purpose are settings of the connection, not code.

Settings that the hospital enters on X-F-P01: base address, token address, issuer code of OHN, client id, jurisdiction id, organization id, OHN facility id, source system id, the two roles and purposes, subscription id, authority epoch, dataset scope and the names of the secrets. Two people approve a change. The secrets stay in the secret store. Example host: `https://ohn.example.org/api/ohn/v1`.

The handshake sends `POST /events` with `{}`. OHN-24 answers 422 only after it accepted the token, the role and the purpose. Nothing is stored.

### 2.1 OHN Health ID (OHN-02, OHN-03, OHN-04, OHN-37)

OHN issues the national patient Health ID; Medicuria never creates one. M01 keeps the local patient record, and the Health ID is stored only as an identity link of issuer `OHN` (X-F-P08), approved by a second person. The facility setting `programmes.health_id_link` is 0 by default; with 0, or with no active connection, these calls are refused and registration and care continue. Calls use the exchange connection and its token, relative to its base address, never inside a database transaction.

| Medicuria use | OHN call | Answer used |
|---|---|---|
| Search by Health ID | `POST /health-ids/resolve` `{"health_id":"HID-<uuid>"}` | `patient_id`, `status` (only `active` can be linked) |
| Search by demographics | `POST /mpi/match` with `jurisdiction_id`, `source_facility` (OHN facility id), `purpose` `facility_registration`, `family_name`, `birth_date`, optional `given_name`, `sex_at_birth`, `local_identifier` | `patient.id` and `candidates`, shown as uncertain; a candidate is linked only after its Health ID resolves |
| Request a new Health ID | `POST /patients` with `jurisdiction_id`, `patient_identity_ref` (from the match), `proofing_case_id` (OHN-37), `registration_channel` `facility:<OHN facility id>`, `language`, `idempotency_key` (the request id) | `health_id`, which becomes a proposed link in the name of the requester |

A request waits while OHN is unreachable and is resent with the same idempotency key, so one request issues at most one Health ID. A refusal ends the request with OHN's code.

### 2.2 Patient merges told to OHN (OHN-24 to OHN-03/OHN-04)

When M01 approves a merge (`patient.merged`) or the reversal of a merge (`patient.unmerged`), the M01 outbox relay (`PatientOhnMergeRelay`, settings `MEDICURIA_M01_PROGRAMMES_*`, off by default) hands it to `POST /api/v1/programmes/identity/merge-notices` with the outbox event id as Idempotency-Key. Both events now carry the other patient of the pair (`targetPatientId`, an id only).

| Case | What happens |
|---|---|
| Merge, both patients hold a LINKED OHN Health ID | Notice queued in the exchange outbox in the same transaction (`identity.merge.notified.v1`) |
| Merge, either patient has no LINKED OHN link | Recorded as `NOT_APPLICABLE` (`health_id_not_linked`); nothing leaves |
| Reversal of a merge that was told | Notice with the Health IDs of that merge, as the next version |
| Reversal of a merge that was not told | `NOT_APPLICABLE` (`merge_not_told`) |
| The same outbox event again | The same answer; nothing is queued twice |

**Outbound `identity.merge.notified.v1`:** aggregate type `patient_merge`, aggregate reference `m01-merge:{name-based UUID of cell, facility and the two patients}` (local patient numbers never travel), version 1 for the merge, 2 for its reversal, 3 for a later merge of the same pair. Payload: `kind` (`merge` or `reversal`), `survivor_health_id` (the patient kept), `retired_health_id` (the patient merged away). It needs, like every dataset, the connection scope, an active sharing policy and the dataset switch.

**Inbound `identity.merge.decided.v1`** (owner M01, permission `programmes:identity:command`): `notice_ref`, `notice_version`, `kind`, `decision` (`accepted` or `declined`), `survivor_health_id`, `retired_health_id`, `decided_at`, optional `merge_case_ref`. The worker applies it after each feedback read:

| Decision | Proposed link change (a second person approves it on the identity links page) |
|---|---|
| Merge accepted | The LINKED OHN link of the retired Health ID on the merged-away patient becomes `UNLINK_PROPOSED` |
| Reversal accepted | A `PROPOSED` OHN link of the retired Health ID for the restored patient, when neither has an active link |
| Declined | No change |
| Unknown notice, other version, other kind or other Health IDs | The message is `REFUSED`; nothing changes |

Nothing is linked or unlinked without a person. Records: table `ohn_merge_notices` (V013, forced row security), read at `GET /api/v1/programmes/identity/merge-notices?patient=`.

**OHN side** (branch `claude/health-exchange-receiving`): OHN-24 routes an inbound dataset with destination `identity_merge` to OHN-04 `POST /api/ohn/v1/crosswalk-governance/facility-merge-notices`; an identity supervisor accepts or declines each notice; OHN-24 reads `GET .../facility-merge-notices/decisions?after=` and publishes each decision as signed feedback (`identity.merge.decided.v1`, aggregate type `facility_merge_notice`, aggregate reference the notice reference) to the facility and source namespace that sent it. OHN operators register both schemas and datasets; nothing is seeded.

## 3. Envelope

Medicuria builds the section 11 envelope once and freezes its bytes at the first transmission. Each resend has the same bytes.

| Field | Content |
|---|---|
| `schema_version` | semantic version, for example `1.0.0` |
| `event_id` | UUID, never reused |
| `event_type` | dataset code of section 5 |
| `source_system` | `{source system id given by OHN}/{Medicuria module}` |
| `source_record_ref`, `aggregate_type`, `aggregate_ref` | opaque references |
| `aggregate_version` | integer, rises by one for each change of the record |
| `supersedes_event_id` | needed for `correct` and `retract` |
| `operation` | `upsert`, `correct` or `retract` |
| `tenant_ref`, `jurisdiction_ref`, `facility_ref` | ids given by OHN |
| `authority_epoch` | epoch of the connection. OHN keeps one epoch per sender. The reporting route epoch is a local fence: a message of a fenced route never leaves Medicuria. |
| `purpose`, `legal_basis_ref`, `policy_version` | from the approved sharing policy |
| `observed_at`, `recorded_at` | RFC 3339 in UTC |
| `correlation_id`, `causation_id` | UUID; causation is optional |
| `payload_digest` | SHA-256 hex of the canonical payload |
| `signature_ref` | `{key name};ed25519;{base64 signature}` |
| `payload` | only the fields of section 5 that the policy allows |

**Canonical JSON:** UTF-8, keys in ascending order, no white space, escapes only for `"`, `\` and control characters (`\u00xx`), integers only. Decimals, money and quantities with decimals are text.
**Signature:** Ed25519 over the canonical envelope without `signature_ref`. The public keys are exchanged outside this interface.

### As an OHN-24 event (`ohn_event`)

| OHN-24 field | Value |
|---|---|
| `event_type`, `schema_version` | as in the envelope |
| `occurred_at` | `observed_at` |
| `aggregate_id` | name-based UUID of `source_system`, `aggregate_type` and `aggregate_ref`, joined by a vertical bar |
| `aggregate_version`, `correlation_id` | as in the envelope |
| `causation_id` | envelope value, or `event_id` when there is none, because OHN-24 requires it |
| `data_classification` | from the sharing policy. **To confirm by OHN:** the list of values. Only `phi` was seen. |
| `payload` | the complete signed envelope |
| `source_system_id` | source system id given by OHN |
| `source_event_id` | `event_id` |

The body is at most 512 KiB and has no other key. OHN-24 must treat `source_system_id` plus `source_event_id` as the duplicate key: 201 for a new event, 200 with `duplicate: true` for the same event.

## 4. Receipt, feedback, reconciliation

| Answer | Medicuria state |
|---|---|
| OHN-24 201 or 200 duplicate | `received`. It proves storage, not use. |
| Section 11 receipt `applied` with the same `event_id`, `digest` and `applied_version` | `applied` |
| `rejected` | `rejected`, with an exception |
| `quarantined` | `quarantined`, with an exception |
| No answer, or an unreadable 2xx | `unknown`; the same bytes are sent again |
| 401, 408, 425, 429, 5xx | retry with growing waits; `Retry-After` is obeyed |
| Other 3xx or 4xx | `quarantined`; redirects are not followed |

**Feedback.** Medicuria polls; it opens no public port. Expected pull answer: `{"deliveries":[{"delivery_id":"...","event":{"payload":{ envelope }}}]}`. Any other shape is refused and nothing is acknowledged. **To confirm by OHN.**
A received envelope must come from the issuer code of the connection (`{issuer}` or `{issuer}/{module}`), name the same tenant, jurisdiction, facility and epoch, carry a correct digest and signature, and follow the order 1, 2, 3 for each record. Otherwise it is quarantined.
On OHN-24 the acknowledgement means stored in the Medicuria inbox. The decision of the local owner cannot be returned there.

**Feedback pages.** On the specification path the answer may carry `next_cursor`; Medicuria sends it back as `?cursor=` until it is absent, at most 10 pages for each poll.
**Refusals.** Medicuria reads `code`, or `error` when there is no `code`. Its own refusals carry `error` and `details`.
**Duplicates.** A `duplicate` receipt with the `applied_version` of the event counts as applied.

**Reconciliation.** Periods are compared on the envelope `recorded_at`. OHN-24 has no comparison. Medicuria offers the same events again and counts the duplicates. The result is `STORED_ONLY`, never `RECONCILED`. An event that OHN had lost is stored again by this and raised as an exception.

## 5. Datasets

Outbound, so OHN registers their schemas: `clinical.diagnostic.verified.v1`, `clinical.diagnostic.corrected.v1`, `surveillance.case.revised.v1`, `programme.intervention.recorded.v1`, `report.snapshot.approved.v1`, `report.snapshot.revised.v1`, `claims.claim.submitted.v1`.

Inbound: `claims.claim.adjudicated.v1`, `coverage.eligibility.decided.v1`, `coverage.reservation.changed.v1`, `finance.settlement.confirmed.v1`, `finance.settlement.reversed.v1`, `surveillance.task.assigned.v1`, `surveillance.task.feedback.v1`, `policy.pack.published.v1`.

The exact fields are in `Domain.java` of `services/programmes-core` and come from section 11. The specification names the task events `surveillance.task.assigned.v1 / feedback.v1`; Medicuria reads the second as `surveillance.task.feedback.v1`. OHN-24 event names allow this form.

## 6. Alignment with the OHN receiving side (branch `claude/health-exchange-receiving`, 888e6cda)

Taken from OHN: platform tokens (`private_key_jwt` and exchange), one epoch per sender, `next_cursor`, `recorded_at` periods, semantic `schema_version` (already required), `error` as a fallback refusal code, `applied_version` on duplicates.
Kept by Medicuria, for OHN to correct in its OpenAPI file: the envelope names are `source_system` and `payload_digest` (specification section 11, and what OHN's `Envelopes.java` checks); its OpenAPI lists `source_namespace` and `digest`, which are receipt names. Medicuria sends one event per request and does not use the batch form (207).

## 7. What OHN must add

1. Confirm the token request, the classification values and the pull answer (sections 2 to 4).
2. Register the outbound schemas and give each hospital its client, ids, subscription and public key.
3. A subscriber in OHN-56 that takes `surveillance.case.revised.v1` and `clinical.diagnostic.*`, so a hospital push reaches the case table without double counting the present pull.
4. Consumers for `programme.intervention.recorded.v1` and `report.snapshot.*`.
5. A business receipt for each event (`applied`, `rejected`, `quarantined`). OHN-24 tells a publisher only that the event was stored.
6. The signed feedback events of section 5, published in order for each record.
7. A comparison of ids, digests and applied versions for a dataset and a period.
8. A business answer to feedback: applied or refused.
9. Points 5 to 8 exist together when OHN serves the specification paths in `contracts/openapi/medicuria-ohn-exchange-v1.yaml`. The hospital then changes the destination profile to `health_exchange_v1`. No Medicuria release is needed for that.
10. An identity link event type. The specification has none, so identity links stay local.
11. Done on the OHN receiving branch (section 2.2): facility merge notices reach OHN-04 through OHN-24, and OHN-04 decisions come back as signed feedback. To confirm by OHN: the dataset registration in each jurisdiction, and the Health ID retirement event when OHN-04 retires a Health ID for a reason other than a facility notice.
12. Confirm that `/health-ids/resolve`, `/mpi/match` and `/patients` accept the `health_exchange_sender` facility token, or name the role and purpose they need.

Destination profile `disabled` is the first choice on X-F-P01 and can never be activated. With no active connection Medicuria reports `not configured`, local work continues and messages wait.

## 8. UHC adapters (payer, CSU registry, enrolment authority, tariffs)

The specification names the pages (UHC-F-P02 to P05) and their fields but no wire format for a payer or the CSU registry, and OHN-30 and OHN-51 are not used by this foundation (section 1). Medicuria therefore defines one small HTTPS contract that a payer, the registry or the authority serves directly or through a gateway. It is configured per hospital in `uhc_adapters` (one person drafts, a second activates; REAL mode needs gate evidence and the deployment authorisation) and behind the facility settings `uhc_registry_adapter`, `uhc_authority_adapter`, `uhc_eligibility_adapter` and `uhc_tariff_adapter`, all 0 at installation.

Transport: the same guarded client as OHN (HTTPS only, no redirect, 1 MiB answer limit, loopback and link-local refused, private networks only when approved). Authentication is OAuth client credentials (`grant_type=client_credentials`, Basic client authentication, optional `scope`) or mTLS with a PKCS#12 certificate from the secret store (`<facility>.<certificateRef>` and `<certificateRef>-pass`); both can be combined. Every request carries `Idempotency-Key: <command id>`; a repeated command is answered from the record and is not sent again. Time limit per adapter, 1 to 60 seconds.

| Adapter | Request | Answer Medicuria accepts |
|---|---|---|
| ELIGIBILITY (UHC-F-P04) | `POST /eligibility-inquiries` `{inquiry_ref, scheme_ref, member_ref, provider_ref, encounter_ref, service_codes[], service_date, policy_version?}` | `{inquiry_ref (same), member_ref (same), decision: covered/partial/not_covered, expiry (future date or date-time), package_version, service_line_restrictions[] (required when partial), reason_codes[]?, decision_ref?}` |
| REGISTRY (UHC-F-P02) | `POST /beneficiary-searches` `{query_ref, scheme_ref, issuer, identifier, service_date}` | `{matches: [{member_ref, scheme_ref, status: active/inactive/suspended, assurance: exact/probable, valid_from, valid_to?}]}` at most 20 |
| AUTHORITY (UHC-F-P03) | `GET /applications/{Medicuria request id}` | `{application_ref (same), status: pending/approved/declined, decision_ref (required unless pending), membership_ref? (approved only), reason_codes[]?}` |
| TARIFF (UHC-F-P05) | `POST /tariff-lookups` `{lookup_ref, service_codes[], service_date, package_code?}` | `{tariff_version, currency (ISO 4217), lines: [{service_code (one asked for), package_code, amount_minor (integer), covered}]}` |

Anything else (a timeout, a refusal, a token failure, an unreadable or out-of-contract answer) is recorded as `UNKNOWN` with a short code. `UNKNOWN` and `UNCONFIGURED` are never shown as "not covered", nothing is enrolled, and care continues. The local patient id and the registry identifier are not kept in the answer record; an answer is kept as a dated reference (`current` until the payer's expiry or the adapter's reference minutes) and never decides anything: the reviewer still records an enrolment decision with the authority reference, and an approval against a `declined` authority answer is refused. Without a tariff adapter, UHC-F-P05 uses only tariffs the hospital copied from the payer's publication and a second person approved (`uhc_tariffs`, shipped empty); with neither there is no price.

UHC-F-P08 (consumption, release, reversal): section 11 defines no dataset for it, so the page stays closed and nothing is sent. A dataset would have to be agreed and added to section 11 first.
