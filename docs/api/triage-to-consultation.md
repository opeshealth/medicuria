# Medicuria: triage to doctor's queue to consultation: API reference

<!-- GENERATED FILE. Do not edit. Source: contracts/openapi/medicuria-triage-to-consultation-v1.json. Tool: python tools/render_api_reference.py -->

This page is generated from the contract [`contracts/openapi/medicuria-triage-to-consultation-v1.json`](../../contracts/openapi/medicuria-triage-to-consultation-v1.json) (contract version 1.10.0, OpenAPI 3.1.0). Do not edit it by hand: change the contract, then run `python tools/render_api_reference.py`. `python tools/render_api_reference.py --check` fails when this page and the contract differ.

The front page is [README.md](README.md). How to try the calls on the test stack, and what is not possible today, is in [SANDBOX.md](SANDBOX.md).

The requests a nurse and a doctor's screens send from a patient's arrival at triage to a saved consultation.

This contract describes the service as it behaves. Version 1.0.0 was written before the code of the first delivery; version 1.1.0 brings every element in line with the delivered code. What changed, including two changes of behaviour, is listed under `x-changelog`.

What it covers: recording arrival, the triage steps (first look, queue, payment check, call, assessment, signing), reading again what was recorded on a case and where its patient stands for the doctor's queue, sending the patient to a consultation point, the doctor's queue and its actions, the doctor's read of the triage record and of the patient, opening the visit, saving a consultation note and reading it back.

Marks. An element marked `x-status: planned-first-delivery` is agreed but not yet implemented. No element carries that mark in this version. The service's inconsistencies are documented as they are, not corrected (for example a stale revision is answered 412 on a triage command and 409 on a queue ticket).

Rules that apply to every request:
- The caller is identified only by the bearer token. The hospital, the facility, the staff member, the time and the proof of access to the patient are never taken from the request. A request carrying any of the headers Origin, Cookie, Expect, Transfer-Encoding, X-Tenant-Id, X-Facility-Id, X-Patient-Id, X-Actor-Id, X-Clinical-Evidence or X-Forwarded-User is refused with 400.
- A request with a body must send exactly `Content-Type: application/json` (no charset parameter).
- Identifiers are lowercase UUIDs.
- Every answer, success or refusal, carries the header `X-Request-ID` and is never cached.
- Every refusal has the same two-field body: `status` (the HTTP status) and `code`. Each operation lists the codes it can answer for each status.
- A patient has at most one live consultation ticket (waiting, called or in consultation) in a facility.
- A patient who is outside the caller's care, in another facility, or whom the caller's role may not see is answered as not found, so that nothing is disclosed.

Extensions used on each operation: `x-required-capabilities` (the permissions checked by the service), `x-state-transitions` (what the request changes), `x-retry` (what to do after a lost reply). Each path also carries `x-method-not-allowed`: the answer when the path is called with a method this service does not accept there.

## Address and sign-in

- Address: `https://{cellHost}/api/v1`. The hospital's clinical service. All paths below are under /api/v1. With the contract's placeholder values this reads `https://hospital.example.invalid/api/v1`.
- Sign-in (`bearerAuth`): HTTP `bearer` token. The staff member's access token, verified by the service. The hospital, facility, staff member and permissions are taken from it and from the staff roster, never from the request.

The examples on this page read three kinds of shell variable. Set them before you run a command:

- `MEDICURIA_API`: the address above, without a trailing slash.
- `MEDICURIA_TOKEN`: the access token of the signed-in staff member.
- One variable per path parameter, for example `PATIENT_ID` for `{patientId}`.

The examples are written for a POSIX shell (Linux, macOS, Git Bash). The identifiers and values in them are the contract's own examples: they are invented and belong to no patient.

## Operations

| Operation | What it does | Group |
|---|---|---|
| [POST /triage/patients/{patientId}/cases/{caseId}/intake](#op-recordtriagearrival) | Record that a patient has arrived at triage | Triage |
| [POST /triage/patients/{patientId}/cases/{caseId}/commands](#op-sendtriagecommand) | Carry out one triage step on a case | Triage |
| [GET /triage/patients/{patientId}/cases/{caseId}/handoff](#op-readtriagehandoff) | Read where a triage case's patient stands for the doctor's queue | Triage |
| [GET /triage/patients/{patientId}/cases/{caseId}/assessment](#op-readtriageassessment) | Read what was recorded on a triage case | Triage |
| [GET /triage/facility-queue](#op-listtriagequeue) | List the triage cases of the patients in the caller's care | Triage |
| [GET /triage/consultation-points](#op-listconsultationpoints) | List the facility's consultation points and their staff | Consultation queue |
| [POST /triage/consultation-queue](#op-sendtoconsultationpoint) | Send a patient to a consultation point's queue | Consultation queue |
| [GET /triage/consultation-queue](#op-listconsultationqueue) | List the live tickets of the doctor's consultation points | Consultation queue |
| [POST /triage/consultation-queue/returns](#op-returntoconsultation) | A patient of a finished or paused consultation is back | Consultation queue |
| [POST /triage/consultation-queue/{entryId}](#op-actonconsultationticket) | Call, record no answer, start, complete or remove a ticket | Consultation queue |
| [GET /triage/consultation-queue/{entryId}/triage](#op-readtriageforticket) | Read what triage recorded for a queued patient | Consultation queue |
| [GET /triage/consultation-patients/{entryId}](#op-readpatientforticket) | Read the registered patient behind a ticket | Consultation queue |
| [GET /triage/reception-queue](#op-listreceptionqueue) | Today's queue as the front desk sees it | Consultation queue |
| [POST /triage/reception-queue/{entryId}](#op-actonreceptionqueueticket) | Call, call again, no answer, gone in or remove, from the front desk | Consultation queue |
| [POST /clinical/patients/{patientId}/encounters/{encounterId}/provision](#op-provisionencounter) | Create an empty planned visit for a patient | Consultation record |
| [POST /clinical/patients/{patientId}/encounters/{encounterId}/commands](#op-sendencounternotecommand) | Save one part of a consultation note | Consultation record |
| [GET /clinical/patients/{patientId}/encounters/{encounterId}/summary](#op-readencountersummary) | Read the state of a visit | Consultation record |
| [GET /clinical/patients/{patientId}/encounters/{encounterId}/note-index](#op-listencounternotes) | List the notes of a visit | Consultation record |
| [GET /clinical/patients/{patientId}/encounters/{encounterId}/notes/{noteId}](#op-readencounternote) | Read one note with its text | Consultation record |

## Permissions at a glance

| Operation | Permission checked by the service | Access to the patient |
|---|---|---|
| [POST /triage/patients/{patientId}/cases/{caseId}/intake](#op-recordtriagearrival) | `triage:intake`. | The caller needs current access to this patient for triage:intake, and the patient's registration must be active in this facility. |
| [POST /triage/patients/{patientId}/cases/{caseId}/commands](#op-sendtriagecommand) | By action: `FIRST_LOOK` needs `triage:assess`; `QUEUE_ENQUEUE` needs `triage:queue`; `PAYMENT_CHECK` needs `triage:queue`; `QUEUE_CALL` needs `triage:queue`; `ASSESSMENT_BEGIN` needs `triage:assess`; `ASSESSMENT_NARRATIVE` needs `triage:assess`; `OBSERVATION_RECORD` needs `triage:assess`; `OBSERVATION_SET` needs `triage:assess`; `ASSESSMENT_ATTEST` needs `triage:sign`. When ASSESSMENT_ATTEST names a consultation point in reference: `triage:queue` or `triage:handover`. | The caller needs current access to this patient for the permission of the action. Without it the answer is 404. |
| [GET /triage/patients/{patientId}/cases/{caseId}/handoff](#op-readtriagehandoff) | `triage:read`. | The caller needs current access to this patient for triage:read; otherwise the answer is 404. A case of another patient or of another facility is answered 404 as well. |
| [GET /triage/patients/{patientId}/cases/{caseId}/assessment](#op-readtriageassessment) | `triage:read`. | The caller needs current access to this patient for triage:read; otherwise the answer is 404. A case of another patient or of another facility is answered 404 as well. |
| [GET /triage/facility-queue](#op-listtriagequeue) | `triage:read`. | Each case is listed only when the caller has current access to that patient for triage:read. A caller without triage:read is answered 404. |
| [GET /triage/consultation-points](#op-listconsultationpoints) | `triage:read` or `consultation:manage`. |  |
| [POST /triage/consultation-queue](#op-sendtoconsultationpoint) | When source is TRIAGE: `triage:queue` or `triage:handover`. When source is REGISTRATION: `triage:queue`. When source is SCAN: `triage:queue` or `consultation:checkin`. | Staff need current access to this patient for triage:read. A check-in identity (consultation:checkin with source SCAN) is limited to the patients in its own verified scope. Otherwise the answer is 404. The patient's registration must be active. |
| [GET /triage/consultation-queue](#op-listconsultationqueue) | `triage:read`. When pointId names a point the caller is not assigned to: `triage:queue` or `consultation:manage`. | A ticket is shown only when its patient is in the caller's care and the caller has current access to that patient for triage:read. |
| [POST /triage/consultation-queue/returns](#op-returntoconsultation) | `triage:queue` or `triage:receive`. The nurse who runs the queue or a receiving clinician. | The caller needs current access to the patient for triage:read; otherwise the answer is 404. |
| [POST /triage/consultation-queue/{entryId}](#op-actonconsultationticket) | When action is START, COMPLETE, PAUSE, RESUME or SEND_TO: `triage:receive`; assignment to the consultation point: always, except for the clinician who started the consultation. When action is TAKE_OVER: `triage:receive`; assignment to the consultation point: never. When action is CALL, NO_ANSWER, REMOVE, SENT_IN or RETURN: `triage:queue` or `triage:receive`; assignment to the consultation point: only when the caller does not hold triage:queue. A missing permission or a missing assignment to the ticket's consultation point is answered 403 permission_denied. Opening the visit on START uses the caller's encounter.read, encounter.provision and encounter.write when the caller holds them; they are not required. | The caller needs current access to the ticket's patient for triage:read; otherwise the answer is 404. |
| [GET /triage/consultation-queue/{entryId}/triage](#op-readtriageforticket) | `triage:read`. When the caller is not assigned to the ticket's point: `triage:queue`. | The patient must be in the caller's care and the caller needs current access to that patient for triage:read; otherwise the answer is 404. |
| [GET /triage/consultation-patients/{entryId}](#op-readpatientforticket) | `triage:read`. When the caller is not assigned to the ticket's point: `triage:queue`. | The patient must be in the caller's care and the caller needs current access to that patient for triage:read; otherwise the answer is 404. |
| [GET /triage/reception-queue](#op-listreceptionqueue) | `consultation:arrival` or `consultation:manage`. A caller without either permission is answered 403 permission_denied. | None: no clinical data is read or returned. The registered patient is named only when the caller's care scope covers them. |
| [POST /triage/reception-queue/{entryId}](#op-actonreceptionqueueticket) | `consultation:arrival` or `consultation:manage`. A caller without either permission is answered 403 permission_denied. | None: no clinical data is read or returned. The registered patient is named only when the caller's care scope covers them. |
| [POST /clinical/patients/{patientId}/encounters/{encounterId}/provision](#op-provisionencounter) | `encounter.provision`. | The caller needs current access to this patient for encounter.provision, and the patient's registration must be active in this facility; otherwise the answer is 404. |
| [POST /clinical/patients/{patientId}/encounters/{encounterId}/commands](#op-sendencounternotecommand) | `note.write`. | The caller needs current access to this patient for note.write; otherwise the answer is 404. |
| [GET /clinical/patients/{patientId}/encounters/{encounterId}/summary](#op-readencountersummary) | `encounter.read`. | The caller needs current access to this patient for encounter.read; otherwise the answer is 404. |
| [GET /clinical/patients/{patientId}/encounters/{encounterId}/note-index](#op-listencounternotes) | `note.read`. When to see confidential notes in the list: `note.read.confidential`. | The caller needs current access to this patient for note.read; otherwise the answer is 404. |
| [GET /clinical/patients/{patientId}/encounters/{encounterId}/notes/{noteId}](#op-readencounternote) | `note.read`. When the note is confidential: `note.read.confidential`. | The caller needs current access to this patient for note.read; otherwise the answer is 404. |

## Retry rules at a glance

| Operation | Retry rule | After a lost reply |
|---|---|---|
| [POST /triage/patients/{patientId}/cases/{caseId}/intake](#op-recordtriagearrival) | `replay-by-command-id` | Send the identical request again (same case identifier, command identifier and appointment); the first answer comes back with status 200 and replay true. |
| [POST /triage/patients/{patientId}/cases/{caseId}/commands](#op-sendtriagecommand) | `replay-by-command-id` | Send the identical request again (same command identifier, same expectedRevision, same content): the first receipt comes back with replay true and nothing is recorded or moved a second time, and for a signature handoff reports where the patient is at that moment; do not re-read the case and change expectedRevision, because the same command identifier with different content is answered 404. |
| [GET /triage/patients/{patientId}/cases/{caseId}/handoff](#op-readtriagehandoff) | `safe` | Send the request again; the read changes nothing. |
| [GET /triage/patients/{patientId}/cases/{caseId}/assessment](#op-readtriageassessment) | `safe` | Send the request again; the read changes nothing. |
| [GET /triage/facility-queue](#op-listtriagequeue) | `safe` | Send the request again. |
| [GET /triage/consultation-points](#op-listconsultationpoints) | `safe` | Send the request again. |
| [POST /triage/consultation-queue](#op-sendtoconsultationpoint) | `idempotent-by-natural-key` | Send the same request again: a patient has one live ticket in the facility, so a patient who was queued or moved is answered 200 with that ticket (created false, moved false), and a held patient is answered 202 again. |
| [GET /triage/consultation-queue](#op-listconsultationqueue) | `safe` | Send the request again. |
| [POST /triage/consultation-queue/returns](#op-returntoconsultation) | `idempotent-by-natural-key` | Send the request again: a patient who already waits is answered with the ticket they hold. |
| [POST /triage/consultation-queue/{entryId}](#op-actonconsultationticket) | `replay-by-command-id` | If the request carried a commandId, send the identical request again and the first answer comes back with replay true; if it did not, read the queue again and send the action again only when the ticket does not already show its result. |
| [GET /triage/consultation-queue/{entryId}/triage](#op-readtriageforticket) | `safe` | Send the request again; each read adds one audit entry and changes nothing else. |
| [GET /triage/consultation-patients/{entryId}](#op-readpatientforticket) | `safe` | Send the request again; each read adds audit entries and changes nothing else. |
| [GET /triage/reception-queue](#op-listreceptionqueue) | `safe` | Read the list again; reading changes nothing. |
| [POST /triage/reception-queue/{entryId}](#op-actonreceptionqueueticket) | `replay-by-command-id` | Send the identical request again with the same commandId; the first answer comes back with replay true. |
| [POST /clinical/patients/{patientId}/encounters/{encounterId}/provision](#op-provisionencounter) | `re-read-then-retry` | Read the visit summary: if it answers 200 the visit exists and the first request succeeded; if it answers 404, send the request again with the same encounter identifier. |
| [POST /clinical/patients/{patientId}/encounters/{encounterId}/commands](#op-sendencounternotecommand) | `replay-by-command-id` | Send the identical request again (same command identifier, same expectedRevision, same content); the first answer comes back with replay true. The same command identifier with different content is answered 404. |
| [GET /clinical/patients/{patientId}/encounters/{encounterId}/summary](#op-readencountersummary) | `safe` | Send the request again. |
| [GET /clinical/patients/{patientId}/encounters/{encounterId}/note-index](#op-listencounternotes) | `safe` | Send the request again. |
| [GET /clinical/patients/{patientId}/encounters/{encounterId}/notes/{noteId}](#op-readencounternote) | `safe` | Send the request again. |

## Triage

Arrival and the nurse's triage steps on one triage case.

<a id="op-recordtriagearrival"></a>

### POST `/triage/patients/{patientId}/cases/{caseId}/intake`

**Record that a patient has arrived at triage.** Operation name: `recordTriageArrival`.

Creates the triage case for this visit. The screen chooses the case identifier and the command identifier. The body is limited to 8192 bytes and the request must send its Content-Length. A repeat of the same request returns the first answer with status 200. A different request for a case identifier that already exists is refused with 409. The same command identifier sent with different content is answered 404.

#### Who may call it

Permission: `triage:intake`.

Access to the patient: The caller needs current access to this patient for triage:intake, and the patient's registration must be active in this facility.

#### Request

| Parameter | Where | Required | Type and limits | Meaning |
|---|---|---|---|---|
| `patientId` | path | yes | [Uuid](#type-uuid) | The patient. Anything that is not a lowercase UUID is answered 404. |
| `caseId` | path | yes | [Uuid](#type-uuid) | The triage case of this visit. Anything that is not a lowercase UUID is answered 404. |

Body (JSON, required):

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `commandId` | yes | [CommandId](#type-commandid) | Chosen by the screen, once per intended step, and sent again unchanged when the same step is retried. |
| `expectedRevision` | yes | always `0` | Always 0: the case does not exist yet. |
| `appointment` | no | [Uuid](#type-uuid) | The appointment this arrival belongs to, if any. |

No other member is accepted.

#### What it changes

| What | Action | From | To | Condition |
|---|---|---|---|---|
| triage case stage |  | no case with this identifier | ARRIVED | The new case starts at revision 1. |

#### Answers

**HTTP 200.** This arrival was already recorded by the same request. The first answer is repeated.

The receipt of an arrival that was already recorded by the same request.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `revision` | yes | always `1` |  |
| `eventDigest` | yes | [Digest](#type-digest) | The fingerprint of the audit entry this request produced. |
| `replay` | yes | always `true` |  |

Rules:

- `handoff` is never part of this body.

No other member is sent.

Headers always sent: `X-Request-ID`.

**HTTP 201.** Arrival recorded. The case is at stage ARRIVED, revision 1.

The receipt of a newly recorded arrival.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `revision` | yes | always `1` |  |
| `eventDigest` | yes | [Digest](#type-digest) | The fingerprint of the audit entry this request produced. |
| `replay` | yes | always `false` |  |

Rules:

- `handoff` is never part of this body.

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 404 | `not_found` | Not found, or not disclosed: the path is malformed, the record does not exist in this facility, or the caller has no current access to the patient. On triage and visit commands this is also the answer when the caller's role may not do the step, and when a command identifier is reused with different content. |
| 406 | `invalid_request` | The Accept header asks for something other than application/json. |
| 409 | `state_conflict` | A triage case with this identifier already exists and this is not a repeat of the request that created it. |
| 413 | `invalid_request` | The body is larger than this operation accepts. |
| 415 | `invalid_request` | The Content-Type is not exactly application/json. On triage and visit commands the code is invalid_request. |
| 422 | `invalid_request` | The request is well-formed HTTP but its content is not accepted: malformed JSON, an unknown or missing member, or a value outside its limits. Nothing was recorded. |
| 503 | `service_unavailable` | The service could not complete the request. Nothing is to be assumed recorded; follow the operation's retry rule. |

Any method other than POST. On this path the answer is HTTP 405 with code `invalid_request`.

#### After a lost reply

Retry rule: `replay-by-command-id`. Send the identical request again (same case identifier, command identifier and appointment); the first answer comes back with status 200 and replay true.

#### Examples

<a id="ex-recordtriagearrival-request-walkin"></a>

**Request `walkIn`.** A patient arriving without an appointment.

<!-- example: request recordTriageArrival walkIn -->
```sh
curl -sS -X POST "$MEDICURIA_API/triage/patients/$PATIENT_ID/cases/$CASE_ID/intake" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json" \
  -H "Content-Type: application/json" \
  -d '{"commandId":"00000000-0000-4000-8000-00000000f001","expectedRevision":0}'
```

<a id="ex-recordtriagearrival-response-201-recorded"></a>

**Expected answer `recorded`, HTTP 201.** recorded.

<!-- example: response recordTriageArrival 201 recorded -->
```json
{
  "revision": 1,
  "eventDigest": "5d1c0b7a9e3f24816c0d5a7b9e1f3c5d7a9b1c3e5f70819a2b4c6d8e0f1a2b3c",
  "replay": false
}
```

<a id="op-sendtriagecommand"></a>

### POST `/triage/patients/{patientId}/cases/{caseId}/commands`

**Carry out one triage step on a case.** Operation name: `sendTriageCommand`.

One request is one step, chosen by `action`. This contract describes only the nine actions this workflow uses: FIRST_LOOK, QUEUE_ENQUEUE, PAYMENT_CHECK, QUEUE_CALL, ASSESSMENT_BEGIN, ASSESSMENT_NARRATIVE, OBSERVATION_RECORD, OBSERVATION_SET and ASSESSMENT_ATTEST. The service accepts other actions on this path (priority, reassessment, escalation, handover and more); they are described in medicuria-m03-triage-restricted-v1.yaml and are not part of this contract.

Every request names the case revision it was prepared against (`expectedRevision`). If the case has changed since, the request is refused with 412 and nothing is recorded. An accepted step raises the revision by one.

The body is limited to 16384 bytes, a text value to 4000 characters, and the request must send its Content-Length. Unknown members, a member an action does not take, or malformed JSON are refused with 422.

Calling a routine patient (QUEUE_CALL) follows the hospital's payment rule: an emergency is always called; anyone else needs a recorded first look and a cleared payment, otherwise the call is refused with 409 and a code saying which is missing.

Sign and send. Signing the assessment (ASSESSMENT_ATTEST) may name a consultation point in `reference`. The caller then also needs the permission to send a patient (`triage:queue` or `triage:handover`); without it the answer is 404. A point that is unknown or closed is refused with 422, and a request to send that cannot be recorded is answered 503; in both cases nothing is signed. Without `reference` the request signs only, and the patient goes to the point they were already held for, if any.

The request to send is recorded together with the signature, as one change: both are recorded, or neither. A signing request that is refused (for example 404, 409, 412 or 422) therefore leaves no request to send, and a repeated signing request records nothing a second time and moves nobody. The request to send replaces any request still held for the patient. A patient who is with a doctor, or whose triage case was already seen by a doctor, is not sent: the signature is recorded and no request to send is recorded with it.

Once the signature is recorded the service queues the patient at once when the usual rule allows it (an emergency or the highest acuity at once; anyone else once the assessment is signed and payment is cleared). Otherwise, and also if the service stops between the two steps, it keeps re-checking the request until the patient is queued, the request is no longer needed, or the hospital's hold period has passed (see sending a patient to a consultation point). A failure after the signature cannot lose the request.

The answer to a signature carries `handoff`: QUEUED (the patient has a live ticket, at `pointId`), HELD (the patient will be queued at `pointId` when `waitingReason` clears) or NONE (the patient is in no queue and nothing is held). `handoff` is read after the signature is recorded and reading it changes nothing; on a repeated request it reports where the patient is at that moment. It is left out when the queue could not be read after the signature was recorded; the signature stands, and the screen reads it with GET /triage/patients/{patientId}/cases/{caseId}/handoff instead.

#### Who may call it

Permission: By action: `FIRST_LOOK` needs `triage:assess`; `QUEUE_ENQUEUE` needs `triage:queue`; `PAYMENT_CHECK` needs `triage:queue`; `QUEUE_CALL` needs `triage:queue`; `ASSESSMENT_BEGIN` needs `triage:assess`; `ASSESSMENT_NARRATIVE` needs `triage:assess`; `OBSERVATION_RECORD` needs `triage:assess`; `OBSERVATION_SET` needs `triage:assess`; `ASSESSMENT_ATTEST` needs `triage:sign`. When ASSESSMENT_ATTEST names a consultation point in reference: `triage:queue` or `triage:handover`.

Access to the patient: The caller needs current access to this patient for the permission of the action. Without it the answer is 404.

#### Request

| Parameter | Where | Required | Type and limits | Meaning |
|---|---|---|---|---|
| `patientId` | path | yes | [Uuid](#type-uuid) | The patient. Anything that is not a lowercase UUID is answered 404. |
| `caseId` | path | yes | [Uuid](#type-uuid) | The triage case of this visit. Anything that is not a lowercase UUID is answered 404. |

Body (JSON, required):

One triage step. `action` chooses the step and decides which other members are allowed.

**`action` = `FIRST_LOOK`**

The nurse's first look at the patient, before any payment question. Recording EMERGENCY, or replacing an earlier EMERGENCY, needs a reason in `rationale`.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `commandId` | yes | [CommandId](#type-commandid) | Chosen by the screen, once per intended step, and sent again unchanged when the same step is retried. |
| `expectedRevision` | yes | [TriageExpectedRevision](#type-triageexpectedrevision) | The case revision the screen last read. |
| `action` | yes | always `FIRST_LOOK` |  |
| `text` | yes | one of `EMERGENCY`, `NO_EMERGENCY_SIGNS` |  |
| `rationale` | no | [Rationale](#type-rationale) | The recorded reason for a step, where one is asked for. |

Rules:

- When `text` is `EMERGENCY`: `rationale` is present; `rationale` has at least 1 character.

No other member is accepted.

**`action` = `QUEUE_ENQUEUE`**

Add the patient to the queue of a triage station.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `commandId` | yes | [CommandId](#type-commandid) | Chosen by the screen, once per intended step, and sent again unchanged when the same step is retried. |
| `expectedRevision` | yes | [TriageExpectedRevision](#type-triageexpectedrevision) | The case revision the screen last read. |
| `action` | yes | always `QUEUE_ENQUEUE` |  |
| `reference` | yes | [Uuid](#type-uuid) | The triage station. |
| `rationale` | no | [Rationale](#type-rationale) | The recorded reason for a step, where one is asked for. |

No other member is accepted.

**`action` = `PAYMENT_CHECK`**

Ask billing for the payment state of this visit and record it on the case.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `commandId` | yes | [CommandId](#type-commandid) | Chosen by the screen, once per intended step, and sent again unchanged when the same step is retried. |
| `expectedRevision` | yes | [TriageExpectedRevision](#type-triageexpectedrevision) | The case revision the screen last read. |
| `action` | yes | always `PAYMENT_CHECK` |  |
| `rationale` | no | [Rationale](#type-rationale) | The recorded reason for a step, where one is asked for. |

No other member is accepted.

**`action` = `QUEUE_CALL`**

Call the patient to the triage station.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `commandId` | yes | [CommandId](#type-commandid) | Chosen by the screen, once per intended step, and sent again unchanged when the same step is retried. |
| `expectedRevision` | yes | [TriageExpectedRevision](#type-triageexpectedrevision) | The case revision the screen last read. |
| `action` | yes | always `QUEUE_CALL` |  |
| `rationale` | no | [Rationale](#type-rationale) | The recorded reason for a step, where one is asked for. |

No other member is accepted.

**`action` = `ASSESSMENT_BEGIN`**

Start assessing the called patient.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `commandId` | yes | [CommandId](#type-commandid) | Chosen by the screen, once per intended step, and sent again unchanged when the same step is retried. |
| `expectedRevision` | yes | [TriageExpectedRevision](#type-triageexpectedrevision) | The case revision the screen last read. |
| `action` | yes | always `ASSESSMENT_BEGIN` |  |
| `rationale` | no | [Rationale](#type-rationale) | The recorded reason for a step, where one is asked for. |

No other member is accepted.

**`action` = `ASSESSMENT_NARRATIVE`**

Save the assessment text (the complaint and what the nurse found).

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `commandId` | yes | [CommandId](#type-commandid) | Chosen by the screen, once per intended step, and sent again unchanged when the same step is retried. |
| `expectedRevision` | yes | [TriageExpectedRevision](#type-triageexpectedrevision) | The case revision the screen last read. |
| `action` | yes | always `ASSESSMENT_NARRATIVE` |  |
| `text` | yes | text, 1 to 4000 characters, pattern `^[^\u0000-\u0009\u000B-\u001F\u007F-\u009F]*$` | Must not be blank. Line breaks are allowed; other control characters are not. |
| `rationale` | no | [Rationale](#type-rationale) | The recorded reason for a step, where one is asked for. |

No other member is accepted.

**`action` = `OBSERVATION_RECORD`**

Record one measurement (for example one vital sign). One request per measurement.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `commandId` | yes | [CommandId](#type-commandid) | Chosen by the screen, once per intended step, and sent again unchanged when the same step is retried. |
| `expectedRevision` | yes | [TriageExpectedRevision](#type-triageexpectedrevision) | The case revision the screen last read. |
| `action` | yes | always `OBSERVATION_RECORD` |  |
| `observation` | yes | object | One measurement as entered. All five members are text. The nurse who recorded it is taken from the bearer token. (A `replaces` member exists for corrections, which are another action; it is refused here.) |
| `observation.id` | yes | [Uuid](#type-uuid) | Chosen by the screen; must be new on this case. |
| `observation.code` | yes | text, 1 to 64 characters | What was measured, for example HEART_RATE. Must not be blank. |
| `observation.value` | yes | text, 1 to 256 characters | The value as text. Must not be blank. |
| `observation.unit` | yes | text, 1 to 48 characters | The unit as text. Must not be blank. |
| `observation.takenAt` | yes | text (date-time) | When it was measured, as a UTC instant. Not before the arrival and not in the future. |
| `rationale` | no | [Rationale](#type-rationale) | The recorded reason for a step, where one is asked for. |

No other member is accepted.

**`action` = `OBSERVATION_SET`**

Record a set of measurements taken together (the vital signs of one check). All are recorded in one step, or none.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `commandId` | yes | [CommandId](#type-commandid) | Chosen by the screen, once per intended step, and sent again unchanged when the same step is retried. |
| `expectedRevision` | yes | [TriageExpectedRevision](#type-triageexpectedrevision) | The case revision the screen last read. |
| `action` | yes | always `OBSERVATION_SET` |  |
| `observations` | yes | list of objects, at least 1 item, at most 20 items | The measurements of the set. Their identifiers differ. |
| `observations[].id` | yes | [Uuid](#type-uuid) | Chosen by the screen; must be new on this case. |
| `observations[].code` | yes | text, 1 to 64 characters | What was measured, for example HEART_RATE. Must not be blank. |
| `observations[].value` | yes | text, 1 to 256 characters | The value as text. Must not be blank. |
| `observations[].unit` | yes | text, 1 to 48 characters | The unit as text. Must not be blank. |
| `observations[].takenAt` | yes | text (date-time) | When it was measured, as a UTC instant. Not before the arrival and not in the future. |
| `rationale` | no | [Rationale](#type-rationale) | The recorded reason for a step, where one is asked for. |

No other member is accepted.

**`action` = `ASSESSMENT_ATTEST`**

Sign the assessment. `reference` may name the consultation point to send the patient to; without it the patient goes to the point they are already held for, if any.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `commandId` | yes | [CommandId](#type-commandid) | Chosen by the screen, once per intended step, and sent again unchanged when the same step is retried. |
| `expectedRevision` | yes | [TriageExpectedRevision](#type-triageexpectedrevision) | The case revision the screen last read. |
| `action` | yes | always `ASSESSMENT_ATTEST` |  |
| `reference` | no | [Uuid](#type-uuid) | The consultation point to send the patient to. It must be an open point of the facility, and the caller must be allowed to send patients (triage:queue or triage:handover). |
| `rationale` | no | [Rationale](#type-rationale) | The recorded reason for a step, where one is asked for. |

No other member is accepted.

#### What it changes

| What | Action | From | To | Condition |
|---|---|---|---|---|
| triage case stage | `FIRST_LOOK` | ARRIVED, WAITING, CALLED | unchanged | Records the first-look outcome. It may be repeated. Recording EMERGENCY, or replacing an earlier EMERGENCY, needs a reason in rationale. |
| triage case stage | `QUEUE_ENQUEUE` | ARRIVED | WAITING | Places the case in the queue of the triage station named in reference. |
| triage case stage | `PAYMENT_CHECK` | ARRIVED, WAITING | unchanged | Records the payment state read from billing at this moment. It never allows a call by itself. |
| triage case stage | `QUEUE_CALL` | WAITING | CALLED | The case must not be on a safety hold or paused. An emergency is called at once. A routine patient needs a recorded first look and a cleared payment. |
| triage case stage | `ASSESSMENT_BEGIN` | CALLED | ASSESSING | The case must not be on a safety hold or paused. The caller becomes the assessing nurse. |
| triage case stage | `ASSESSMENT_NARRATIVE` | ASSESSING | unchanged | Replaces the assessment text. |
| triage case stage | `OBSERVATION_RECORD` | ASSESSING | unchanged | Adds one measurement. Its time must be between the arrival and now, and its identifier must be new on this case. |
| triage case stage | `OBSERVATION_SET` | ASSESSING | unchanged | Adds every measurement of the set, each under the rules of OBSERVATION_RECORD, or none of them. |
| triage case stage | `ASSESSMENT_ATTEST` | ASSESSING | ASSESSED | At least one measurement or an assessment text must be recorded, and the case must not be on a safety hold. Once the signature is recorded, the service re-checks at once the requests that are held for this patient. |
| consultation ticket | `ASSESSMENT_ATTEST` | no live ticket, a request held for the patient, WAITING or CALLED at another point | WAITING at the destination point (handoff QUEUED), or a held request (handoff HELD) | The destination is the point given in reference; without one, the point the patient is already held for; otherwise none. With reference, the request to send is recorded with the signature (both or neither), replaces any request held for the patient, and is re-checked until the patient is queued, the request is no longer needed or the hospital's hold period has passed; a patient with a live ticket at another point is moved as described for sending a patient. A patient who is with a doctor, or whose triage case was already seen, is not sent. |

#### Answers

**HTTP 200.** The step was recorded, or this is the repeat of a step already recorded (replay true). The answer to ASSESSMENT_ATTEST also carries `handoff` when the service could read where the patient is.

The answer to an accepted triage request. `revision` is the case revision after the step; `replay` is true when this answer repeats an earlier one for the same command identifier.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `revision` | yes | whole number, 1 to 2147483647 |  |
| `eventDigest` | yes | [Digest](#type-digest) | The fingerprint of the audit entry this request produced. |
| `replay` | yes | true or false |  |
| `handoff` | no | object | Only on the answer to ASSESSMENT_ATTEST. It is read after the signature is recorded, and reading it changes nothing. Left out when the queue could not be read after the signature was recorded. A repeat of the request reports where the patient is at that moment, not the first answer. |
| `handoff.outcome` | yes | one of `QUEUED`, `HELD`, `CONSULTED`, `NONE` |  |
| `handoff.pointId` | yes | [Uuid](#type-uuid) or null | The point of the patient's live ticket (QUEUED), of the finished consultation (CONSULTED) or of the held request (HELD); null when outcome is NONE. |
| `handoff.waitingReason` | no | [HeldReason](#type-heldreason) | Present only when outcome is HELD. |

Rules:

- In `handoff`: When `outcome` is `HELD`: `waitingReason` is present.
- In `handoff`: In every other case: `waitingReason` is absent.
- In `handoff`: When `outcome` is `NONE`: `pointId` is null.
- In `handoff`: In every other case: `pointId` is text.

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 404 | `not_found` | Not found, or not disclosed: the path is malformed, the record does not exist in this facility, or the caller has no current access to the patient. On triage and visit commands this is also the answer when the caller's role may not do the step, and when a command identifier is reused with different content. |
| 406 | `invalid_request` | The Accept header asks for something other than application/json. |
| 409 | `state_conflict`, `first_look_required`, `payment_not_cleared`, `payment_clearance_unavailable`, `payment_policy_not_configured`, `consultation_fee_not_configured` | The step is not allowed now. state_conflict: the case is not at a stage that allows this step (or is paused, on a safety hold, or has nothing documented to sign). The other codes are answered only for QUEUE_CALL on a routine patient: first_look_required (no first look recorded), payment_not_cleared, payment_clearance_unavailable (billing could not be asked), payment_policy_not_configured (the hospital has not set which payment states allow a call), consultation_fee_not_configured (the consultation fee is not set up). |
| 412 | `stale_revision` | The case has changed since expectedRevision. Nothing was recorded. |
| 413 | `invalid_request` | The body is larger than this operation accepts. |
| 415 | `invalid_request` | The Content-Type is not exactly application/json. On triage and visit commands the code is invalid_request. |
| 422 | `invalid_request` | The request is well-formed HTTP but its content is not accepted: malformed JSON, an unknown or missing member, or a value outside its limits. Nothing was recorded. |
| 503 | `service_unavailable` | The service could not complete the request. Nothing is to be assumed recorded; follow the operation's retry rule. |

Any method other than POST. On this path the answer is HTTP 405 with code `invalid_request`.

#### After a lost reply

Retry rule: `replay-by-command-id`. Send the identical request again (same command identifier, same expectedRevision, same content): the first receipt comes back with replay true and nothing is recorded or moved a second time, and for a signature handoff reports where the patient is at that moment; do not re-read the case and change expectedRevision, because the same command identifier with different content is answered 404.

#### Examples

<a id="ex-sendtriagecommand-request-firstlook"></a>

**Request `firstLook`.** First look: no emergency signs.

<!-- example: request sendTriageCommand firstLook -->
```sh
curl -sS -X POST "$MEDICURIA_API/triage/patients/$PATIENT_ID/cases/$CASE_ID/commands" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json" \
  -H "Content-Type: application/json" \
  -d '{"commandId":"00000000-0000-4000-8000-00000000f002","expectedRevision":1,"action":"FIRST_LOOK","text":"NO_EMERGENCY_SIGNS"}'
```

<a id="ex-sendtriagecommand-request-addtoqueue"></a>

**Request `addToQueue`.** Add the patient to a triage station's queue.

<!-- example: request sendTriageCommand addToQueue -->
```sh
curl -sS -X POST "$MEDICURIA_API/triage/patients/$PATIENT_ID/cases/$CASE_ID/commands" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json" \
  -H "Content-Type: application/json" \
  -d '{"commandId":"00000000-0000-4000-8000-00000000f003","expectedRevision":2,"action":"QUEUE_ENQUEUE","reference":"00000000-0000-4000-8000-000000005001"}'
```

<a id="ex-sendtriagecommand-request-recordvital"></a>

**Request `recordVital`.** Record one vital sign.

<!-- example: request sendTriageCommand recordVital -->
```sh
curl -sS -X POST "$MEDICURIA_API/triage/patients/$PATIENT_ID/cases/$CASE_ID/commands" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json" \
  -H "Content-Type: application/json" \
  -d '{"commandId":"00000000-0000-4000-8000-00000000f007","expectedRevision":6,"action":"OBSERVATION_RECORD","observation":{"id":"00000000-0000-4000-8000-00000000b501","code":"HEART_RATE","value":"88","unit":"/min","takenAt":"2026-12-12T08:41:00Z"}}'
```

<a id="ex-sendtriagecommand-request-recordvitalset"></a>

**Request `recordVitalSet`.** Record a set of vital signs in one step.

<!-- example: request sendTriageCommand recordVitalSet -->
```sh
curl -sS -X POST "$MEDICURIA_API/triage/patients/$PATIENT_ID/cases/$CASE_ID/commands" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json" \
  -H "Content-Type: application/json" \
  -d '{"commandId":"00000000-0000-4000-8000-00000000f017","expectedRevision":6,"action":"OBSERVATION_SET","observations":[{"id":"00000000-0000-4000-8000-00000000b511","code":"HEART_RATE","value":"88","unit":"/min","takenAt":"2026-12-12T08:41:00Z"},{"id":"00000000-0000-4000-8000-00000000b512","code":"RESPIRATORY_RATE","value":"18","unit":"/min","takenAt":"2026-12-12T08:41:00Z"}]}'
```

<a id="ex-sendtriagecommand-request-sign"></a>

**Request `sign`.** Sign the assessment without naming a consultation point.

<!-- example: request sendTriageCommand sign -->
```sh
curl -sS -X POST "$MEDICURIA_API/triage/patients/$PATIENT_ID/cases/$CASE_ID/commands" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json" \
  -H "Content-Type: application/json" \
  -d '{"commandId":"00000000-0000-4000-8000-00000000f008","expectedRevision":7,"action":"ASSESSMENT_ATTEST"}'
```

<a id="ex-sendtriagecommand-request-signandsend"></a>

**Request `signAndSend`.** Sign and send to a consultation point.

<!-- example: request sendTriageCommand signAndSend -->
```sh
curl -sS -X POST "$MEDICURIA_API/triage/patients/$PATIENT_ID/cases/$CASE_ID/commands" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json" \
  -H "Content-Type: application/json" \
  -d '{"commandId":"00000000-0000-4000-8000-00000000f008","expectedRevision":7,"action":"ASSESSMENT_ATTEST","reference":"00000000-0000-4000-8000-0000000000b1"}'
```

<a id="ex-sendtriagecommand-response-200-recorded"></a>

**Expected answer `recorded`, HTTP 200.** Any step other than signing.

<!-- example: response sendTriageCommand 200 recorded -->
```json
{
  "revision": 8,
  "eventDigest": "a41f0c9d2e7b5a6f8091c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718",
  "replay": false
}
```

<a id="ex-sendtriagecommand-response-200-signedandqueued"></a>

**Expected answer `signedAndQueued`, HTTP 200.** Signed, and the patient is in the doctor's queue.

<!-- example: response sendTriageCommand 200 signedAndQueued -->
```json
{
  "revision": 8,
  "eventDigest": "a41f0c9d2e7b5a6f8091c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718",
  "replay": false,
  "handoff": {
    "outcome": "QUEUED",
    "pointId": "00000000-0000-4000-8000-0000000000b1"
  }
}
```

<a id="ex-sendtriagecommand-response-200-signedandheld"></a>

**Expected answer `signedAndHeld`, HTTP 200.** Signed; the patient waits for payment before entering the doctor's queue.

<!-- example: response sendTriageCommand 200 signedAndHeld -->
```json
{
  "revision": 8,
  "eventDigest": "a41f0c9d2e7b5a6f8091c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718",
  "replay": false,
  "handoff": {
    "outcome": "HELD",
    "pointId": "00000000-0000-4000-8000-0000000000b1",
    "waitingReason": "AWAITING_PAYMENT"
  }
}
```

<a id="ex-sendtriagecommand-response-200-signednotsent"></a>

**Expected answer `signedNotSent`, HTTP 200.** Signed; no consultation point was named and nothing was held for the patient.

<!-- example: response sendTriageCommand 200 signedNotSent -->
```json
{
  "revision": 8,
  "eventDigest": "a41f0c9d2e7b5a6f8091c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718",
  "replay": false,
  "handoff": {
    "outcome": "NONE",
    "pointId": null
  }
}
```

<a id="op-readtriagehandoff"></a>

### GET `/triage/patients/{patientId}/cases/{caseId}/handoff`

**Read where a triage case's patient stands for the doctor's queue.** Operation name: `readTriageHandoff`.

The `handoff` that the answer to a signature carries, read again at this moment, so that the nurse's screen can show it after a reload: QUEUED (the patient has a live ticket, at `pointId`), HELD (the patient will be queued at `pointId` when `waitingReason` clears), CONSULTED (a doctor has finished the consultation of this triage case, at `pointId`) or NONE. When the patient is queued, `ticketState` says how far the ticket is: WAITING, CALLED or IN_CONSULTATION.

The read changes nothing: no ticket, held request or revision is touched, nothing is queued or released by it, and it may be repeated at will. The reason of a held request is worked out at the moment of the read (the stored reason is given when it cannot be worked out), so it follows the case: a request held before the assessment was signed reads AWAITING_PAYMENT once it is signed.

Access is that of reading the case itself. A live ticket is reported whichever triage case it was opened for, because a patient has one live ticket; a held request is reported only when it was made for this case or names no case. A finished consultation is reported only for this triage case, so a screen that lists signed patients can tell a patient a doctor has seen from a patient who was never sent.

The request has no body and no query string; a query string is answered 404.

#### Who may call it

Permission: `triage:read`.

Access to the patient: The caller needs current access to this patient for triage:read; otherwise the answer is 404. A case of another patient or of another facility is answered 404 as well.

#### Request

| Parameter | Where | Required | Type and limits | Meaning |
|---|---|---|---|---|
| `patientId` | path | yes | [Uuid](#type-uuid) | The patient. Anything that is not a lowercase UUID is answered 404. |
| `caseId` | path | yes | [Uuid](#type-uuid) | The triage case of this visit. Anything that is not a lowercase UUID is answered 404. |

This operation takes no body.

#### Answers

**HTTP 200.** Where the patient stands at this moment.

Where the patient of one triage case stands for the doctor's queue, read at this moment.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `handoff` | yes | object | Where the patient of one triage case stands for the doctor's queue: on the answer to a signature, and when it is read again later. QUEUED: the patient has a live consultation ticket; `pointId` is the point of that ticket, which is not always the point asked for (for example the patient is already with a doctor at another point). HELD: the patient will be queued at `pointId` when `waitingReason` clears. CONSULTED: a doctor has finished the consultation of this triage case, at `pointId`; nothing is left to send, and a request to send this case again is refused with `already_consulted`. NONE: the patient is in no queue, nothing is held for them and this triage case has not been seen by a doctor (for example no consultation point was named). The outcomes are looked for in this order: a live ticket, a finished consultation of this case, a held request, none. |
| `handoff.outcome` | yes | one of `QUEUED`, `HELD`, `CONSULTED`, `NONE` |  |
| `handoff.pointId` | yes | [Uuid](#type-uuid) or null | The point of the patient's live ticket (QUEUED), of the finished consultation (CONSULTED) or of the held request (HELD); null when outcome is NONE. |
| `handoff.waitingReason` | no | [HeldReason](#type-heldreason) | Present only when outcome is HELD. |
| `ticketState` | yes | one of `WAITING`, `CALLED`, `IN_CONSULTATION`, `null` | The state of the patient's live ticket when handoff.outcome is QUEUED; null otherwise. |

Rules:

- When `handoff` is object: `ticketState` is text.
- In every other case: `ticketState` is null.
- In `handoff`: When `outcome` is `HELD`: `waitingReason` is present.
- In `handoff`: In every other case: `waitingReason` is absent.
- In `handoff`: When `outcome` is `NONE`: `pointId` is null.
- In `handoff`: In every other case: `pointId` is text.

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 404 | `not_found` | Not found, or not disclosed: the path is malformed, the record does not exist in this facility, or the caller has no current access to the patient. On triage and visit commands this is also the answer when the caller's role may not do the step, and when a command identifier is reused with different content. |
| 406 | `invalid_request` | The Accept header asks for something other than application/json. |
| 503 | `service_unavailable` | The service could not complete the request. Nothing is to be assumed recorded; follow the operation's retry rule. |

Any method other than GET. On this path the answer is HTTP 405 with code `invalid_request`.

#### After a lost reply

Retry rule: `safe`. Send the request again; the read changes nothing.

#### Examples

<a id="ex-readtriagehandoff-call"></a>

**Request.**

<!-- example: call readTriageHandoff -->
```sh
curl -sS -X GET "$MEDICURIA_API/triage/patients/$PATIENT_ID/cases/$CASE_ID/handoff" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json"
```

<a id="ex-readtriagehandoff-response-200-heldforpayment"></a>

**Expected answer `heldForPayment`, HTTP 200.** Signed; the patient waits for payment.

<!-- example: response readTriageHandoff 200 heldForPayment -->
```json
{
  "handoff": {
    "outcome": "HELD",
    "pointId": "00000000-0000-4000-8000-0000000000b1",
    "waitingReason": "AWAITING_PAYMENT"
  },
  "ticketState": null
}
```

<a id="ex-readtriagehandoff-response-200-queued"></a>

**Expected answer `queued`, HTTP 200.** The patient is waiting in the doctor's queue.

<!-- example: response readTriageHandoff 200 queued -->
```json
{
  "handoff": {
    "outcome": "QUEUED",
    "pointId": "00000000-0000-4000-8000-0000000000b1"
  },
  "ticketState": "WAITING"
}
```

<a id="ex-readtriagehandoff-response-200-inconsultation"></a>

**Expected answer `inConsultation`, HTTP 200.** The doctor has started the consultation.

<!-- example: response readTriageHandoff 200 inConsultation -->
```json
{
  "handoff": {
    "outcome": "QUEUED",
    "pointId": "00000000-0000-4000-8000-0000000000b1"
  },
  "ticketState": "IN_CONSULTATION"
}
```

<a id="ex-readtriagehandoff-response-200-consulted"></a>

**Expected answer `consulted`, HTTP 200.** A doctor has finished the consultation of this triage case.

<!-- example: response readTriageHandoff 200 consulted -->
```json
{
  "handoff": {
    "outcome": "CONSULTED",
    "pointId": "00000000-0000-4000-8000-0000000000b1"
  },
  "ticketState": null
}
```

<a id="ex-readtriagehandoff-response-200-none"></a>

**Expected answer `none`, HTTP 200.** The patient is in no queue and nothing is held.

<!-- example: response readTriageHandoff 200 none -->
```json
{
  "handoff": {
    "outcome": "NONE",
    "pointId": null
  },
  "ticketState": null
}
```

<a id="op-readtriageassessment"></a>

### GET `/triage/patients/{patientId}/cases/{caseId}/assessment`

**Read what was recorded on a triage case.** Operation name: `readTriageAssessment`.

What the nurse saved on the case, so that the assessment screen shows it after a reload: the reason for the visit, the assessment text, the texts added after signing, the measurements recorded as not taken, and every measurement with its identifier, the staff member who recorded it and its correction links. `stage`, `revision` and `signed` say where the case stands; `revision` is the value to send as `expectedRevision` with the next step.

Unlike the doctor's read by ticket, every version of a measurement is listed: a corrected measurement stays in the list with `replacedBy` naming its correction, and the correction names it in `replaces`. The current values are those whose `replacedBy` is null.

`recordedBy` is the staff identifier stored with the measurement. This contract has no operation that turns a staff identifier into a name: a screen shows a name only for an identifier it already knows, for example the signed-in user's own. The time a value was saved is not part of this answer; it exists only in the case's change history, which is outside this contract. `takenAt` is when the measurement was taken.

The read changes nothing and may be repeated at will. Access is that of reading the case itself. The request has no body and no query string; a query string is answered 404.

#### Who may call it

Permission: `triage:read`.

Access to the patient: The caller needs current access to this patient for triage:read; otherwise the answer is 404. A case of another patient or of another facility is answered 404 as well.

#### Request

| Parameter | Where | Required | Type and limits | Meaning |
|---|---|---|---|---|
| `patientId` | path | yes | [Uuid](#type-uuid) | The patient. Anything that is not a lowercase UUID is answered 404. |
| `caseId` | path | yes | [Uuid](#type-uuid) | The triage case of this visit. Anything that is not a lowercase UUID is answered 404. |

This operation takes no body.

#### Answers

**HTTP 200.** What is saved on the case at this moment.

What is saved on one triage case, for the nurse who records it.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `caseId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `patientId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `stage` | yes | [TriageStage](#type-triagestage) | Where a triage case stands. ARRIVED: arrival recorded. WAITING: in a triage station's queue. CALLED: called by the nurse. ASSESSING: being assessed. ASSESSED: assessment signed. PRIORITIZED, ASSIGNED, HANDED_OVER and CLOSED belong to later steps outside this contract. |
| `revision` | yes | whole number, 1 to 2147483647 | The case revision. Send it as expectedRevision with the next step. |
| `signed` | yes | true or false | True once the nurse has signed the assessment. |
| `arrivalReason` | yes | text or null |  |
| `narrative` | yes | text or null | The nurse's assessment text. |
| `addenda` | yes | list of text | Texts added after signing. |
| `declinedMeasurements` | yes | list of objects | Measurements recorded as not taken, each with the reason given. Recording one is an action outside this contract; what was recorded is returned here. |
| `declinedMeasurements[].code` | yes | text | What was not measured, for example WEIGHT. |
| `declinedMeasurements[].reason` | yes | text |  |
| `priorityCode` | yes | text or null |  |
| `observations` | yes | list of objects | Every measurement recorded on the case, oldest first, corrected ones included. |
| `observations[].id` | yes | [Uuid](#type-uuid) | The identifier the screen chose when it recorded the measurement. It does not change. |
| `observations[].code` | yes | text |  |
| `observations[].value` | yes | text |  |
| `observations[].unit` | yes | text |  |
| `observations[].takenAt` | yes | text (date-time) |  |
| `observations[].recordedBy` | yes | [Uuid](#type-uuid) | The staff member who recorded it, as the staff identifier stored with the measurement. Not a name. |
| `observations[].replaces` | yes | [Uuid](#type-uuid) or null | The earlier measurement this one corrects; null when it corrects none. |
| `observations[].replacedBy` | yes | [Uuid](#type-uuid) or null | The later measurement that corrects this one; null when this is the current value. |

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 404 | `not_found` | Not found, or not disclosed: the path is malformed, the record does not exist in this facility, or the caller has no current access to the patient. On triage and visit commands this is also the answer when the caller's role may not do the step, and when a command identifier is reused with different content. |
| 406 | `invalid_request` | The Accept header asks for something other than application/json. |
| 503 | `service_unavailable` | The service could not complete the request. Nothing is to be assumed recorded; follow the operation's retry rule. |

Any method other than GET. On this path the answer is HTTP 405 with code `invalid_request`.

#### After a lost reply

Retry rule: `safe`. Send the request again; the read changes nothing.

#### Examples

<a id="ex-readtriageassessment-call"></a>

**Request.**

<!-- example: call readTriageAssessment -->
```sh
curl -sS -X GET "$MEDICURIA_API/triage/patients/$PATIENT_ID/cases/$CASE_ID/assessment" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json"
```

<a id="ex-readtriageassessment-response-200-withcorrection"></a>

**Expected answer `withCorrection`, HTTP 200.** An assessment in progress, with one corrected measurement.

<!-- example: response readTriageAssessment 200 withCorrection -->
```json
{
  "caseId": "00000000-0000-4000-8000-0000000000c1",
  "patientId": "00000000-0000-4000-8000-0000000000a1",
  "stage": "ASSESSING",
  "revision": 9,
  "signed": false,
  "arrivalReason": "Headache",
  "narrative": "Headache for two days, no fever reported.",
  "addenda": [],
  "declinedMeasurements": [
    {
      "code": "WEIGHT",
      "reason": "Patient unable to stand"
    }
  ],
  "priorityCode": null,
  "observations": [
    {
      "id": "00000000-0000-4000-8000-0000000000f1",
      "code": "HEART_RATE",
      "value": "188",
      "unit": "/min",
      "takenAt": "2026-12-12T08:41:00Z",
      "recordedBy": "00000000-0000-4000-8000-0000000000d1",
      "replaces": null,
      "replacedBy": "00000000-0000-4000-8000-0000000000f2"
    },
    {
      "id": "00000000-0000-4000-8000-0000000000f2",
      "code": "HEART_RATE",
      "value": "88",
      "unit": "/min",
      "takenAt": "2026-12-12T08:41:00Z",
      "recordedBy": "00000000-0000-4000-8000-0000000000d1",
      "replaces": "00000000-0000-4000-8000-0000000000f1",
      "replacedBy": null
    }
  ]
}
```

<a id="op-listtriagequeue"></a>

### GET `/triage/facility-queue`

**List the triage cases of the patients in the caller's care.** Operation name: `listTriageQueue`.

The nurse's triage board. `view` chooses the list. A patient the caller has no current access to is left out, never shown. When the consent check gave no answer for some patients, they are left out too and `consentUnanswered` counts them; show that number and offer to read the list again. At most 1000 cases are returned, oldest arrival first; `truncated` is true when a limit was reached, so a partial list is never presented as the whole list. A result may be up to five seconds old, and up to thirty seconds old while the service is busy.

For a routine patient who is still ARRIVED or WAITING in the FACILITY_QUEUE and STATION_QUEUE views, the payment shown is read from billing at the time of the request (`paymentCleared` is then true or false). It is for display only and never allows a call by itself.

A parameter may appear only once. Unknown parameters, a missing `view`, or `stationOrClinician` and `after` sent with a view that does not take them are refused with 400. Freshness. The answer may be a copy up to one second older than the latest triage write by another user (and is never kept longer than five seconds), so a burst of writes cannot force one read per request. It is never older than the caller's own latest committed triage command: after a 200 from `sendTriageCommand`, the caller's next read of this list shows that step (its stage and revision).

#### Who may call it

Permission: `triage:read`.

Access to the patient: Each case is listed only when the caller has current access to that patient for triage:read. A caller without triage:read is answered 404.

#### Request

| Parameter | Where | Required | Type and limits | Meaning |
|---|---|---|---|---|
| `view` | query | yes | one of `FACILITY_QUEUE`, `STATION_QUEUE`, `PENDING_HANDOVERS`, `MANUAL_ESCALATIONS`, `PENDING_REASSESSMENTS`, `SAFETY_HOLDS`, `CLINICIAN_WORKLIST`, `ARRIVALS_SINCE`, `AWAITING_PRIORITY`, `AWAITING_ASSIGNMENT`, `CONSULTATION_WAITING` | Which list to return. FACILITY_QUEUE is the board from arrival until the assessment is signed. |
| `stationOrClinician` | query | no | [Uuid](#type-uuid) | The triage station (STATION_QUEUE) or the clinician (CLINICIAN_WORKLIST). Required for those two views and refused for every other view. |
| `after` | query | no | text (date-time) | Start of the period, as a UTC instant. Required for ARRIVALS_SINCE and refused for every other view. |

This operation takes no body.

#### Answers

**HTTP 200.** The list.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `items` | yes | list of objects, at most 1000 items |  |
| `items[].patientId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `items[].caseId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `items[].stage` | yes | [TriageStage](#type-triagestage) | Where a triage case stands. ARRIVED: arrival recorded. WAITING: in a triage station's queue. CALLED: called by the nurse. ASSESSING: being assessed. ASSESSED: assessment signed. PRIORITIZED, ASSIGNED, HANDED_OVER and CLOSED belong to later steps outside this contract. |
| `items[].revision` | yes | whole number, 1 to 2147483647 |  |
| `items[].station` | yes | [Uuid](#type-uuid) or null | The triage station, once the case is queued. |
| `items[].assignee` | yes | [Uuid](#type-uuid) or null | The assessing nurse or assigned clinician, once there is one. |
| `items[].arrivedAt` | yes | text (date-time) |  |
| `items[].paused` | yes | true or false |  |
| `items[].safetyHold` | yes | true or false |  |
| `items[].manualEscalation` | yes | true or false |  |
| `items[].emergency` | yes | true or false | True for an emergency arrival, an EMERGENCY first look or an open escalation. An emergency is never held for payment. |
| `items[].firstLook` | yes | one of `EMERGENCY`, `NO_EMERGENCY_SIGNS`, `null` | The first-look outcome; null until one is recorded. |
| `items[].paymentState` | yes | [PaymentState](#type-paymentstate) or null | Read from billing at the time of the request when paymentCleared is not null; otherwise what the case last recorded, or null. |
| `items[].paymentCheckedAt` | yes | text (date-time) or null |  |
| `items[].paymentCleared` | yes | true or false or null | Whether payment is cleared under the hospital's rule, read at the time of the request. Null when it was not read (an emergency, a later stage, another view, billing not connected, or the limit of billing reads for one request was reached). |
| `items[].priorityCode` | yes | text or null | The priority a clinician set; null until then. |
| `items[].consultationPoint` | yes | text or null | The destination recorded at handover (a consultation point code or free text); null until then. |
| `items[].arrivalChannel` | no | text or null, at most 40 characters | How the patient arrived (intake arrival channel); null when not recorded. One of the usual ways (WALK_IN, AMBULANCE, ...) or a way the hospital added in its settings. |
| `items[].signedAt` | no | text (date-time) or null | When the triage assessment was signed; null while it is not signed. |
| `items[].visitReason` | no | text or null, at most 200 characters | What the patient came for: the complaint the nurse wrote at triage, else the reason recorded at arrival, else the first line of a note without the form's labels, at most 200 characters; null when none is recorded. How the patient arrived is never given here. |
| `items[].standing` | no | object or null | Present in the views AWAITING_ASSIGNMENT and AWAITING_PRIORITY only: where the patient stands for the doctor's queue at the time of the request, as readTriageHandoff answers it. Null when it could not be read or the limit of 300 for one request was reached; null never means that the patient was not sent. A list that carries it is never answered from a kept copy. |
| `truncated` | yes | true or false | True when a limit was reached and the list is not complete. |
| `consentUnanswered` | no | whole number, at least 1 | Patients of the caller's care with a triage case (an open one, on the lists of open cases) who are left out because the consent check gave no answer. They may or may not belong to this view. Absent when there are none. Never says who they are, and does not count a refusal. |

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 404 | `not_found` | Not found, or not disclosed: the path is malformed, the record does not exist in this facility, or the caller has no current access to the patient. On triage and visit commands this is also the answer when the caller's role may not do the step, and when a command identifier is reused with different content. |
| 503 | `service_unavailable` | The service could not complete the request. Nothing is to be assumed recorded; follow the operation's retry rule. |

Any method other than GET. On this path the answer is HTTP 405 with code `method_not_allowed`.

#### After a lost reply

Retry rule: `safe`. Send the request again.

#### Examples

<a id="ex-listtriagequeue-call"></a>

**Request.**

<!-- example: call listTriageQueue -->
```sh
curl -sS -X GET "$MEDICURIA_API/triage/facility-queue?view=FACILITY_QUEUE" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json"
```

<a id="ex-listtriagequeue-response-200-board"></a>

**Expected answer `board`, HTTP 200.** board.

<!-- example: response listTriageQueue 200 board -->
```json
{
  "items": [
    {
      "patientId": "00000000-0000-4000-8000-0000000000a1",
      "caseId": "00000000-0000-4000-8000-0000000000c1",
      "stage": "WAITING",
      "revision": 3,
      "station": "00000000-0000-4000-8000-000000005001",
      "assignee": null,
      "arrivedAt": "2026-12-12T08:15:02.120394Z",
      "paused": false,
      "safetyHold": false,
      "manualEscalation": false,
      "emergency": false,
      "firstLook": "NO_EMERGENCY_SIGNS",
      "paymentState": "PAID",
      "paymentCheckedAt": "2026-12-12T08:31:44.501Z",
      "paymentCleared": true,
      "priorityCode": null,
      "consultationPoint": null
    }
  ],
  "truncated": false
}
```

## Consultation queue

Consultation points, the doctor's queue and what the doctor reads before seeing the patient.

<a id="op-listconsultationpoints"></a>

### GET `/triage/consultation-points`

**List the facility's consultation points and their staff.** Operation name: `listConsultationPoints`.

A consultation point is a place where a doctor sees patients (a room or a desk); each has its own queue. The list is ordered active points first, then by English name. `mine` is true for a point the caller is assigned to. The check-in token of a point is shown only to a caller who may manage points. A query string is refused with 400.

Creating and changing points uses POST on this path and its sub-paths; that is administration and is not part of this contract.

#### Who may call it

Permission: `triage:read` or `consultation:manage`.

#### Request

This operation takes no body.

#### Answers

**HTTP 200.** The points of the caller's facility.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `canManage` | yes | true or false | True when the caller may create and change points. |
| `points` | yes | list of objects |  |
| `points[].pointId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `points[].code` | yes | text, pattern `^[A-Z][A-Z0-9_]{1,39}$` |  |
| `points[].nameEn` | yes | text, at least 1 character |  |
| `points[].nameFr` | yes | text, at least 1 character |  |
| `points[].department` | yes | text, at most 80 characters | May be empty. |
| `points[].active` | yes | true or false | An inactive point takes no new patients. |
| `points[].revision` | yes | whole number, at least 1 |  |
| `points[].mine` | yes | true or false | True when the caller is assigned to this point. |
| `points[].qrToken` | yes | text or null, pattern `^[A-Za-z0-9_-]{43}$` | The point's check-in token. Null unless the caller may manage points. |
| `points[].staff` | yes | list of objects |  |
| `points[].staff[].staffId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `points[].staff[].role` | yes | [PointStaffRole](#type-pointstaffrole) |  |
| `points[].staff[].displayName` | yes | text |  |

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 403 | `permission_denied`, `forbidden` | The caller's role does not allow this. permission_denied: a required permission, or assignment to the consultation point, is missing. forbidden: the database refused the caller's access. |
| 503 | `service_unavailable`, `unavailable`, `lock_timeout` | The service could not complete the request. service_unavailable: a general failure. unavailable: the database failed. lock_timeout: another request held the record too long. Follow the operation's retry rule. |

Any method other than GET and POST. On this path the answer is HTTP 405 with code `method_not_allowed`. The service also accepts `POST` on this path; that use is not part of this contract.

#### After a lost reply

Retry rule: `safe`. Send the request again.

#### Examples

<a id="ex-listconsultationpoints-call"></a>

**Request.**

<!-- example: call listConsultationPoints -->
```sh
curl -sS -X GET "$MEDICURIA_API/triage/consultation-points" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json"
```

<a id="ex-listconsultationpoints-response-200-onepoint"></a>

**Expected answer `onePoint`, HTTP 200.** onePoint.

<!-- example: response listConsultationPoints 200 onePoint -->
```json
{
  "canManage": false,
  "points": [
    {
      "pointId": "00000000-0000-4000-8000-0000000000b1",
      "code": "OPD_ROOM_1",
      "nameEn": "Outpatient room 1",
      "nameFr": "Salle de consultation 1",
      "department": "Outpatient",
      "active": true,
      "revision": 2,
      "mine": true,
      "qrToken": null,
      "staff": [
        {
          "staffId": "00000000-0000-4000-8000-00000000d0c1",
          "role": "DOCTOR",
          "displayName": "Synthetic Doctor One"
        }
      ]
    }
  ]
}
```

<a id="op-sendtoconsultationpoint"></a>

### POST `/triage/consultation-queue`

**Send a patient to a consultation point's queue.** Operation name: `sendToConsultationPoint`.

Asks for the patient to be placed in the queue of one consultation point, named either by `pointId` or by the point's check-in token (`pointToken`); send exactly one of the two.

Whether the patient enters the queue now is decided by the service, never by the caller: an emergency or a patient of the highest acuity is queued at once; anyone else is queued once the triage assessment is signed and payment is cleared. `priorityCode` and `emergency` are accepted for older screens and ignored.

The three success answers: 201, a new ticket was created; 200, the patient already had a live ticket: at this point (nothing is duplicated; a waiting or called ticket is refreshed with what is newly known and its revision rises by one, a ticket in consultation is returned unchanged) or at another point (staff move the patient, the patient's own check-in does not; see below); 202, the patient is not eligible yet, the request is held and re-checked by the service until it can be queued, and `state` says what is awaited. Every answer carries `pointId`, the consultation point the patient is expected at.

The body is limited to 4096 bytes and a text value to 400 characters. Unknown members or malformed JSON are refused with 400. A query string is refused with 400.

One live ticket. A patient has at most one live ticket (waiting, called or in consultation) in the facility. If the patient is waiting or called at another point and may be queued now, a request by staff (source TRIAGE or REGISTRATION) moves the patient: that ticket is closed (REMOVED, with the reason "moved to another consultation point") and a new ticket is opened at the requested point: the answer is 200 with `created` false, `moved` true and the identifier of the new ticket. The new ticket waits (a call is not carried over). It keeps the time the patient first queued when both tickets belong to the same triage case; otherwise its wait starts now. A ticket carries the visit of its own triage case only: when a request names a triage case other than the ticket's and gives no `encounterId`, the moved or refreshed ticket has no visit (the consultation then finds or opens the right one at Start); it never keeps or inherits the visit of the earlier case. A patient who is in consultation at another point is not moved and not held: the answer is 409 in_consultation. A triage case whose ticket was completed is not queued, moved or refreshed again: when the patient would be queued now, the answer is 409 already_consulted (a request that is held instead is answered 202 and closed when it is re-checked).

The patient's own check-in (source SCAN) never undoes where staff sent the patient. When the patient has a live ticket at another point, nothing is moved: the answer is 200 with that ticket (`created` false, `moved` false) and `pointId` is the point of that ticket, not the point scanned. When the patient has no ticket and staff hold a request for another point, nothing is replaced: the answer is 202 with the reason that request is waiting for, and `pointId` is its point. A patient who is in consultation at another point is answered 409 in_consultation, as for every source.

One held request. A patient has at most one held request. A request that is held replaces the patient's earlier held requests: those for other points, and one for the same point that names another triage case or was held for another reason. A ticket that is created, moved or refreshed closes the patient's held requests as well. This happens in the same change as the new request or ticket, so never when the request is refused. Repeating an identical request (same point, same triage case, same reason) changes nothing.

A held request is re-checked by the service. It is queued when its reason clears. It is closed instead when the point has been closed, the triage case it names does not exist or is closed, the patient is with a doctor, the triage case was already seen by a doctor, or the request has waited longer than the hospital's hold period (24 hours unless the hospital set another; from 1 to 720 hours). After that the patient is sent again by staff if still expected. Every request held and every closing is written to the audit record, with the reason.

#### Who may call it

Permission: When source is TRIAGE: `triage:queue` or `triage:handover`. When source is REGISTRATION: `triage:queue`. When source is SCAN: `triage:queue` or `consultation:checkin`.

Access to the patient: Staff need current access to this patient for triage:read. A check-in identity (consultation:checkin with source SCAN) is limited to the patients in its own verified scope. Otherwise the answer is 404. The patient's registration must be active.

#### Request

Body (JSON, required):

Send exactly one of pointId and pointToken.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `patientId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `source` | yes | one of `SCAN`, `TRIAGE`, `REGISTRATION` | Who is sending the patient: the triage nurse (TRIAGE), the registration desk (REGISTRATION) or the patient's own check-in scan (SCAN). A check-in never moves a patient away from the point staff chose. |
| `pointId` | no | [Uuid](#type-uuid) or null | The consultation point. |
| `pointToken` | no | text or null, pattern `^[A-Za-z0-9_-]{43}$` | The point's check-in token, as scanned. |
| `triageCaseId` | no | [Uuid](#type-uuid) or null | The triage case of this visit. When absent, the patient's newest open triage case is used. |
| `encounterId` | no | [Uuid](#type-uuid) or null | The visit to link to the ticket, if one already exists. |
| `priorityCode` | no | text or whole number or true or false or null | Accepted and ignored: the priority is read from the triage case. |
| `emergency` | no | text or whole number or true or false or null | Accepted and ignored: an emergency is read from the triage case. |

Rules:

- Exactly one of these holds:
  - `pointId` is present; `pointId` is text; `pointToken`, if sent, is null.
  - `pointToken` is present; `pointToken` is text; `pointId`, if sent, is null.

No other member is accepted.

#### What it changes

| What | Action | From | To | Condition |
|---|---|---|---|---|
| consultation ticket |  | no live ticket | WAITING | The patient is eligible now (answer 201). |
| consultation ticket |  | WAITING, CALLED, IN_CONSULTATION | unchanged | The patient already has a live ticket at this point (answer 200). A waiting or called ticket is refreshed and its revision rises by one; a ticket in consultation is not changed. |
| held request |  | no live ticket, WAITING at another point, CALLED at another point | held: AWAITING_TRIAGE, AWAITING_VITALS or AWAITING_PAYMENT | The patient is not eligible yet (answer 202). A ticket at another point stays as it is. The request replaces the patient's earlier held requests. When the reason clears the patient is queued at the requested point, or moved there by a request from staff; the request is closed instead when it can no longer be queued (see the description) or when the hospital's hold period has passed. |
| consultation ticket |  | WAITING at another point, CALLED at another point | the ticket at the other point becomes REMOVED; a new ticket is WAITING at the requested point | The patient is eligible now and the request comes from staff, source TRIAGE or REGISTRATION (answer 200 with created false and moved true). The new ticket has a new identifier. It keeps the time the patient first queued when both tickets belong to the same triage case, and starts waiting now otherwise. |
| consultation ticket |  | WAITING at another point, CALLED at another point | unchanged | The request is the patient's own check-in, source SCAN (answer 200 with created false and moved false). The ticket stays where staff sent the patient and pointId names that point. |
| held request |  | held for the patient, at any point | closed: queued, or no longer needed | Done in the same change that stores the new held request or places the ticket, and written to the audit record. Never done when the request is refused. |

#### Answers

**HTTP 200.** The patient already had a live ticket. `moved` false: it was at this point and is returned (nothing is duplicated), or the request was the patient's own check-in and the ticket stays at the point named by `pointId`. `moved` true: it was at another point; it was closed and `entryId` is the new ticket at the requested point.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `entryId` | yes | [Uuid](#type-uuid) | The patient's live ticket. After a move this is the new ticket. |
| `created` | yes | always `false` |  |
| `state` | yes | one of `WAITING`, `CALLED`, `IN_CONSULTATION` | The live state of the ticket. WAITING after a move. |
| `moved` | yes | true or false | True when the patient's ticket was at another point and staff sent the patient here: it was closed and a new ticket was opened at the requested point. Never true for the patient's own check-in. |
| `pointId` | yes | [Uuid](#type-uuid) | The consultation point of the ticket, where the patient is expected. It is the point asked for, except after the patient's own check-in (source SCAN) at another point than the one staff sent them to. |

Rules:

- When `moved` is `true`: `state` is `WAITING`.

No other member is sent.

Headers always sent: `X-Request-ID`.

**HTTP 201.** A new ticket was created. The patient is waiting at the point.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `entryId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `created` | yes | always `true` |  |
| `state` | yes | always `WAITING` |  |
| `moved` | yes | always `false` |  |
| `pointId` | yes | [Uuid](#type-uuid) | The consultation point of the new ticket: the point asked for. |

No other member is sent.

Headers always sent: `X-Request-ID`.

**HTTP 202.** The patient is not eligible yet. The request is held; `state` gives the reason, `pointId` the point it is held for, and there is no ticket.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `entryId` | yes | null |  |
| `created` | yes | always `false` |  |
| `state` | yes | [HeldReason](#type-heldreason) | Why a patient is not yet in the doctor's queue. AWAITING_TRIAGE: no triage case yet (or it could not be read). AWAITING_VITALS: the triage assessment is not signed. AWAITING_PAYMENT: payment is not cleared. |
| `moved` | yes | always `false` |  |
| `pointId` | yes | [Uuid](#type-uuid) | The consultation point the request is held for. It is the point asked for, except after the patient's own check-in (source SCAN) while staff hold a request for another point. |

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 403 | `permission_denied`, `forbidden` | The caller's role does not allow this. permission_denied: a required permission, or assignment to the consultation point, is missing. forbidden: the database refused the caller's access. |
| 404 | `not_found` | Not found, or not disclosed: the path is malformed, the record does not exist in this facility, or the caller has no current access to the patient. On triage and visit commands this is also the answer when the caller's role may not do the step, and when a command identifier is reused with different content. |
| 409 | `in_consultation`, `already_consulted`, `point_inactive`, `conflict`, `serialization_conflict` | in_consultation: the patient is being seen at another point and cannot be sent elsewhere. already_consulted: this triage case was already seen by a doctor. point_inactive: the point is closed to new patients. conflict and serialization_conflict: the database refused a competing write. Nothing was recorded. |
| 413 | `invalid_request` | The body is larger than this operation accepts. |
| 415 | `unsupported_media_type` | The Content-Type is not exactly application/json. On the consultation queue the code is unsupported_media_type. |
| 422 | `constraint_violation`, `invalid_request` | The database refused the values (constraint_violation), or the queue store refused the request as invalid (invalid_request). Not expected for a request that passed the checks of this contract. Nothing was recorded. |
| 503 | `service_unavailable`, `unavailable`, `lock_timeout` | The service could not complete the request. service_unavailable: a general failure. unavailable: the database failed. lock_timeout: another request held the record too long. Follow the operation's retry rule. |

Any method other than GET and POST. On this path the answer is HTTP 405 with code `method_not_allowed`.

#### After a lost reply

Retry rule: `idempotent-by-natural-key`. Send the same request again: a patient has one live ticket in the facility, so a patient who was queued or moved is answered 200 with that ticket (created false, moved false), and a held patient is answered 202 again.

#### Examples

<a id="ex-sendtoconsultationpoint-request-fromtriage"></a>

**Request `fromTriage`.** The triage nurse sends a patient to a point.

<!-- example: request sendToConsultationPoint fromTriage -->
```sh
curl -sS -X POST "$MEDICURIA_API/triage/consultation-queue" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json" \
  -H "Content-Type: application/json" \
  -d '{"patientId":"00000000-0000-4000-8000-0000000000a1","source":"TRIAGE","pointId":"00000000-0000-4000-8000-0000000000b1","triageCaseId":"00000000-0000-4000-8000-0000000000c1"}'
```

<a id="ex-sendtoconsultationpoint-response-200-alreadythere"></a>

**Expected answer `alreadyThere`, HTTP 200.** alreadyThere.

<!-- example: response sendToConsultationPoint 200 alreadyThere -->
```json
{
  "entryId": "00000000-0000-4000-8000-0000000000e1",
  "created": false,
  "state": "WAITING",
  "moved": false,
  "pointId": "00000000-0000-4000-8000-0000000000b1"
}
```

<a id="ex-sendtoconsultationpoint-response-200-moved"></a>

**Expected answer `moved`, HTTP 200.** The patient was waiting at another point.

<!-- example: response sendToConsultationPoint 200 moved -->
```json
{
  "entryId": "00000000-0000-4000-8000-0000000000e2",
  "created": false,
  "state": "WAITING",
  "moved": true,
  "pointId": "00000000-0000-4000-8000-0000000000b1"
}
```

<a id="ex-sendtoconsultationpoint-response-200-checkinkeepsstaffchoice"></a>

**Expected answer `checkInKeepsStaffChoice`, HTTP 200.** The patient scanned at one point but staff sent them to another: nothing moves, and pointId is the point of the ticket.

<!-- example: response sendToConsultationPoint 200 checkInKeepsStaffChoice -->
```json
{
  "entryId": "00000000-0000-4000-8000-0000000000e1",
  "created": false,
  "state": "WAITING",
  "moved": false,
  "pointId": "00000000-0000-4000-8000-0000000000b2"
}
```

<a id="ex-sendtoconsultationpoint-response-201-queued"></a>

**Expected answer `queued`, HTTP 201.** queued.

<!-- example: response sendToConsultationPoint 201 queued -->
```json
{
  "entryId": "00000000-0000-4000-8000-0000000000e1",
  "created": true,
  "state": "WAITING",
  "moved": false,
  "pointId": "00000000-0000-4000-8000-0000000000b1"
}
```

<a id="ex-sendtoconsultationpoint-response-202-awaitingpayment"></a>

**Expected answer `awaitingPayment`, HTTP 202.** awaitingPayment.

<!-- example: response sendToConsultationPoint 202 awaitingPayment -->
```json
{
  "entryId": null,
  "created": false,
  "state": "AWAITING_PAYMENT",
  "moved": false,
  "pointId": "00000000-0000-4000-8000-0000000000b1"
}
```

<a id="op-listconsultationqueue"></a>

### GET `/triage/consultation-queue`

**List the live tickets of the doctor's consultation points.** Operation name: `listConsultationQueue`.

Without a parameter: the live tickets (waiting, called, in consultation) of every point the caller is assigned to. With `pointId`: the live tickets of that one point.

Order: emergencies first, then the hospital's acuity rank (1 is the most urgent; unranked last), then the longest wait. At most 100 tickets are returned and `truncated` says when there were more. A ticket whose patient is outside the caller's care is never shown; `hidden` counts them, and `consentUnanswered` says for how many patients the reason is that the consent check gave no answer; show that number and offer to read the list again.

Age, sex and the arrival number are added when the registry can supply them and are simply absent or null otherwise.

With `scope=mine-in-consultation`: the tickets in consultation that the caller started, at whatever point, so that the chart can restore itself after a reload. That list holds at most 100 tickets, the earliest started first, and it is the oldest that are left out; `truncated` says when the caller started more than 100, and `hidden` counts those whose patient the caller may no longer see.

The query string is absent, or exactly `pointId=<id>`, or exactly `scope=mine-in-consultation`; anything else, including the two together, is refused with 400.

#### Who may call it

Permission: `triage:read`. When pointId names a point the caller is not assigned to: `triage:queue` or `consultation:manage`.

Access to the patient: A ticket is shown only when its patient is in the caller's care and the caller has current access to that patient for triage:read.

#### Request

| Parameter | Where | Required | Type and limits | Meaning |
|---|---|---|---|---|
| `pointId` | query | no | [Uuid](#type-uuid) | Limit the list to one consultation point. |
| `scope` | query | no | one of `mine-in-consultation` | mine-in-consultation: only the tickets in consultation that the caller started. Must be the whole query string; it cannot be combined with pointId. |

This operation takes no body.

#### Answers

**HTTP 200.** The live tickets the caller may see.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `entries` | yes | list of objects, at most 100 items |  |
| `entries[].entryId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `entries[].patientId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `entries[].pointId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `entries[].pointCode` | yes | text |  |
| `entries[].pointNameEn` | yes | text |  |
| `entries[].pointNameFr` | yes | text |  |
| `entries[].source` | yes | one of `SCAN`, `TRIAGE`, `REGISTRATION` |  |
| `entries[].state` | yes | one of `WAITING`, `CALLED`, `IN_CONSULTATION` | Only live tickets are listed. With scope=mine-in-consultation every ticket is IN_CONSULTATION. |
| `entries[].revision` | yes | whole number, at least 1 | Send this as expectedRevision with an action on the ticket. |
| `entries[].triageCaseId` | yes | [Uuid](#type-uuid) or null |  |
| `entries[].encounterId` | yes | [Uuid](#type-uuid) or null | The visit linked to the ticket; null when none is linked. START links one when the caller is allowed to open visits. |
| `entries[].priorityCode` | yes | text or null, 1 to 64 characters |  |
| `entries[].priorityRank` | yes | whole number or null | The rank of the priority in the hospital's acuity scale; 1 is the most urgent. Null when there is no priority or no active scale. |
| `entries[].priorityLabelEn` | yes | text or null |  |
| `entries[].priorityLabelFr` | yes | text or null |  |
| `entries[].emergency` | yes | true or false |  |
| `entries[].paymentState` | yes | [PaymentState](#type-paymentstate) or null |  |
| `entries[].queuedAt` | yes | text (date-time) |  |
| `entries[].calledAt` | yes | text (date-time) or null | The last call; kept when the patient did not answer. |
| `entries[].startedAt` | yes | text (date-time) or null |  |
| `entries[].startedBy` | yes | [Uuid](#type-uuid) or null | The staff member who started the consultation; null until it is started. |
| `entries[].queueNumber` | yes | whole number or null | The arrival number the patient holds for today; null when there is none. |
| `entries[].waitedMinutes` | yes | whole number, at least 0 | Whole minutes since the patient was queued. |
| `entries[].ageYears` | no | whole number or null | Age in whole years. Absent when the registry could not be read; null when the registry holds no birth date or estimate. |
| `entries[].ageMonths` | no | whole number, 0 to 23 | Age in whole months on the hospital's day. Present only when the birth date is known and the child is under two years. |
| `entries[].ageEstimated` | no | true or false | True when the age is an estimate recorded at registration. |
| `entries[].administrativeSex` | no | one of `male`, `female`, `null` | male or female (owner decision 2026-12-13: two sexes); null when no sex is recorded. Never another value. |
| `entries[].reasonForVisit` | yes | text or null, 1 to 200 characters | The reason for the visit given at triage (the case's arrival reason as one line, at most 200 characters), copied onto the ticket when triage sends the patient. Null for a ticket queued without triage, and for tickets queued before 1.3.0. |
| `entries[].triagedAt` | yes | text (date-time) or null | When triage signed the assessment, copied onto the ticket with the reason. Null without a signed triage assessment, and for tickets queued before 1.3.0. |
| `entries[].pausedReason` | yes | text or null | Why the consultation is paused, set by PAUSE and cleared by RESUME (V513); null while not paused. |
| `entries[].pausedAt` | yes | text (date-time) or null | When the consultation was paused (V513); null while not paused. |
| `entries[].sentInAt` | yes | text (date-time) or null | When reception marked the called patient as gone in (V750, action SENT_IN); null or absent while not marked. |
| `entries[].recordNumber` | yes | text or null | The hospital patient number, for example SPH-0000123, as on the patient's card; null when this facility holds none. |
| `entries[].returnOf` | yes | [Uuid](#type-uuid) or null | The finished consultation this patient comes back from or was sent on from; null for a first ticket. |
| `entries[].returnTo` | yes | [Uuid](#type-uuid) or null | The clinician who saw the patient and expects them back; null otherwise. |
| `entries[].returnedAt` | yes | text (date-time) or null | When a paused patient was marked as back; null otherwise. |
| `assignedPoints` | yes | whole number, at least 0 | How many points the caller is assigned to. Zero explains an empty list. |
| `hidden` | yes | whole number, at least 0 | Tickets not shown because their patient is outside the caller's care or has no current consent, or because the consent check gave no answer. |
| `consentUnanswered` | yes | whole number, at least 0 | Patients whose tickets are counted in hidden only because the consent check gave no answer. Reading the list again may show them. Never says who they are. |
| `truncated` | yes | true or false | True when more tickets matched than are returned: more than 100, also with scope=mine-in-consultation. |
| `standardPriorities` | yes | true or false | True when a priority is shown and the levels are the published standard ones, in use until the hospital confirms its own (rule triage.standard_levels_until_confirmed). The screen says so. |

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 403 | `permission_denied`, `forbidden` | The caller's role does not allow this. permission_denied: a required permission, or assignment to the consultation point, is missing. forbidden: the database refused the caller's access. |
| 404 | `not_found` | Not found, or not disclosed: the path is malformed, the record does not exist in this facility, or the caller has no current access to the patient. On triage and visit commands this is also the answer when the caller's role may not do the step, and when a command identifier is reused with different content. |
| 503 | `service_unavailable`, `unavailable`, `lock_timeout` | The service could not complete the request. service_unavailable: a general failure. unavailable: the database failed. lock_timeout: another request held the record too long. Follow the operation's retry rule. |

Any method other than GET and POST. On this path the answer is HTTP 405 with code `method_not_allowed`.

#### After a lost reply

Retry rule: `safe`. Send the request again.

#### Examples

<a id="ex-listconsultationqueue-call"></a>

**Request.**

<!-- example: call listConsultationQueue -->
```sh
curl -sS -X GET "$MEDICURIA_API/triage/consultation-queue" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json"
```

<a id="ex-listconsultationqueue-response-200-onewaiting"></a>

**Expected answer `oneWaiting`, HTTP 200.** The queue of the caller's points.

<!-- example: response listConsultationQueue 200 oneWaiting -->
```json
{
  "entries": [
    {
      "entryId": "00000000-0000-4000-8000-0000000000e1",
      "patientId": "00000000-0000-4000-8000-0000000000a1",
      "pointId": "00000000-0000-4000-8000-0000000000b1",
      "pointCode": "OPD_ROOM_1",
      "pointNameEn": "Outpatient room 1",
      "pointNameFr": "Salle de consultation 1",
      "source": "TRIAGE",
      "state": "WAITING",
      "revision": 1,
      "triageCaseId": "00000000-0000-4000-8000-0000000000c1",
      "encounterId": null,
      "priorityCode": null,
      "priorityRank": null,
      "priorityLabelEn": null,
      "priorityLabelFr": null,
      "emergency": false,
      "paymentState": "PAID",
      "queuedAt": "2026-12-12T08:52:10.004211Z",
      "calledAt": null,
      "startedAt": null,
      "startedBy": null,
      "queueNumber": 14,
      "waitedMinutes": 6,
      "ageYears": 34,
      "ageEstimated": false,
      "administrativeSex": "female",
      "reasonForVisit": "Fever and cough for three days",
      "triagedAt": "2026-12-12T08:52:10.004211Z",
      "pausedReason": null,
      "pausedAt": null,
      "sentInAt": null,
      "recordNumber": "SPH-0000123",
      "returnOf": null,
      "returnTo": null,
      "returnedAt": null
    }
  ],
  "assignedPoints": 1,
  "hidden": 0,
  "consentUnanswered": 0,
  "truncated": false,
  "standardPriorities": false
}
```

<a id="ex-listconsultationqueue-response-200-mineinconsultation"></a>

**Expected answer `mineInConsultation`, HTTP 200.** Asked with scope=mine-in-consultation.

<!-- example: response listConsultationQueue 200 mineInConsultation -->
```json
{
  "entries": [
    {
      "entryId": "00000000-0000-4000-8000-0000000000e1",
      "patientId": "00000000-0000-4000-8000-0000000000a1",
      "pointId": "00000000-0000-4000-8000-0000000000b1",
      "pointCode": "OPD_ROOM_1",
      "pointNameEn": "Outpatient room 1",
      "pointNameFr": "Salle de consultation 1",
      "source": "TRIAGE",
      "state": "IN_CONSULTATION",
      "revision": 3,
      "triageCaseId": "00000000-0000-4000-8000-0000000000c1",
      "encounterId": "00000000-0000-4000-8000-0000000000d1",
      "priorityCode": null,
      "priorityRank": null,
      "priorityLabelEn": null,
      "priorityLabelFr": null,
      "emergency": false,
      "paymentState": "PAID",
      "queuedAt": "2026-12-12T08:52:10.004211Z",
      "calledAt": "2026-12-12T08:58:31.120045Z",
      "startedAt": "2026-12-12T08:59:02.551870Z",
      "startedBy": "00000000-0000-4000-8000-00000000d0c1",
      "queueNumber": 14,
      "waitedMinutes": 12,
      "ageYears": 34,
      "ageEstimated": false,
      "administrativeSex": "female",
      "reasonForVisit": "Fever and cough for three days",
      "triagedAt": "2026-12-12T08:52:10.004211Z",
      "pausedReason": null,
      "pausedAt": null,
      "sentInAt": null,
      "recordNumber": "SPH-0000123",
      "returnOf": null,
      "returnTo": null,
      "returnedAt": null
    }
  ],
  "assignedPoints": 1,
  "hidden": 0,
  "consentUnanswered": 0,
  "truncated": false,
  "standardPriorities": false
}
```

<a id="op-returntoconsultation"></a>

### POST `/triage/consultation-queue/returns`

**A patient of a finished or paused consultation is back.** Operation name: `returnToConsultation`.

Queues the patient again at the point of their latest finished consultation, for the clinician who saw them, with the same triage case and visit; a paused patient is marked as back. Needs triage:queue or triage:receive and care scope for the patient. No new arrival, triage or fee. Asked again while the patient waits, it answers the ticket they already hold.

#### Who may call it

Permission: `triage:queue` or `triage:receive`. The nurse who runs the queue or a receiving clinician.

Access to the patient: The caller needs current access to the patient for triage:read; otherwise the answer is 404.

#### Request

Body (JSON, required):

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `commandId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `patientId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |

No other member is accepted.

#### What it changes

| What | Action | From | To | Condition |
|---|---|---|---|---|
| consultation ticket | `return` | COMPLETED | a new ticket, WAITING | The latest finished consultation of the patient, ended within the hospital's follow-up period (orderLookback). |
| consultation ticket | `return` | IN_CONSULTATION | IN_CONSULTATION | Only a paused consultation: returnedAt is stamped. |

#### Answers

**HTTP 200.** The ticket the patient now waits on.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `entryId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `state` | yes | [QueueEntryState](#type-queueentrystate) | Where a consultation ticket stands. WAITING, CALLED and IN_CONSULTATION are live; COMPLETED and REMOVED are ended. |
| `pointId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `pointNameEn` | yes | text |  |
| `pointNameFr` | yes | text |  |

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 403 | `permission_denied`, `forbidden` | The caller's role does not allow this. permission_denied: a required permission, or assignment to the consultation point, is missing. forbidden: the database refused the caller's access. |
| 404 | `not_found` | Not found, or not disclosed: the path is malformed, the record does not exist in this facility, or the caller has no current access to the patient. On triage and visit commands this is also the answer when the caller's role may not do the step, and when a command identifier is reused with different content. |
| 409 | `in_consultation`, `state_conflict`, `point_inactive`, `stale_revision`, `conflict`, `serialization_conflict`, `command_id_reused` | in_consultation: the patient is being seen now. state_conflict: the consultation ended longer ago than the follow-up period, so the patient is registered as a new arrival. point_inactive: the point is closed. stale_revision, conflict, serialization_conflict and command_id_reused: a competing write; send it again with a new commandId. |
| 413 | `invalid_request` | The body is larger than this operation accepts. |
| 415 | `unsupported_media_type` | The Content-Type is not exactly application/json. On the consultation queue the code is unsupported_media_type. |
| 422 | `constraint_violation`, `invalid_request` | The database refused the values (constraint_violation), or the queue store refused the request as invalid (invalid_request). Not expected for a request that passed the checks of this contract. Nothing was recorded. |
| 503 | `service_unavailable`, `unavailable`, `lock_timeout` | The service could not complete the request. service_unavailable: a general failure. unavailable: the database failed. lock_timeout: another request held the record too long. Follow the operation's retry rule. |

Any method other than POST. On this path the answer is HTTP 405 with code `method_not_allowed`.

#### After a lost reply

Retry rule: `idempotent-by-natural-key`. Send the request again: a patient who already waits is answered with the ticket they hold.

#### Examples

<a id="ex-returntoconsultation-request-back"></a>

**Request `back`.** The patient is back with results.

<!-- example: request returnToConsultation back -->
```sh
curl -sS -X POST "$MEDICURIA_API/triage/consultation-queue/returns" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json" \
  -H "Content-Type: application/json" \
  -d '{"commandId":"00000000-0000-4000-8000-00000000f011","patientId":"00000000-0000-4000-8000-0000000000a1"}'
```

<a id="ex-returntoconsultation-response-200-waitingagain"></a>

**Expected answer `waitingAgain`, HTTP 200.** Waiting for the same doctor.

<!-- example: response returnToConsultation 200 waitingAgain -->
```json
{
  "entryId": "00000000-0000-4000-8000-0000000000e2",
  "state": "WAITING",
  "pointId": "00000000-0000-4000-8000-0000000000c1",
  "pointNameEn": "Consultation room 1",
  "pointNameFr": "Salle de consultation 1"
}
```

<a id="op-actonconsultationticket"></a>

### POST `/triage/consultation-queue/{entryId}`

**Call, record no answer, start, complete or remove a ticket.** Operation name: `actOnConsultationTicket`.

One action on one ticket. `expectedRevision` is the ticket revision the screen last read; if the ticket has changed since, the request is refused with 409 stale_revision. An action that the ticket's state does not allow is refused with 409 state_conflict. REMOVE needs a `reason`. Calling a ticket that is already called is accepted and counts as calling again.

The body is limited to 4096 bytes. Unknown members or malformed JSON are refused with 400. A query string is refused with 400.

Who may do what. START and COMPLETE are the receiving clinician's acts: they need `triage:receive` and assignment to the ticket's point, whatever else the caller holds. CALL, NO_ANSWER and REMOVE are open to whoever runs the queue (`triage:queue`), and to a receiving clinician assigned to the point. A caller who lacks these is answered 403.

START opens the visit. Before the ticket changes, the service opens the visit (encounter) the consultation is written in, acting as the caller and with the caller's own permissions. It takes, in this order: the visit already on the ticket, if it is still open; the patient's visit that is planned or in progress and was used within the hospital's reuse period (24 hours unless the hospital set another), one in progress and the most recently used first; a new visit. The visit is checked in and made active, then linked to the ticket, and the caller is recorded as the one who started. When the caller is not allowed to read, open or start a visit, the consultation still starts and the ticket keeps the visit it had, usually none.

Every answer carries `encounterId` (the visit linked to the ticket, or null) and `replay`.

Safe repeat. The request may carry a `commandId`. The same identifier with the identical request (same ticket, action, expectedRevision, reason, pointId and seenCriticalResults, by the same person) returns the first answer with `replay` true and changes nothing. The same identifier with anything different is refused with 409 command_id_reused. Without a `commandId`, repeating an action that was already done is refused with 409 stale_revision, because the ticket's revision has moved on. A refused request stores nothing, so its `commandId` may be sent again with a corrected request. A repeat is answered before the caller's permission and assignment are looked at again: only the person who sent the first request can receive its answer, so a repeat still succeeds after the ticket has moved on or the caller's assignment has changed, and it shows nothing that person was not already told.

#### Who may call it

Permission: When action is START, COMPLETE, PAUSE, RESUME or SEND_TO: `triage:receive`; assignment to the consultation point: always, except for the clinician who started the consultation. When action is TAKE_OVER: `triage:receive`; assignment to the consultation point: never. When action is CALL, NO_ANSWER, REMOVE, SENT_IN or RETURN: `triage:queue` or `triage:receive`; assignment to the consultation point: only when the caller does not hold triage:queue. A missing permission or a missing assignment to the ticket's consultation point is answered 403 permission_denied. Opening the visit on START uses the caller's encounter.read, encounter.provision and encounter.write when the caller holds them; they are not required.

Access to the patient: The caller needs current access to the ticket's patient for triage:read; otherwise the answer is 404.

#### Request

| Parameter | Where | Required | Type and limits | Meaning |
|---|---|---|---|---|
| `entryId` | path | yes | [Uuid](#type-uuid) | The consultation ticket (queue entry). Anything that is not a lowercase UUID is answered 404. |

Body (JSON, required):

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `action` | yes | [QueueAction](#type-queueaction) | CALL: call the patient (again). NO_ANSWER: the patient did not come; back to waiting. START: the consultation begins. COMPLETE: the consultation is finished. REMOVE: take the ticket out of the queue, with a reason. PAUSE and RESUME (V513) belong to the receiving clinician like START and COMPLETE: PAUSE sets a consultation in progress aside with a required reason (the ticket stays IN_CONSULTATION), RESUME clears the pause. SENT_IN (V750) is reception's mark that a CALLED patient has gone into the room: it needs `triage:queue` (or a receiving clinician at the point), is allowed once per call, keeps the ticket CALLED and stamps sentInAt; a new CALL or NO_ANSWER clears the mark. Only START opens the consultation. COMPLETE, PAUSE, RESUME, REMOVE and SEND_TO on a consultation in progress belong to the clinician who started it, whatever their point is now; a colleague is answered started_by_colleague (409). TAKE_OVER (V1238) gives a colleague's consultation to the caller, any receiving clinician, with a required reason. SEND_TO finishes the consultation and queues the patient at pointId for the same triage case and visit, without a new arrival or fee. RETURN puts the patient of a finished consultation back in the queue of the same point (see /triage/consultation-queue/returns), or marks a paused patient as back. |
| `expectedRevision` | yes | whole number, 1 to 2147483647 | The ticket revision the screen last read. |
| `reason` | no | text or null, 1 to 200 characters, pattern `^[^\u0000-\u001F\u007F-\u009F<>]*$` | Required for REMOVE. Recorded with the action. 1 to 200 characters once leading and trailing spaces are removed; no control characters and no angle brackets. |
| `commandId` | no | [Uuid](#type-uuid) or null | Chosen by the screen, once per intended action, and sent again unchanged when the same action is retried. Makes the request safe to repeat. |
| `pointId` | no | text (uuid), pattern `^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$` | Required for SEND_TO and refused with any other action: the consultation point the patient is sent on to. |
| `seenCriticalResults` | no | list of [Uuid](#type-uuid), at most 50 items, no item twice | COMPLETE only, refused with any other action: the critical laboratory results the doctor confirmed having seen. An open critical result never stops the finish. Each one is written to the audit with its id in the same transaction: queue.critical_seen when it is named here, queue.critical_not_confirmed when it is still open and not named. An id that is not a critical result of this patient is not recorded. The result itself stays open until it is acknowledged in the laboratory module. |

Rules:

- When `action` is `REMOVE`: `reason` is present; `reason` is text.

No other member is accepted.

#### What it changes

| What | Action | From | To | Condition |
|---|---|---|---|---|
| consultation ticket | `CALL` | WAITING, CALLED | CALLED | Records the call and tells the patient. Payment is not checked again. |
| consultation ticket | `NO_ANSWER` | CALLED | WAITING | The ticket keeps its place and its last call time. |
| consultation ticket | `START` | WAITING, CALLED | IN_CONSULTATION | The caller is recorded as the one who started (startedBy) and the opened visit, if any, is linked to the ticket. |
| consultation ticket | `COMPLETE` | IN_CONSULTATION | COMPLETED | The ticket leaves the queue. The visit is not closed and no signed note is required. |
| consultation ticket | `REMOVE` | WAITING, CALLED, IN_CONSULTATION | REMOVED | A reason is required. |
| consultation ticket | `PAUSE` | IN_CONSULTATION | IN_CONSULTATION | A reason is required; pausedReason and pausedAt are set and the ticket stays in consultation. |
| consultation ticket | `RESUME` | IN_CONSULTATION | IN_CONSULTATION | Clears pausedReason and pausedAt. |
| consultation ticket | `SENT_IN` | CALLED | CALLED | Reception marks that the called patient has gone in; sentInAt is stamped once per call and a new CALL or NO_ANSWER clears it. |
| consultation ticket | `TAKE_OVER` | IN_CONSULTATION | IN_CONSULTATION | Only a consultation a colleague started. A reason is required; startedBy becomes the caller and a pause is cleared. Both names are in the audit. The doctor who had started it gets one staff message (outbox event consultation.taken_over, no reason and no patient in it), and the caller becomes the responsible doctor of an outpatient visit that answered to the first doctor, when the caller may assign (encounter.assign). |
| consultation ticket | `SEND_TO` | IN_CONSULTATION | COMPLETED | pointId is required and names another active point, where a new WAITING ticket with the same triage case and visit is created. |
| consultation ticket | `RETURN` | COMPLETED, IN_CONSULTATION | unchanged | From COMPLETED a new WAITING ticket is created at the same point; from a paused consultation returnedAt is stamped. |
| visit (encounter) | `START` | the visit already on the ticket, if still open, the patient's visit that is planned or in progress and was used within the reuse period, no such visit | ACTIVE and linked to the ticket | Done before the ticket changes, with the caller's own permissions; skipped when the caller may not open visits. A new visit gets an identifier derived from the ticket, so a repeated START continues the same visit. If the ticket change is then refused, the opened visit stays. |

#### Answers

**HTTP 200.** The action was recorded, or this is the repeat of an action already recorded (replay true). `state` and `revision` are the ticket's state and revision after the action.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `entryId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `state` | yes | [QueueEntryState](#type-queueentrystate) | Where a consultation ticket stands. WAITING, CALLED and IN_CONSULTATION are live; COMPLETED and REMOVED are ended. |
| `revision` | yes | whole number, at least 1 |  |
| `encounterId` | yes | [Uuid](#type-uuid) or null | The visit linked to the ticket after the action; null when none is linked (for example START by a caller who may not open visits, or another action on a ticket that has none). |
| `replay` | yes | true or false | True when this answer repeats the first answer to the same commandId; false otherwise. |

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 403 | `permission_denied`, `forbidden` | The caller's role does not allow this. permission_denied: a required permission, or assignment to the consultation point, is missing. forbidden: the database refused the caller's access. |
| 404 | `not_found` | Not found, or not disclosed: the path is malformed, the record does not exist in this facility, or the caller has no current access to the patient. On triage and visit commands this is also the answer when the caller's role may not do the step, and when a command identifier is reused with different content. |
| 409 | `stale_revision`, `state_conflict`, `conflict`, `serialization_conflict`, `command_id_reused`, `started_by_colleague`, `point_inactive` | stale_revision: the ticket has changed since expectedRevision (also the answer to a repeat sent without a commandId). state_conflict: the ticket's state does not allow this action. command_id_reused: this commandId was already used for a different request or by another person. started_by_colleague: the consultation in progress is a colleague's; take it over first. point_inactive: the point the patient would wait at is closed. conflict and serialization_conflict: the database refused a competing write. Nothing was recorded. |
| 413 | `invalid_request` | The body is larger than this operation accepts. |
| 415 | `unsupported_media_type` | The Content-Type is not exactly application/json. On the consultation queue the code is unsupported_media_type. |
| 422 | `constraint_violation`, `invalid_request` | The database refused the values (constraint_violation), or the queue store refused the request as invalid (invalid_request). Not expected for a request that passed the checks of this contract. Nothing was recorded. |
| 503 | `service_unavailable`, `unavailable`, `lock_timeout` | The service could not complete the request. service_unavailable: a general failure. unavailable: the database failed. lock_timeout: another request held the record too long. Follow the operation's retry rule. |

Any method other than POST. On this path the answer is HTTP 405 with code `method_not_allowed`.

#### After a lost reply

Retry rule: `replay-by-command-id`. If the request carried a commandId, send the identical request again and the first answer comes back with replay true; if it did not, read the queue again and send the action again only when the ticket does not already show its result.

#### Examples

<a id="ex-actonconsultationticket-request-start"></a>

**Request `start`.** Start the consultation, safe to repeat.

<!-- example: request actOnConsultationTicket start -->
```sh
curl -sS -X POST "$MEDICURIA_API/triage/consultation-queue/$ENTRY_ID" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json" \
  -H "Content-Type: application/json" \
  -d '{"action":"START","expectedRevision":2,"commandId":"00000000-0000-4000-8000-00000000f010"}'
```

<a id="ex-actonconsultationticket-request-startwithoutcommandid"></a>

**Request `startWithoutCommandId`.** Start the consultation without a command identifier.

<!-- example: request actOnConsultationTicket startWithoutCommandId -->
```sh
curl -sS -X POST "$MEDICURIA_API/triage/consultation-queue/$ENTRY_ID" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json" \
  -H "Content-Type: application/json" \
  -d '{"action":"START","expectedRevision":2}'
```

<a id="ex-actonconsultationticket-request-remove"></a>

**Request `remove`.** Remove a patient who left.

<!-- example: request actOnConsultationTicket remove -->
```sh
curl -sS -X POST "$MEDICURIA_API/triage/consultation-queue/$ENTRY_ID" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json" \
  -H "Content-Type: application/json" \
  -d '{"action":"REMOVE","expectedRevision":2,"reason":"Patient left before being seen"}'
```

<a id="ex-actonconsultationticket-response-200-started"></a>

**Expected answer `started`, HTTP 200.** Started; the visit is open.

<!-- example: response actOnConsultationTicket 200 started -->
```json
{
  "entryId": "00000000-0000-4000-8000-0000000000e1",
  "state": "IN_CONSULTATION",
  "revision": 3,
  "encounterId": "00000000-0000-4000-8000-0000000000d1",
  "replay": false
}
```

<a id="ex-actonconsultationticket-response-200-startrepeated"></a>

**Expected answer `startRepeated`, HTTP 200.** The same START sent again with the same commandId after a lost reply.

<!-- example: response actOnConsultationTicket 200 startRepeated -->
```json
{
  "entryId": "00000000-0000-4000-8000-0000000000e1",
  "state": "IN_CONSULTATION",
  "revision": 3,
  "encounterId": "00000000-0000-4000-8000-0000000000d1",
  "replay": true
}
```

<a id="ex-actonconsultationticket-response-200-startedwithoutvisit"></a>

**Expected answer `startedWithoutVisit`, HTTP 200.** Started by a caller who may not open visits.

<!-- example: response actOnConsultationTicket 200 startedWithoutVisit -->
```json
{
  "entryId": "00000000-0000-4000-8000-0000000000e1",
  "state": "IN_CONSULTATION",
  "revision": 3,
  "encounterId": null,
  "replay": false
}
```

<a id="op-readtriageforticket"></a>

### GET `/triage/consultation-queue/{entryId}/triage`

**Read what triage recorded for a queued patient.** Operation name: `readTriageForTicket`.

The reason for the visit, the nurse's assessment text, the measurements (latest version of each; a corrected measurement is replaced by its correction) and the priority. Every read is written to the audit record. A ticket without a triage case is answered 404. A query string is refused with 400.

The same record can be read for a visit at /triage/consultation-queue/encounter/{encounterId}/triage; that path is not part of this contract.

#### Who may call it

Permission: `triage:read`. When the caller is not assigned to the ticket's point: `triage:queue`.

Access to the patient: The patient must be in the caller's care and the caller needs current access to that patient for triage:read; otherwise the answer is 404.

#### Request

| Parameter | Where | Required | Type and limits | Meaning |
|---|---|---|---|---|
| `entryId` | path | yes | [Uuid](#type-uuid) | The consultation ticket (queue entry). Anything that is not a lowercase UUID is answered 404. |

This operation takes no body.

#### Answers

**HTTP 200.** The triage record of the ticket's patient.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `caseId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `patientId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `encounterId` | yes | [Uuid](#type-uuid) or null | The visit linked to the ticket; null when none is linked. |
| `signed` | yes | true or false | True once the nurse has signed the assessment. |
| `arrivalReason` | yes | text or null |  |
| `narrative` | yes | text or null | The nurse's assessment text. |
| `addenda` | yes | list of text | Texts added after signing. |
| `declinedMeasurements` | yes | list of objects | Measurements recorded as not taken, each with the reason given. Recording one is an action outside this contract; what was recorded is returned here. |
| `declinedMeasurements[].code` | yes | text | What was not measured, for example WEIGHT. |
| `declinedMeasurements[].reason` | yes | text |  |
| `priorityCode` | yes | text or null |  |
| `observations` | yes | list of objects | The measurements, oldest first. A corrected measurement is not listed; its correction is. (The nurse's read of the case lists both.) |
| `observations[].code` | yes | text |  |
| `observations[].value` | yes | text |  |
| `observations[].unit` | yes | text |  |
| `observations[].takenAt` | yes | text (date-time) |  |

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 403 | `permission_denied`, `forbidden` | The caller's role does not allow this. permission_denied: a required permission, or assignment to the consultation point, is missing. forbidden: the database refused the caller's access. |
| 404 | `not_found` | Not found, or not disclosed: the path is malformed, the record does not exist in this facility, or the caller has no current access to the patient. On triage and visit commands this is also the answer when the caller's role may not do the step, and when a command identifier is reused with different content. |
| 409 | `conflict`, `serialization_conflict` | The database refused a competing write. Nothing was recorded; read again and retry. |
| 422 | `constraint_violation`, `invalid_request` | The database refused the values (constraint_violation), or the queue store refused the request as invalid (invalid_request). Not expected for a request that passed the checks of this contract. Nothing was recorded. |
| 503 | `service_unavailable`, `unavailable`, `lock_timeout` | The service could not complete the request. service_unavailable: a general failure. unavailable: the database failed. lock_timeout: another request held the record too long. Follow the operation's retry rule. |

Any method other than GET. On this path the answer is HTTP 405 with code `method_not_allowed`.

#### After a lost reply

Retry rule: `safe`. Send the request again; each read adds one audit entry and changes nothing else.

#### Examples

<a id="ex-readtriageforticket-call"></a>

**Request.**

<!-- example: call readTriageForTicket -->
```sh
curl -sS -X GET "$MEDICURIA_API/triage/consultation-queue/$ENTRY_ID/triage" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json"
```

<a id="ex-readtriageforticket-response-200-signedassessment"></a>

**Expected answer `signedAssessment`, HTTP 200.** signedAssessment.

<!-- example: response readTriageForTicket 200 signedAssessment -->
```json
{
  "caseId": "00000000-0000-4000-8000-0000000000c1",
  "patientId": "00000000-0000-4000-8000-0000000000a1",
  "encounterId": null,
  "signed": true,
  "arrivalReason": null,
  "narrative": "Headache for two days, no fever reported.",
  "addenda": [],
  "declinedMeasurements": [],
  "priorityCode": null,
  "observations": [
    {
      "code": "HEART_RATE",
      "value": "88",
      "unit": "/min",
      "takenAt": "2026-12-12T08:41:00Z"
    }
  ]
}
```

<a id="op-readpatientforticket"></a>

### GET `/triage/consultation-patients/{entryId}`

**Read the registered patient behind a ticket.** Operation name: `readPatientForTicket`.

The doctor's view of the registered patient: identity, age, sex, language, and, when the hospital's protected attributes can be read, occupation, addresses, contacts (including emergency contact and next of kin), identity documents and other names. Every read is written to the audit record.

`attributesStatus` says whether the protected attributes could be read. When it is not `available`, the five lists are null: a failure is never shown as an empty list. Allergies and insurance are separate reads and are not in this answer. A query string is refused with 400.

The same view can be read for a visit at /triage/consultation-patients/encounter/{encounterId}; that path is not part of this contract.

#### Who may call it

Permission: `triage:read`. When the caller is not assigned to the ticket's point: `triage:queue`.

Access to the patient: The patient must be in the caller's care and the caller needs current access to that patient for triage:read; otherwise the answer is 404.

#### Request

| Parameter | Where | Required | Type and limits | Meaning |
|---|---|---|---|---|
| `entryId` | path | yes | [Uuid](#type-uuid) | The consultation ticket (queue entry). Anything that is not a lowercase UUID is answered 404. |

This operation takes no body.

#### Answers

**HTTP 200.** The patient.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `patientId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `entryId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `encounterId` | yes | [Uuid](#type-uuid) or null |  |
| `pointNameEn` | yes | text |  |
| `pointNameFr` | yes | text |  |
| `demographics` | yes | object |  |
| `demographics.identityStatus` | yes | text | Whether the identity is verified or still provisional. |
| `demographics.legalName` | yes | text or null |  |
| `demographics.dateOfBirth` | yes | text (date) or null |  |
| `demographics.ageYears` | yes | whole number or null | From the birth date, or the estimate recorded at registration; null when neither is known. |
| `demographics.ageMonths` | no | whole number, 0 to 23 | Age in whole months on the hospital's day. Present only when the birth date is known and the child is under two years. |
| `demographics.ageEstimated` | yes | true or false |  |
| `demographics.birthInformation` | yes | text or null | How the birth information was established, as recorded at registration. |
| `demographics.language` | yes | text or null | Preferred language. |
| `demographics.administrativeSex` | yes | one of `male`, `female`, `null` | male or female (owner decision 2026-12-13: two sexes); null when no sex is recorded. Never another value. |
| `attributesStatus` | yes | one of `available`, `not_configured`, `outside_care_scope`, `unavailable` | available: the five lists below are real (possibly empty). not_configured: the hospital has not set up protected attributes. outside_care_scope: the caller may not read them for this patient. unavailable: they could not be read now. In the last three cases the lists are null. |
| `occupations` | yes | list of objects or null |  |
| `occupations[].value` | yes | [AttributeValue](#type-attributevalue) | A protected registration value as stored. |
| `occupations[].recordedAt` | yes | text (date-time) |  |
| `addresses` | yes | list of objects or null |  |
| `addresses[].recordedAt` | yes | text (date-time) |  |
| `addresses[].(any other name)` | no | [AttributeValue](#type-attributevalue) | A protected registration value as stored. |
| `contacts` | yes | list of objects or null |  |
| `contacts[].use` | yes | text or null | What the contact is for (for example phone, emergency contact, next of kin), as a hospital code. |
| `contacts[].labelEn` | yes | text or null |  |
| `contacts[].labelFr` | yes | text or null |  |
| `contacts[].value` | yes | [AttributeValue](#type-attributevalue) | A protected registration value as stored. |
| `contacts[].recordedAt` | yes | text (date-time) |  |
| `identifiers` | yes | list of objects or null |  |
| `identifiers[].type` | yes | text or null | The kind of identity document, as a hospital code. |
| `identifiers[].labelEn` | yes | text or null |  |
| `identifiers[].labelFr` | yes | text or null |  |
| `identifiers[].value` | yes | [AttributeValue](#type-attributevalue) | A protected registration value as stored. |
| `identifiers[].issuer` | yes | [AttributeValue](#type-attributevalue) | A protected registration value as stored. |
| `aliases` | yes | list of objects or null |  |
| `aliases[].value` | yes | [AttributeValue](#type-attributevalue) | A protected registration value as stored. |

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 403 | `permission_denied` | The caller's role may not read this: no triage:read, or not assigned to the ticket's point and no triage:queue. |
| 404 | `not_found` | Not found, or not disclosed: the path is malformed, the record does not exist in this facility, or the caller has no current access to the patient. On triage and visit commands this is also the answer when the caller's role may not do the step, and when a command identifier is reused with different content. |
| 503 | `service_unavailable` | The service could not complete the request. Nothing is to be assumed recorded; follow the operation's retry rule. |

Any method other than GET. On this path the answer is HTTP 405 with code `method_not_allowed`.

#### After a lost reply

Retry rule: `safe`. Send the request again; each read adds audit entries and changes nothing else.

#### Examples

<a id="ex-readpatientforticket-call"></a>

**Request.**

<!-- example: call readPatientForTicket -->
```sh
curl -sS -X GET "$MEDICURIA_API/triage/consultation-patients/$ENTRY_ID" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json"
```

<a id="ex-readpatientforticket-response-200-attributesnotconfigured"></a>

**Expected answer `attributesNotConfigured`, HTTP 200.** attributesNotConfigured.

<!-- example: response readPatientForTicket 200 attributesNotConfigured -->
```json
{
  "patientId": "00000000-0000-4000-8000-0000000000a1",
  "entryId": "00000000-0000-4000-8000-0000000000e1",
  "encounterId": null,
  "pointNameEn": "Outpatient room 1",
  "pointNameFr": "Salle de consultation 1",
  "demographics": {
    "identityStatus": "VERIFIED",
    "legalName": "Synthetic Patient A1",
    "dateOfBirth": "1992-03-04",
    "ageYears": 34,
    "ageEstimated": false,
    "birthInformation": null,
    "language": "fr",
    "administrativeSex": "female"
  },
  "attributesStatus": "not_configured",
  "occupations": null,
  "addresses": null,
  "contacts": null,
  "identifiers": null,
  "aliases": null
}
```

<a id="op-listreceptionqueue"></a>

### GET `/triage/reception-queue`

**Today's queue as the front desk sees it.** Operation name: `listReceptionQueue`.

The live tickets (waiting, called, with the doctor) that came through today's arrivals, in number order. Today is the hospital's day in its own time zone. The answer never carries the reason for the visit, the triage priority, the emergency flag, observations, vital signs, the triage case or the visit: the front desk holds consultation:arrival only and needs none of them. Only the caller's own facility is read.

#### Who may call it

Permission: `consultation:arrival` or `consultation:manage`. A caller without either permission is answered 403 permission_denied.

Access to the patient: None: no clinical data is read or returned. The registered patient is named only when the caller's care scope covers them.

#### Request

| Parameter | Where | Required | Type and limits | Meaning |
|---|---|---|---|---|
| `pointId` | query | no | [Uuid](#type-uuid) | Limit the list to one consultation point. |

This operation takes no body.

#### Answers

**HTTP 200.** Today's tickets.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `serviceDay` | yes | text (date) | Today in the hospital's time zone. |
| `entries` | yes | list of objects |  |
| `entries[].entryId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `entries[].arrivalId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `entries[].serviceDay` | yes | text (date) | The day the number was given; an unfinished arrival of the evening before stays listed after midnight. |
| `entries[].queueNumber` | yes | whole number, at least 1 | The day's number the patient holds. |
| `entries[].pointId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `entries[].pointCode` | yes | text |  |
| `entries[].pointNameEn` | yes | text |  |
| `entries[].pointNameFr` | yes | text |  |
| `entries[].state` | yes | one of `WAITING`, `CALLED`, `IN_CONSULTATION` | The ticket's state. IN_CONSULTATION is shown but cannot be changed from the desk. |
| `entries[].stage` | yes | text, pattern `^[A-Z_]{2,40}$` | The arrival's own state (for example QUEUED). |
| `entries[].revision` | yes | whole number, at least 1 |  |
| `entries[].queuedAt` | yes | text (date-time) |  |
| `entries[].calledAt` | yes | text (date-time) or null | The last call; null before the first. |
| `entries[].calledCount` | yes | whole number, at least 0 | Calls made for this ticket, first call and recalls; an unanswered call is not counted. |
| `entries[].sentInAt` | yes | text (date-time) or null | When the desk marked the patient as gone in for the current call. |
| `entries[].paymentState` | yes | [PaymentState](#type-paymentstate) or null | The billing word behind the At cashier and Cashier confirmed labels. |
| `entries[].paymentDeferred` | yes | true or false | An emergency visit whose payment is deferred. |
| `entries[].declaredName` | yes | text, at most 200 characters or null | The name the person gave on arrival, as on the arrivals list. |
| `entries[].patientId` | yes | [Uuid](#type-uuid) or null | The registered patient, only when the caller's care scope covers them; null otherwise. |
| `truncated` | yes | true or false | True when the day has more than 300 arrivals and only the first 300 were read. |

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 403 | `permission_denied`, `forbidden` | The caller's role does not allow this. permission_denied: a required permission, or assignment to the consultation point, is missing. forbidden: the database refused the caller's access. |
| 404 | `not_found` | Not found, or not disclosed: the path is malformed, the record does not exist in this facility, or the caller has no current access to the patient. On triage and visit commands this is also the answer when the caller's role may not do the step, and when a command identifier is reused with different content. |
| 503 | `service_unavailable`, `unavailable`, `lock_timeout` | The queue could not be read. |

Any method other than GET. On this path the answer is HTTP 405 with code `method_not_allowed`.

#### After a lost reply

Retry rule: `safe`. Read the list again; reading changes nothing.

#### Examples

<a id="ex-listreceptionqueue-call"></a>

**Request.**

<!-- example: call listReceptionQueue -->
```sh
curl -sS -X GET "$MEDICURIA_API/triage/reception-queue" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json"
```

<a id="ex-listreceptionqueue-response-200-onecalled"></a>

**Expected answer `oneCalled`, HTTP 200.** One ticket called once.

<!-- example: response listReceptionQueue 200 oneCalled -->
```json
{
  "serviceDay": "2026-12-20",
  "entries": [
    {
      "entryId": "00000000-0000-4000-8000-0000000000e1",
      "arrivalId": "00000000-0000-4000-8000-0000000000a1",
      "serviceDay": "2026-12-20",
      "queueNumber": 12,
      "pointId": "00000000-0000-4000-8000-0000000000b1",
      "pointCode": "GOPD",
      "pointNameEn": "General outpatients",
      "pointNameFr": "Consultations externes",
      "state": "CALLED",
      "stage": "QUEUED",
      "revision": 3,
      "queuedAt": "2026-12-20T08:10:00Z",
      "calledAt": "2026-12-20T08:40:00Z",
      "calledCount": 1,
      "sentInAt": null,
      "paymentState": "PAID",
      "paymentDeferred": false,
      "declaredName": "Synthetic Patient",
      "patientId": null
    }
  ],
  "truncated": false
}
```

<a id="op-actonreceptionqueueticket"></a>

### POST `/triage/reception-queue/{entryId}`

**Call, call again, no answer, gone in or remove, from the front desk.** Operation name: `actOnReceptionQueueTicket`.

One front-desk action on one ticket of today's queue. CALL calls a waiting ticket (Call next); CALL_AGAIN calls a ticket already called (Call again); NO_ANSWER returns a called ticket to waiting and keeps its place; SENT_IN marks a called patient as gone in to the doctor; REMOVE takes the ticket off the queue with a reasonCode, and is refused once the consultation has started. The same state rules, audit record, call record and patient notice apply as on the doctor's queue, in the same transaction as the ticket change. `expectedRevision` is the revision the screen last read: a ticket changed since is refused with 409 stale_revision. A ticket of another facility, or one that did not come through today's arrivals, is answered 404 not_found. Safe repeat: `commandId` is required. The identical request from the same person returns the first answer with replay true and changes nothing; the same identifier with a different request is refused with 409 command_id_reused.

#### Who may call it

Permission: `consultation:arrival` or `consultation:manage`. A caller without either permission is answered 403 permission_denied.

Access to the patient: None: no clinical data is read or returned. The registered patient is named only when the caller's care scope covers them.

#### Request

| Parameter | Where | Required | Type and limits | Meaning |
|---|---|---|---|---|
| `entryId` | path | yes | [Uuid](#type-uuid) | The consultation ticket (queue entry). Anything that is not a lowercase UUID is answered 404. |

Body (JSON, required):

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `commandId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `action` | yes | one of `CALL`, `CALL_AGAIN`, `NO_ANSWER`, `SENT_IN`, `REMOVE` |  |
| `expectedRevision` | yes | whole number, at least 1 |  |
| `reasonCode` | no | text, pattern `^[A-Z][A-Z0-9_]{2,39}$` | A standard code (PATIENT_LEFT, REGISTERED_TWICE, SENT_TO_EMERGENCY, OTHER) or the code of one the hospital added (setting m03.queue.ownRemoveReasons, V1621); any other is refused. Required for REMOVE and refused with any other action. |

No other member is accepted.

#### What it changes

| What | Action | From | To | Condition |
|---|---|---|---|---|
| consultation ticket | `CALL` | WAITING | CALLED | Records the call and shows the number and door on the waiting room screen. |
| consultation ticket | `CALL_AGAIN` | CALLED | CALLED | Records another call of the same ticket. |
| consultation ticket | `NO_ANSWER` | CALLED | WAITING | The ticket keeps its place and its last call time. |
| consultation ticket | `SENT_IN` | CALLED | CALLED | Stamps who marked the patient gone in, once per call. |
| consultation ticket | `REMOVE` | WAITING, CALLED | REMOVED | The reason code is kept as the end reason. |

#### Answers

**HTTP 200.** The action was recorded, or this is the repeat of one already recorded (replay true).

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `entryId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `state` | yes | [QueueEntryState](#type-queueentrystate) | Where a consultation ticket stands. WAITING, CALLED and IN_CONSULTATION are live; COMPLETED and REMOVED are ended. |
| `revision` | yes | whole number, at least 1 |  |
| `replay` | yes | true or false | True when this answer repeats the first answer to the same commandId. |

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 403 | `permission_denied`, `forbidden` | The caller's role does not allow this. permission_denied: a required permission, or assignment to the consultation point, is missing. forbidden: the database refused the caller's access. |
| 404 | `not_found` | Not found, or not disclosed: the path is malformed, the record does not exist in this facility, or the caller has no current access to the patient. On triage and visit commands this is also the answer when the caller's role may not do the step, and when a command identifier is reused with different content. |
| 409 | `stale_revision`, `state_conflict`, `command_id_reused`, `conflict`, `serialization_conflict` | stale_revision: the ticket changed since expectedRevision. state_conflict: the ticket's state does not allow this action. command_id_reused: this commandId was used for a different request. conflict and serialization_conflict: the database refused a competing write. Nothing was recorded. |
| 413 | `invalid_request` | The body is larger than this operation accepts. |
| 415 | `unsupported_media_type` | The Content-Type is not exactly application/json. On the consultation queue the code is unsupported_media_type. |
| 422 | `constraint_violation`, `invalid_request` | The database refused the values (constraint_violation), or the queue store refused the request as invalid (invalid_request). Not expected for a request that passed the checks of this contract. Nothing was recorded. |
| 503 | `service_unavailable`, `unavailable`, `lock_timeout` | The action could not be recorded; nothing changed. |

Any method other than POST. On this path the answer is HTTP 405 with code `method_not_allowed`.

#### After a lost reply

Retry rule: `replay-by-command-id`. Send the identical request again with the same commandId; the first answer comes back with replay true.

#### Examples

<a id="ex-actonreceptionqueueticket-request-callnext"></a>

**Request `callNext`.** Call the next waiting number.

<!-- example: request actOnReceptionQueueTicket callNext -->
```sh
curl -sS -X POST "$MEDICURIA_API/triage/reception-queue/$ENTRY_ID" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json" \
  -H "Content-Type: application/json" \
  -d '{"commandId":"00000000-0000-4000-8000-00000000f020","action":"CALL","expectedRevision":2}'
```

<a id="ex-actonreceptionqueueticket-request-remove"></a>

**Request `remove`.** Remove a patient who left.

<!-- example: request actOnReceptionQueueTicket remove -->
```sh
curl -sS -X POST "$MEDICURIA_API/triage/reception-queue/$ENTRY_ID" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json" \
  -H "Content-Type: application/json" \
  -d '{"commandId":"00000000-0000-4000-8000-00000000f021","action":"REMOVE","expectedRevision":3,"reasonCode":"PATIENT_LEFT"}'
```

<a id="ex-actonreceptionqueueticket-response-200-called"></a>

**Expected answer `called`, HTTP 200.** Called.

<!-- example: response actOnReceptionQueueTicket 200 called -->
```json
{
  "entryId": "00000000-0000-4000-8000-0000000000e1",
  "state": "CALLED",
  "revision": 3,
  "replay": false
}
```

<a id="ex-actonreceptionqueueticket-response-200-callrepeated"></a>

**Expected answer `callRepeated`, HTTP 200.** The same call sent again after a lost reply.

<!-- example: response actOnReceptionQueueTicket 200 callRepeated -->
```json
{
  "entryId": "00000000-0000-4000-8000-0000000000e1",
  "state": "CALLED",
  "revision": 3,
  "replay": true
}
```

## Consultation record

The visit (encounter) the consultation is written in, and its notes.

<a id="op-provisionencounter"></a>

### POST `/clinical/patients/{patientId}/encounters/{encounterId}/provision`

**Create an empty planned visit for a patient.** Operation name: `provisionEncounter`.

Creates the visit (encounter) that later commands write into. The screen chooses the encounter identifier. The request has no body and must not send a Content-Type header. The new visit is PLANNED, at revision 0; it must then be checked in and activated before a note can be created.

A second request for the same encounter identifier is refused with 409 state_conflict. As the service is written today, a storage failure while creating the visit is also answered 409 state_conflict.

Starting a consultation from the queue (START on a ticket) opens the visit on the server; this operation remains for the other ways a visit begins.

#### Who may call it

Permission: `encounter.provision`.

Access to the patient: The caller needs current access to this patient for encounter.provision, and the patient's registration must be active in this facility; otherwise the answer is 404.

#### Request

| Parameter | Where | Required | Type and limits | Meaning |
|---|---|---|---|---|
| `patientId` | path | yes | [Uuid](#type-uuid) | The patient. Anything that is not a lowercase UUID is answered 404. |
| `encounterId` | path | yes | [Uuid](#type-uuid) | The visit (encounter). Anything that is not a lowercase UUID is answered 404. |

This operation takes no body.

#### What it changes

| What | Action | From | To | Condition |
|---|---|---|---|---|
| visit (encounter) stage |  | no visit with this identifier | PLANNED | The new visit starts at revision 0. |

#### Answers

**HTTP 201.** The visit was created.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `provisioned` | yes | always `true` |  |

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 404 | `not_found` | Not found, or not disclosed: the path is malformed, the record does not exist in this facility, or the caller has no current access to the patient. On triage and visit commands this is also the answer when the caller's role may not do the step, and when a command identifier is reused with different content. |
| 409 | `patient_merged`, `patient_deceased`, `state_conflict` | patient_merged: this patient record was merged into another and takes no new visits. patient_deceased: a death is recorded for this patient; no new visit is opened. state_conflict: a visit with this identifier already exists (or, today, the visit could not be stored). |
| 503 | `unavailable` | The service or the patient registry is unavailable. Nothing was created. Note the code: this operation answers `unavailable`, not `service_unavailable`. |

Any method other than POST. On this path the answer is HTTP 405 with code `method_not_allowed`.

#### After a lost reply

Retry rule: `re-read-then-retry`. Read the visit summary: if it answers 200 the visit exists and the first request succeeded; if it answers 404, send the request again with the same encounter identifier.

#### Examples

<a id="ex-provisionencounter-call"></a>

**Request.**

<!-- example: call provisionEncounter -->
```sh
curl -sS -X POST "$MEDICURIA_API/clinical/patients/$PATIENT_ID/encounters/$ENCOUNTER_ID/provision" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json"
```

<a id="ex-provisionencounter-response-201-created"></a>

**Expected answer `created`, HTTP 201.** created.

<!-- example: response provisionEncounter 201 created -->
```json
{
  "provisioned": true
}
```

<a id="op-sendencounternotecommand"></a>

### POST `/clinical/patients/{patientId}/encounters/{encounterId}/commands`

**Save one part of a consultation note.** Operation name: `sendEncounterNoteCommand`.

One request is one step on the visit, chosen by `operation`. This contract describes only the four note steps the consultation screen sends when a doctor saves a note: create the draft, set its title, set one section, and mark it confidential. The screen sends them one after the other, each with the revision returned by the previous one. The sections the screen uses are `history`, `examination`, `assessment` and `plan`. The saved note stays a draft; signing is a separate step.

The service accepts many other operations on this path (visit, note review and signing, observations); they are described in medicuria-m040506-restricted-v1.json and are not part of this contract.

The body must have exactly the four members commandId, expectedRevision, operation and inputs, and `inputs` exactly the members of the operation, all as text. The body is limited to 32768 bytes and the request must send its Content-Length. Anything else is refused with 422.

A step the visit or the note does not allow now is refused with 409 state_conflict: the visit has changed since expectedRevision, the visit is not active, the note is no longer a draft, or the caller is not the note's author. As the service is written today, a storage failure is also answered 409 state_conflict.

#### Who may call it

Permission: `note.write`.

Access to the patient: The caller needs current access to this patient for note.write; otherwise the answer is 404.

#### Request

| Parameter | Where | Required | Type and limits | Meaning |
|---|---|---|---|---|
| `patientId` | path | yes | [Uuid](#type-uuid) | The patient. Anything that is not a lowercase UUID is answered 404. |
| `encounterId` | path | yes | [Uuid](#type-uuid) | The visit (encounter). Anything that is not a lowercase UUID is answered 404. |

Body (JSON, required):

One note step. `operation` chooses the step and decides the members of `inputs`. All input values are text.

**`operation` = `note.create_draft`**

Create an empty draft note. The screen chooses the note identifier.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `commandId` | yes | [CommandId](#type-commandid) | Chosen by the screen, once per intended step, and sent again unchanged when the same step is retried. |
| `expectedRevision` | yes | [EncounterExpectedRevision](#type-encounterexpectedrevision) | The visit revision the screen last read (from the summary or from the previous receipt). |
| `operation` | yes | always `note.create_draft` |  |
| `inputs` | yes | object |  |
| `inputs.noteId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |

No other member is accepted.

**`operation` = `note.title_draft`**

Set the title of a draft note.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `commandId` | yes | [CommandId](#type-commandid) | Chosen by the screen, once per intended step, and sent again unchanged when the same step is retried. |
| `expectedRevision` | yes | [EncounterExpectedRevision](#type-encounterexpectedrevision) | The visit revision the screen last read (from the summary or from the previous receipt). |
| `operation` | yes | always `note.title_draft` |  |
| `inputs` | yes | object |  |
| `inputs.noteId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `inputs.title` | yes | text, 1 to 160 characters, pattern `^[^\u0000-\u0008\u000B-\u001F\u007F-\u009F]*$` | Must not be blank. Line breaks and tabs are allowed; other control characters are not. Leading and trailing spaces are removed. |

No other member is accepted.

**`operation` = `note.set_section`**

Set or replace one section of a draft note. The consultation screen uses the sections history, examination, assessment and plan.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `commandId` | yes | [CommandId](#type-commandid) | Chosen by the screen, once per intended step, and sent again unchanged when the same step is retried. |
| `expectedRevision` | yes | [EncounterExpectedRevision](#type-encounterexpectedrevision) | The visit revision the screen last read (from the summary or from the previous receipt). |
| `operation` | yes | always `note.set_section` |  |
| `inputs` | yes | object |  |
| `inputs.noteId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `inputs.section` | yes | text, 1 to 80 characters, pattern `^[^\u0000-\u0008\u000B-\u001F\u007F-\u009F]*$` | Must not be blank. Line breaks and tabs are allowed; other control characters are not. Leading and trailing spaces are removed. |
| `inputs.text` | yes | text, 1 to 4096 characters, pattern `^[^\u0000-\u0008\u000B-\u001F\u007F-\u009F]*$` | Must not be blank. Line breaks and tabs are allowed; other control characters are not. Leading and trailing spaces are removed. |

No other member is accepted.

**`operation` = `note.mark_confidential`**

Mark a draft note confidential, or remove the mark.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `commandId` | yes | [CommandId](#type-commandid) | Chosen by the screen, once per intended step, and sent again unchanged when the same step is retried. |
| `expectedRevision` | yes | [EncounterExpectedRevision](#type-encounterexpectedrevision) | The visit revision the screen last read (from the summary or from the previous receipt). |
| `operation` | yes | always `note.mark_confidential` |  |
| `inputs` | yes | object |  |
| `inputs.noteId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `inputs.confidential` | yes | one of `true`, `false` | The word true or false, as text. |

No other member is accepted.

#### What it changes

| What | Action | From | To | Condition |
|---|---|---|---|---|
| note status | `note.create_draft` | no note with this identifier | DRAFT | The visit must be ACTIVE. The caller becomes the note's author. |
| note status | `note.title_draft` | DRAFT | unchanged | Author only. |
| note status | `note.set_section` | DRAFT | unchanged | Author only. Sets or replaces one section. |
| note status | `note.mark_confidential` | DRAFT | unchanged | Author only. |
| visit (encounter) revision |  | expectedRevision | expectedRevision + 1 | Every accepted step. |

#### Answers

**HTTP 200.** The step was recorded, or this is the repeat of a step already recorded (replay true).

The answer to an accepted visit command. `revision` is the visit revision after the step; send it as expectedRevision with the next step. Note the member name: auditDigest here, eventDigest on triage receipts.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `revision` | yes | whole number, at least 1 |  |
| `auditDigest` | yes | [Digest](#type-digest) | The fingerprint of the audit entry this request produced. |
| `replay` | yes | true or false |  |

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 404 | `not_found` | Not found, or not disclosed: the path is malformed, the record does not exist in this facility, or the caller has no current access to the patient. On triage and visit commands this is also the answer when the caller's role may not do the step, and when a command identifier is reused with different content. |
| 406 | `invalid_request` | The Accept header asks for something other than application/json. |
| 409 | `state_conflict`, `signing_authority_missing` | state_conflict: the visit or the note does not allow this now, or the visit has changed since expectedRevision. As the service is written today, a storage failure on this path is also answered with this status and code. signing_authority_missing: the signature is refused because the signer's own right to sign is not confirmed (no registration recorded, and signing by approved job is not allowed); nothing is written and the note stays as it was. |
| 413 | `invalid_request` | The body is larger than this operation accepts. |
| 415 | `invalid_request` | The Content-Type is not exactly application/json. On triage and visit commands the code is invalid_request. |
| 422 | `invalid_request` | The request is well-formed HTTP but its content is not accepted: malformed JSON, an unknown or missing member, or a value outside its limits. Nothing was recorded. |
| 503 | `service_unavailable` | The service could not complete the request. Nothing is to be assumed recorded; follow the operation's retry rule. |

Any method other than POST. On this path the answer is HTTP 405 with code `invalid_request`.

#### After a lost reply

Retry rule: `replay-by-command-id`. Send the identical request again (same command identifier, same expectedRevision, same content); the first answer comes back with replay true. The same command identifier with different content is answered 404.

#### Examples

<a id="ex-sendencounternotecommand-request-createdraft"></a>

**Request `createDraft`.** Create the draft note.

<!-- example: request sendEncounterNoteCommand createDraft -->
```sh
curl -sS -X POST "$MEDICURIA_API/clinical/patients/$PATIENT_ID/encounters/$ENCOUNTER_ID/commands" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json" \
  -H "Content-Type: application/json" \
  -d '{"commandId":"00000000-0000-4000-8000-00000000f020","expectedRevision":2,"operation":"note.create_draft","inputs":{"noteId":"00000000-0000-4000-8000-000000000a11"}}'
```

<a id="ex-sendencounternotecommand-request-setsection"></a>

**Request `setSection`.** Save the history section.

<!-- example: request sendEncounterNoteCommand setSection -->
```sh
curl -sS -X POST "$MEDICURIA_API/clinical/patients/$PATIENT_ID/encounters/$ENCOUNTER_ID/commands" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json" \
  -H "Content-Type: application/json" \
  -d '{"commandId":"00000000-0000-4000-8000-00000000f022","expectedRevision":4,"operation":"note.set_section","inputs":{"noteId":"00000000-0000-4000-8000-000000000a11","section":"history","text":"Headache for two days. No fever, no vomiting."}}'
```

<a id="ex-sendencounternotecommand-response-200-recorded"></a>

**Expected answer `recorded`, HTTP 200.** recorded.

<!-- example: response sendEncounterNoteCommand 200 recorded -->
```json
{
  "revision": 3,
  "auditDigest": "c7e2a1b0f9d8e7c6b5a493827160f5e4d3c2b1a09f8e7d6c5b4a39281706f5e4",
  "replay": false
}
```

<a id="op-readencountersummary"></a>

### GET `/clinical/patients/{patientId}/encounters/{encounterId}/summary`

**Read the state of a visit.** Operation name: `readEncounterSummary`.

The visit's stage and current revision, how many notes and observations it holds, and its admission and transfer flags. The screen reads the revision here before sending a command. No clinical text is returned.

The request must not carry a body or a Content-Type header. A query string is answered 404.

#### Who may call it

Permission: `encounter.read`.

Access to the patient: The caller needs current access to this patient for encounter.read; otherwise the answer is 404.

#### Request

| Parameter | Where | Required | Type and limits | Meaning |
|---|---|---|---|---|
| `patientId` | path | yes | [Uuid](#type-uuid) | The patient. Anything that is not a lowercase UUID is answered 404. |
| `encounterId` | path | yes | [Uuid](#type-uuid) | The visit (encounter). Anything that is not a lowercase UUID is answered 404. |

This operation takes no body.

#### Answers

**HTTP 200.** The visit.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `encounterId` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `revision` | yes | whole number, at least 0 | Send this as expectedRevision with the next command. |
| `stage` | yes | [EncounterStage](#type-encounterstage) | PLANNED: created, not yet started. ACTIVE: the patient is being seen; notes can be written. DISCHARGE_PLANNED and DISCHARGED belong to later steps outside this contract. |
| `onLeave` | yes | true or false |  |
| `notes` | yes | whole number, at least 0 | How many notes the visit holds. |
| `observations` | yes | whole number, at least 0 | How many observations the visit holds. |
| `auditHead` | yes | [Digest](#type-digest) | The fingerprint of the visit's latest audit entry; 64 zeros for a visit with no entry yet. |
| `admissionRequested` | yes | true or false |  |
| `admissionApproved` | yes | true or false |  |
| `bedProposed` | yes | true or false |  |
| `transferRequested` | yes | true or false |  |
| `transferAccepted` | yes | true or false |  |
| `transferDestination` | yes | [Uuid](#type-uuid) or null |  |
| `recordedTransferWard` | yes | [Uuid](#type-uuid) or null |  |
| `openedAgainstPortalChoice` | no | true or false or null | V1140: true when the patient withdrew CARE_TEAM_READ in the portal; this opening of the chart was recorded (never refused, implied consent for treatment). false when unset or given; null when the choice could not be read. |

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 404 | `not_found` | Not found, or not disclosed: the path is malformed, the record does not exist in this facility, or the caller has no current access to the patient. On triage and visit commands this is also the answer when the caller's role may not do the step, and when a command identifier is reused with different content. |
| 406 | `invalid_request` | The Accept header asks for something other than application/json. |
| 409 | `state_conflict` | The visit or the note does not allow this now, or the visit has changed since expectedRevision. As the service is written today, a storage failure on this path is also answered with this status and code. |
| 503 | `service_unavailable` | The service could not complete the request. Nothing is to be assumed recorded; follow the operation's retry rule. |

Any method other than GET. On this path the answer is HTTP 405 with code `invalid_request`.

#### After a lost reply

Retry rule: `safe`. Send the request again.

#### Examples

<a id="ex-readencountersummary-call"></a>

**Request.**

<!-- example: call readEncounterSummary -->
```sh
curl -sS -X GET "$MEDICURIA_API/clinical/patients/$PATIENT_ID/encounters/$ENCOUNTER_ID/summary" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json"
```

<a id="ex-readencountersummary-response-200-activevisit"></a>

**Expected answer `activeVisit`, HTTP 200.** activeVisit.

<!-- example: response readEncounterSummary 200 activeVisit -->
```json
{
  "encounterId": "00000000-0000-4000-8000-0000000000d1",
  "revision": 6,
  "stage": "ACTIVE",
  "onLeave": false,
  "notes": 1,
  "observations": 0,
  "auditHead": "c7e2a1b0f9d8e7c6b5a493827160f5e4d3c2b1a09f8e7d6c5b4a39281706f5e4",
  "admissionRequested": false,
  "admissionApproved": false,
  "bedProposed": false,
  "transferRequested": false,
  "transferAccepted": false,
  "transferDestination": null,
  "recordedTransferWard": null
}
```

<a id="op-listencounternotes"></a>

### GET `/clinical/patients/{patientId}/encounters/{encounterId}/note-index`

**List the notes of a visit.** Operation name: `listEncounterNotes`.

The notes of the visit, without their text, in order of note identifier, a page at a time. `nextId` is the value to send as `afterId` for the next page and is null on the last page. A confidential note is listed only for a caller allowed to read confidential notes.

The request must not carry a body or a Content-Type header. An unknown parameter, a repeated parameter or an empty value is answered 404; an `afterId` that is not a lowercase UUID, or a `limit` that is not a number from 1 to 100, is refused with 422.

#### Who may call it

Permission: `note.read`. When to see confidential notes in the list: `note.read.confidential`.

Access to the patient: The caller needs current access to this patient for note.read; otherwise the answer is 404.

#### Request

| Parameter | Where | Required | Type and limits | Meaning |
|---|---|---|---|---|
| `patientId` | path | yes | [Uuid](#type-uuid) | The patient. Anything that is not a lowercase UUID is answered 404. |
| `encounterId` | path | yes | [Uuid](#type-uuid) | The visit (encounter). Anything that is not a lowercase UUID is answered 404. |
| `afterId` | query | no | [Uuid](#type-uuid) | Return the notes after this note identifier (the nextId of the previous page). |
| `limit` | query | no | whole number, 1 to 100, default `50` | Page size. 50 when not sent. |

This operation takes no body.

#### Answers

**HTTP 200.** One page of notes.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `notes` | yes | list of objects, at most 100 items |  |
| `notes[].id` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `notes[].status` | yes | [NoteStatus](#type-notestatus) | A note saved from the consultation screen is a DRAFT. The other values belong to review, signing and correction, outside this contract. |
| `notes[].title` | yes | text | "Untitled draft" until a title is set. |
| `notes[].confidential` | yes | true or false |  |
| `notes[].parent` | yes | [Uuid](#type-uuid) or null | The note this one amends; null for an ordinary note. |
| `notes[].author` | no | text (uuid), pattern `^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$` | Who wrote the note. Optional: older cells omit it. |
| `notes[].signedAt` | no | text (date-time) or null | When the note was signed; null until then. Optional: older cells omit it. |
| `notes[].secondReviewRequired` | no | true or false | true when the hospital requires a second clinician to review this note before it is final. Optional: older cells omit it. |
| `nextId` | yes | [Uuid](#type-uuid) or null | Send as afterId for the next page; null on the last page. |

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 404 | `not_found` | Not found, or not disclosed: the path is malformed, the record does not exist in this facility, or the caller has no current access to the patient. On triage and visit commands this is also the answer when the caller's role may not do the step, and when a command identifier is reused with different content. |
| 406 | `invalid_request` | The Accept header asks for something other than application/json. |
| 409 | `state_conflict` | The visit or the note does not allow this now, or the visit has changed since expectedRevision. As the service is written today, a storage failure on this path is also answered with this status and code. |
| 422 | `invalid_request` | The request is well-formed HTTP but its content is not accepted: malformed JSON, an unknown or missing member, or a value outside its limits. Nothing was recorded. |
| 503 | `service_unavailable` | The service could not complete the request. Nothing is to be assumed recorded; follow the operation's retry rule. |

Any method other than GET. On this path the answer is HTTP 405 with code `invalid_request`.

#### After a lost reply

Retry rule: `safe`. Send the request again.

#### Examples

<a id="ex-listencounternotes-call"></a>

**Request.**

<!-- example: call listEncounterNotes -->
```sh
curl -sS -X GET "$MEDICURIA_API/clinical/patients/$PATIENT_ID/encounters/$ENCOUNTER_ID/note-index" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json"
```

<a id="ex-listencounternotes-response-200-onedraft"></a>

**Expected answer `oneDraft`, HTTP 200.** oneDraft.

<!-- example: response listEncounterNotes 200 oneDraft -->
```json
{
  "notes": [
    {
      "id": "00000000-0000-4000-8000-000000000a11",
      "status": "DRAFT",
      "title": "Consultation note",
      "confidential": false,
      "parent": null
    }
  ],
  "nextId": null
}
```

<a id="op-readencounternote"></a>

### GET `/clinical/patients/{patientId}/encounters/{encounterId}/notes/{noteId}`

**Read one note with its text.** Operation name: `readEncounterNote`.

The whole note: status, author, title, body, sections and signature. This is how a saved consultation note is brought back when the chart is reopened. An unknown note, or a confidential note read by a caller not allowed to read confidential notes, is answered 404.

The request must not carry a body or a Content-Type header. A query string is answered 404.

#### Who may call it

Permission: `note.read`. When the note is confidential: `note.read.confidential`.

Access to the patient: The caller needs current access to this patient for note.read; otherwise the answer is 404.

#### Request

| Parameter | Where | Required | Type and limits | Meaning |
|---|---|---|---|---|
| `patientId` | path | yes | [Uuid](#type-uuid) | The patient. Anything that is not a lowercase UUID is answered 404. |
| `encounterId` | path | yes | [Uuid](#type-uuid) | The visit (encounter). Anything that is not a lowercase UUID is answered 404. |
| `noteId` | path | yes | [Uuid](#type-uuid) | The note. Anything that is not a lowercase UUID is answered 404. |

This operation takes no body.

#### Answers

**HTTP 200.** The note.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `id` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `status` | yes | [NoteStatus](#type-notestatus) | A note saved from the consultation screen is a DRAFT. The other values belong to review, signing and correction, outside this contract. |
| `author` | yes | [Uuid](#type-uuid) | A UUID in lowercase. |
| `title` | yes | text |  |
| `body` | yes | text | The free body of the note; empty when the note is written in sections only, as the consultation screen does. |
| `confidential` | yes | true or false |  |
| `signer` | yes | [Uuid](#type-uuid) or null |  |
| `signedAt` | yes | text (date-time) or null |  |
| `cosignPending` | yes | true or false |  |
| `sections` | yes | object | The note's sections by name, in alphabetical order. |
| `sections.(any other name)` | no | text |  |
| `secondReviewRequired` | no | true or false | true when the hospital requires a second clinician to review this note before it is final. Optional: older cells omit it. |

No other member is sent.

Headers always sent: `X-Request-ID`.

#### Refusals

The body of a refusal is always `{"status": <HTTP status>, "code": "<code>"}`.

| HTTP status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` | The request is malformed or carries a header the service does not accept from callers. Nothing was recorded. |
| 401 | `authentication_required` | No valid bearer token. Sign in again. |
| 404 | `not_found` | Not found, or not disclosed: the path is malformed, the record does not exist in this facility, or the caller has no current access to the patient. On triage and visit commands this is also the answer when the caller's role may not do the step, and when a command identifier is reused with different content. |
| 406 | `invalid_request` | The Accept header asks for something other than application/json. |
| 409 | `state_conflict` | The visit or the note does not allow this now, or the visit has changed since expectedRevision. As the service is written today, a storage failure on this path is also answered with this status and code. |
| 503 | `service_unavailable` | The service could not complete the request. Nothing is to be assumed recorded; follow the operation's retry rule. |

Any method other than GET. On this path the answer is HTTP 405 with code `invalid_request`.

#### After a lost reply

Retry rule: `safe`. Send the request again.

#### Examples

<a id="ex-readencounternote-call"></a>

**Request.**

<!-- example: call readEncounterNote -->
```sh
curl -sS -X GET "$MEDICURIA_API/clinical/patients/$PATIENT_ID/encounters/$ENCOUNTER_ID/notes/$NOTE_ID" \
  -H "Authorization: Bearer $MEDICURIA_TOKEN" \
  -H "Accept: application/json"
```

<a id="ex-readencounternote-response-200-draft"></a>

**Expected answer `draft`, HTTP 200.** draft.

<!-- example: response readEncounterNote 200 draft -->
```json
{
  "id": "00000000-0000-4000-8000-000000000a11",
  "status": "DRAFT",
  "author": "00000000-0000-4000-8000-00000000d0c1",
  "title": "Consultation note",
  "body": "",
  "confidential": false,
  "signer": null,
  "signedAt": null,
  "cosignPending": false,
  "sections": {
    "history": "Headache for two days. No fever, no vomiting.",
    "plan": "Paracetamol. Return if worse."
  }
}
```

## State changes

**TriageStage**: `ARRIVED`, `WAITING`, `CALLED`, `ASSESSING`, `ASSESSED`, `PRIORITIZED`, `ASSIGNED`, `HANDED_OVER`, `CLOSED`. Where a triage case stands. ARRIVED: arrival recorded. WAITING: in a triage station's queue. CALLED: called by the nurse. ASSESSING: being assessed. ASSESSED: assessment signed. PRIORITIZED, ASSIGNED, HANDED_OVER and CLOSED belong to later steps outside this contract.

**QueueEntryState**: `WAITING`, `CALLED`, `IN_CONSULTATION`, `COMPLETED`, `REMOVED`. Where a consultation ticket stands. WAITING, CALLED and IN_CONSULTATION are live; COMPLETED and REMOVED are ended.

**Handoff**. Where the patient of one triage case stands for the doctor's queue: on the answer to a signature, and when it is read again later. QUEUED: the patient has a live consultation ticket; `pointId` is the point of that ticket, which is not always the point asked for (for example the patient is already with a doctor at another point). HELD: the patient will be queued at `pointId` when `waitingReason` clears. CONSULTED: a doctor has finished the consultation of this triage case, at `pointId`; nothing is left to send, and a request to send this case again is refused with `already_consulted`. NONE: the patient is in no queue, nothing is held for them and this triage case has not been seen by a doctor (for example no consultation point was named). The outcomes are looked for in this order: a live ticket, a finished consultation of this case, a held request, none.

**HeldReason**: `AWAITING_TRIAGE`, `AWAITING_VITALS`, `AWAITING_PAYMENT`. Why a patient is not yet in the doctor's queue. AWAITING_TRIAGE: no triage case yet (or it could not be read). AWAITING_VITALS: the triage assessment is not signed. AWAITING_PAYMENT: payment is not cleared.

**EncounterStage**: `PLANNED`, `ACTIVE`, `DISCHARGE_PLANNED`, `DISCHARGED`. PLANNED: created, not yet started. ACTIVE: the patient is being seen; notes can be written. DISCHARGE_PLANNED and DISCHARGED belong to later steps outside this contract.

Changes to: **triage case stage**

| Operation | Action | From | To | Condition |
|---|---|---|---|---|
| [recordTriageArrival](#op-recordtriagearrival) |  | no case with this identifier | ARRIVED | The new case starts at revision 1. |
| [sendTriageCommand](#op-sendtriagecommand) | `FIRST_LOOK` | ARRIVED, WAITING, CALLED | unchanged | Records the first-look outcome. It may be repeated. Recording EMERGENCY, or replacing an earlier EMERGENCY, needs a reason in rationale. |
| [sendTriageCommand](#op-sendtriagecommand) | `QUEUE_ENQUEUE` | ARRIVED | WAITING | Places the case in the queue of the triage station named in reference. |
| [sendTriageCommand](#op-sendtriagecommand) | `PAYMENT_CHECK` | ARRIVED, WAITING | unchanged | Records the payment state read from billing at this moment. It never allows a call by itself. |
| [sendTriageCommand](#op-sendtriagecommand) | `QUEUE_CALL` | WAITING | CALLED | The case must not be on a safety hold or paused. An emergency is called at once. A routine patient needs a recorded first look and a cleared payment. |
| [sendTriageCommand](#op-sendtriagecommand) | `ASSESSMENT_BEGIN` | CALLED | ASSESSING | The case must not be on a safety hold or paused. The caller becomes the assessing nurse. |
| [sendTriageCommand](#op-sendtriagecommand) | `ASSESSMENT_NARRATIVE` | ASSESSING | unchanged | Replaces the assessment text. |
| [sendTriageCommand](#op-sendtriagecommand) | `OBSERVATION_RECORD` | ASSESSING | unchanged | Adds one measurement. Its time must be between the arrival and now, and its identifier must be new on this case. |
| [sendTriageCommand](#op-sendtriagecommand) | `OBSERVATION_SET` | ASSESSING | unchanged | Adds every measurement of the set, each under the rules of OBSERVATION_RECORD, or none of them. |
| [sendTriageCommand](#op-sendtriagecommand) | `ASSESSMENT_ATTEST` | ASSESSING | ASSESSED | At least one measurement or an assessment text must be recorded, and the case must not be on a safety hold. Once the signature is recorded, the service re-checks at once the requests that are held for this patient. |

Changes to: **consultation ticket**

| Operation | Action | From | To | Condition |
|---|---|---|---|---|
| [sendTriageCommand](#op-sendtriagecommand) | `ASSESSMENT_ATTEST` | no live ticket, a request held for the patient, WAITING or CALLED at another point | WAITING at the destination point (handoff QUEUED), or a held request (handoff HELD) | The destination is the point given in reference; without one, the point the patient is already held for; otherwise none. With reference, the request to send is recorded with the signature (both or neither), replaces any request held for the patient, and is re-checked until the patient is queued, the request is no longer needed or the hospital's hold period has passed; a patient with a live ticket at another point is moved as described for sending a patient. A patient who is with a doctor, or whose triage case was already seen, is not sent. |
| [sendToConsultationPoint](#op-sendtoconsultationpoint) |  | no live ticket | WAITING | The patient is eligible now (answer 201). |
| [sendToConsultationPoint](#op-sendtoconsultationpoint) |  | WAITING, CALLED, IN_CONSULTATION | unchanged | The patient already has a live ticket at this point (answer 200). A waiting or called ticket is refreshed and its revision rises by one; a ticket in consultation is not changed. |
| [sendToConsultationPoint](#op-sendtoconsultationpoint) |  | WAITING at another point, CALLED at another point | the ticket at the other point becomes REMOVED; a new ticket is WAITING at the requested point | The patient is eligible now and the request comes from staff, source TRIAGE or REGISTRATION (answer 200 with created false and moved true). The new ticket has a new identifier. It keeps the time the patient first queued when both tickets belong to the same triage case, and starts waiting now otherwise. |
| [sendToConsultationPoint](#op-sendtoconsultationpoint) |  | WAITING at another point, CALLED at another point | unchanged | The request is the patient's own check-in, source SCAN (answer 200 with created false and moved false). The ticket stays where staff sent the patient and pointId names that point. |
| [returnToConsultation](#op-returntoconsultation) | `return` | COMPLETED | a new ticket, WAITING | The latest finished consultation of the patient, ended within the hospital's follow-up period (orderLookback). |
| [returnToConsultation](#op-returntoconsultation) | `return` | IN_CONSULTATION | IN_CONSULTATION | Only a paused consultation: returnedAt is stamped. |
| [actOnConsultationTicket](#op-actonconsultationticket) | `CALL` | WAITING, CALLED | CALLED | Records the call and tells the patient. Payment is not checked again. |
| [actOnConsultationTicket](#op-actonconsultationticket) | `NO_ANSWER` | CALLED | WAITING | The ticket keeps its place and its last call time. |
| [actOnConsultationTicket](#op-actonconsultationticket) | `START` | WAITING, CALLED | IN_CONSULTATION | The caller is recorded as the one who started (startedBy) and the opened visit, if any, is linked to the ticket. |
| [actOnConsultationTicket](#op-actonconsultationticket) | `COMPLETE` | IN_CONSULTATION | COMPLETED | The ticket leaves the queue. The visit is not closed and no signed note is required. |
| [actOnConsultationTicket](#op-actonconsultationticket) | `REMOVE` | WAITING, CALLED, IN_CONSULTATION | REMOVED | A reason is required. |
| [actOnConsultationTicket](#op-actonconsultationticket) | `PAUSE` | IN_CONSULTATION | IN_CONSULTATION | A reason is required; pausedReason and pausedAt are set and the ticket stays in consultation. |
| [actOnConsultationTicket](#op-actonconsultationticket) | `RESUME` | IN_CONSULTATION | IN_CONSULTATION | Clears pausedReason and pausedAt. |
| [actOnConsultationTicket](#op-actonconsultationticket) | `SENT_IN` | CALLED | CALLED | Reception marks that the called patient has gone in; sentInAt is stamped once per call and a new CALL or NO_ANSWER clears it. |
| [actOnConsultationTicket](#op-actonconsultationticket) | `TAKE_OVER` | IN_CONSULTATION | IN_CONSULTATION | Only a consultation a colleague started. A reason is required; startedBy becomes the caller and a pause is cleared. Both names are in the audit. The doctor who had started it gets one staff message (outbox event consultation.taken_over, no reason and no patient in it), and the caller becomes the responsible doctor of an outpatient visit that answered to the first doctor, when the caller may assign (encounter.assign). |
| [actOnConsultationTicket](#op-actonconsultationticket) | `SEND_TO` | IN_CONSULTATION | COMPLETED | pointId is required and names another active point, where a new WAITING ticket with the same triage case and visit is created. |
| [actOnConsultationTicket](#op-actonconsultationticket) | `RETURN` | COMPLETED, IN_CONSULTATION | unchanged | From COMPLETED a new WAITING ticket is created at the same point; from a paused consultation returnedAt is stamped. |
| [actOnReceptionQueueTicket](#op-actonreceptionqueueticket) | `CALL` | WAITING | CALLED | Records the call and shows the number and door on the waiting room screen. |
| [actOnReceptionQueueTicket](#op-actonreceptionqueueticket) | `CALL_AGAIN` | CALLED | CALLED | Records another call of the same ticket. |
| [actOnReceptionQueueTicket](#op-actonreceptionqueueticket) | `NO_ANSWER` | CALLED | WAITING | The ticket keeps its place and its last call time. |
| [actOnReceptionQueueTicket](#op-actonreceptionqueueticket) | `SENT_IN` | CALLED | CALLED | Stamps who marked the patient gone in, once per call. |
| [actOnReceptionQueueTicket](#op-actonreceptionqueueticket) | `REMOVE` | WAITING, CALLED | REMOVED | The reason code is kept as the end reason. |

Changes to: **held request**

| Operation | Action | From | To | Condition |
|---|---|---|---|---|
| [sendToConsultationPoint](#op-sendtoconsultationpoint) |  | no live ticket, WAITING at another point, CALLED at another point | held: AWAITING_TRIAGE, AWAITING_VITALS or AWAITING_PAYMENT | The patient is not eligible yet (answer 202). A ticket at another point stays as it is. The request replaces the patient's earlier held requests. When the reason clears the patient is queued at the requested point, or moved there by a request from staff; the request is closed instead when it can no longer be queued (see the description) or when the hospital's hold period has passed. |
| [sendToConsultationPoint](#op-sendtoconsultationpoint) |  | held for the patient, at any point | closed: queued, or no longer needed | Done in the same change that stores the new held request or places the ticket, and written to the audit record. Never done when the request is refused. |

Changes to: **visit (encounter)**

| Operation | Action | From | To | Condition |
|---|---|---|---|---|
| [actOnConsultationTicket](#op-actonconsultationticket) | `START` | the visit already on the ticket, if still open, the patient's visit that is planned or in progress and was used within the reuse period, no such visit | ACTIVE and linked to the ticket | Done before the ticket changes, with the caller's own permissions; skipped when the caller may not open visits. A new visit gets an identifier derived from the ticket, so a repeated START continues the same visit. If the ticket change is then refused, the opened visit stays. |

Changes to: **visit (encounter) stage**

| Operation | Action | From | To | Condition |
|---|---|---|---|---|
| [provisionEncounter](#op-provisionencounter) |  | no visit with this identifier | PLANNED | The new visit starts at revision 0. |

Changes to: **note status**

| Operation | Action | From | To | Condition |
|---|---|---|---|---|
| [sendEncounterNoteCommand](#op-sendencounternotecommand) | `note.create_draft` | no note with this identifier | DRAFT | The visit must be ACTIVE. The caller becomes the note's author. |
| [sendEncounterNoteCommand](#op-sendencounternotecommand) | `note.title_draft` | DRAFT | unchanged | Author only. |
| [sendEncounterNoteCommand](#op-sendencounternotecommand) | `note.set_section` | DRAFT | unchanged | Author only. Sets or replaces one section. |
| [sendEncounterNoteCommand](#op-sendencounternotecommand) | `note.mark_confidential` | DRAFT | unchanged | Author only. |

Changes to: **visit (encounter) revision**

| Operation | Action | From | To | Condition |
|---|---|---|---|---|
| [sendEncounterNoteCommand](#op-sendencounternotecommand) |  | expectedRevision | expectedRevision + 1 | Every accepted step. |

## Named value types

A type named in a table above is described here once.

<a id="type-attributevalue"></a>

**AttributeValue**: text or whole number or true or false or null. A protected registration value as stored.

<a id="type-commandid"></a>

**CommandId**: same as [Uuid](#type-uuid). Chosen by the screen, once per intended step, and sent again unchanged when the same step is retried.

<a id="type-digest"></a>

**Digest**: text, pattern `^[0-9a-f]{64}$`. The fingerprint of the audit entry this request produced.

<a id="type-encounterexpectedrevision"></a>

**EncounterExpectedRevision**: whole number, 0 to 999999999999999999. The visit revision the screen last read (from the summary or from the previous receipt).

<a id="type-encounterstage"></a>

**EncounterStage**: one of `PLANNED`, `ACTIVE`, `DISCHARGE_PLANNED`, `DISCHARGED`. PLANNED: created, not yet started. ACTIVE: the patient is being seen; notes can be written. DISCHARGE_PLANNED and DISCHARGED belong to later steps outside this contract.

<a id="type-heldreason"></a>

**HeldReason**: one of `AWAITING_TRIAGE`, `AWAITING_VITALS`, `AWAITING_PAYMENT`. Why a patient is not yet in the doctor's queue. AWAITING_TRIAGE: no triage case yet (or it could not be read). AWAITING_VITALS: the triage assessment is not signed. AWAITING_PAYMENT: payment is not cleared.

<a id="type-notestatus"></a>

**NoteStatus**: one of `DRAFT`, `REVIEW`, `READY`, `SIGNED`, `AMENDED`, `ENTERED_IN_ERROR`. A note saved from the consultation screen is a DRAFT. The other values belong to review, signing and correction, outside this contract.

<a id="type-paymentstate"></a>

**PaymentState**: text, pattern `^[A-Z_]{2,40}$`. The payment state as recorded or as read from billing. Values in use: PAID, INSURED, CREDIT, EXEMPT, NOT_REQUIRED, NO_ACCOUNT, NO_CHARGE, UNPAID, PARTIAL, DISPUTED, UNVERIFIED_ELECTRONIC, FEE_NOT_CONFIGURED, PAY_LATER (an emergency deferral recorded at reception, cleared), TO_BE_PAID (billing did not answer and the hospital lets the patient go on, cleared, the fee is still owed), UNAVAILABLE (billing could not be asked), POLICY_NOT_CONFIGURED (the hospital has not set which states allow a call) and EMERGENCY_BYPASS (an emergency, never held for payment). Which states count as cleared is a hospital setting. UNVERIFIED_ELECTRONIC is cleared when billing answers so (billing setting consultation_accepts_unverified_transfer).

<a id="type-pointstaffrole"></a>

**PointStaffRole**: one of `DOCTOR`, `NURSE`, `TRIAGE_OFFICER`.

<a id="type-queueaction"></a>

**QueueAction**: one of `CALL`, `NO_ANSWER`, `START`, `COMPLETE`, `REMOVE`, `PAUSE`, `RESUME`, `SENT_IN`, `TAKE_OVER`, `RETURN`, `SEND_TO`. CALL: call the patient (again). NO_ANSWER: the patient did not come; back to waiting. START: the consultation begins. COMPLETE: the consultation is finished. REMOVE: take the ticket out of the queue, with a reason. PAUSE and RESUME (V513) belong to the receiving clinician like START and COMPLETE: PAUSE sets a consultation in progress aside with a required reason (the ticket stays IN_CONSULTATION), RESUME clears the pause. SENT_IN (V750) is reception's mark that a CALLED patient has gone into the room: it needs `triage:queue` (or a receiving clinician at the point), is allowed once per call, keeps the ticket CALLED and stamps sentInAt; a new CALL or NO_ANSWER clears the mark. Only START opens the consultation. COMPLETE, PAUSE, RESUME, REMOVE and SEND_TO on a consultation in progress belong to the clinician who started it, whatever their point is now; a colleague is answered started_by_colleague (409). TAKE_OVER (V1238) gives a colleague's consultation to the caller, any receiving clinician, with a required reason. SEND_TO finishes the consultation and queues the patient at pointId for the same triage case and visit, without a new arrival or fee. RETURN puts the patient of a finished consultation back in the queue of the same point (see /triage/consultation-queue/returns), or marks a paused patient as back.

<a id="type-queueentrystate"></a>

**QueueEntryState**: one of `WAITING`, `CALLED`, `IN_CONSULTATION`, `COMPLETED`, `REMOVED`. Where a consultation ticket stands. WAITING, CALLED and IN_CONSULTATION are live; COMPLETED and REMOVED are ended.

<a id="type-rationale"></a>

**Rationale**: text, at most 500 characters. The recorded reason for a step, where one is asked for.

<a id="type-triageexpectedrevision"></a>

**TriageExpectedRevision**: whole number, 1 to 2147483647. The case revision the screen last read.

<a id="type-triagestage"></a>

**TriageStage**: one of `ARRIVED`, `WAITING`, `CALLED`, `ASSESSING`, `ASSESSED`, `PRIORITIZED`, `ASSIGNED`, `HANDED_OVER`, `CLOSED`. Where a triage case stands. ARRIVED: arrival recorded. WAITING: in a triage station's queue. CALLED: called by the nurse. ASSESSING: being assessed. ASSESSED: assessment signed. PRIORITIZED, ASSIGNED, HANDED_OVER and CLOSED belong to later steps outside this contract.

<a id="type-uuid"></a>

**Uuid**: text (uuid), pattern `^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`. A UUID in lowercase.

<a id="index-of-refusal-codes"></a>

## Index of refusal codes

Every code a refusal can carry, with the HTTP status and the operations that can answer it. The meaning of a code in one operation is in that operation's table of refusals. A 405 row names the operations whose path answers it when the path is called with another method.

| Code | HTTP status | Answered by |
|---|---|---|
| `already_consulted` | 409 | [sendToConsultationPoint](#op-sendtoconsultationpoint) |
| `authentication_required` | 401 | [recordTriageArrival](#op-recordtriagearrival), [sendTriageCommand](#op-sendtriagecommand), [readTriageHandoff](#op-readtriagehandoff), [readTriageAssessment](#op-readtriageassessment), [listTriageQueue](#op-listtriagequeue), [listConsultationPoints](#op-listconsultationpoints), [sendToConsultationPoint](#op-sendtoconsultationpoint), [listConsultationQueue](#op-listconsultationqueue), [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket), [readTriageForTicket](#op-readtriageforticket), [readPatientForTicket](#op-readpatientforticket), [listReceptionQueue](#op-listreceptionqueue), [actOnReceptionQueueTicket](#op-actonreceptionqueueticket), [provisionEncounter](#op-provisionencounter), [sendEncounterNoteCommand](#op-sendencounternotecommand), [readEncounterSummary](#op-readencountersummary), [listEncounterNotes](#op-listencounternotes), [readEncounterNote](#op-readencounternote) |
| `command_id_reused` | 409 | [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket), [actOnReceptionQueueTicket](#op-actonreceptionqueueticket) |
| `conflict` | 409 | [sendToConsultationPoint](#op-sendtoconsultationpoint), [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket), [readTriageForTicket](#op-readtriageforticket), [actOnReceptionQueueTicket](#op-actonreceptionqueueticket) |
| `constraint_violation` | 422 | [sendToConsultationPoint](#op-sendtoconsultationpoint), [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket), [readTriageForTicket](#op-readtriageforticket), [actOnReceptionQueueTicket](#op-actonreceptionqueueticket) |
| `consultation_fee_not_configured` | 409 | [sendTriageCommand](#op-sendtriagecommand) |
| `first_look_required` | 409 | [sendTriageCommand](#op-sendtriagecommand) |
| `forbidden` | 403 | [listConsultationPoints](#op-listconsultationpoints), [sendToConsultationPoint](#op-sendtoconsultationpoint), [listConsultationQueue](#op-listconsultationqueue), [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket), [readTriageForTicket](#op-readtriageforticket), [listReceptionQueue](#op-listreceptionqueue), [actOnReceptionQueueTicket](#op-actonreceptionqueueticket) |
| `in_consultation` | 409 | [sendToConsultationPoint](#op-sendtoconsultationpoint), [returnToConsultation](#op-returntoconsultation) |
| `invalid_request` | 400 | [recordTriageArrival](#op-recordtriagearrival), [sendTriageCommand](#op-sendtriagecommand), [readTriageHandoff](#op-readtriagehandoff), [readTriageAssessment](#op-readtriageassessment), [listTriageQueue](#op-listtriagequeue), [listConsultationPoints](#op-listconsultationpoints), [sendToConsultationPoint](#op-sendtoconsultationpoint), [listConsultationQueue](#op-listconsultationqueue), [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket), [readTriageForTicket](#op-readtriageforticket), [readPatientForTicket](#op-readpatientforticket), [listReceptionQueue](#op-listreceptionqueue), [actOnReceptionQueueTicket](#op-actonreceptionqueueticket), [provisionEncounter](#op-provisionencounter), [sendEncounterNoteCommand](#op-sendencounternotecommand), [readEncounterSummary](#op-readencountersummary), [listEncounterNotes](#op-listencounternotes), [readEncounterNote](#op-readencounternote) |
| `invalid_request` | 405 | [recordTriageArrival](#op-recordtriagearrival), [sendTriageCommand](#op-sendtriagecommand), [readTriageHandoff](#op-readtriagehandoff), [readTriageAssessment](#op-readtriageassessment), [sendEncounterNoteCommand](#op-sendencounternotecommand), [readEncounterSummary](#op-readencountersummary), [listEncounterNotes](#op-listencounternotes), [readEncounterNote](#op-readencounternote) |
| `invalid_request` | 406 | [recordTriageArrival](#op-recordtriagearrival), [sendTriageCommand](#op-sendtriagecommand), [readTriageHandoff](#op-readtriagehandoff), [readTriageAssessment](#op-readtriageassessment), [sendEncounterNoteCommand](#op-sendencounternotecommand), [readEncounterSummary](#op-readencountersummary), [listEncounterNotes](#op-listencounternotes), [readEncounterNote](#op-readencounternote) |
| `invalid_request` | 413 | [recordTriageArrival](#op-recordtriagearrival), [sendTriageCommand](#op-sendtriagecommand), [sendToConsultationPoint](#op-sendtoconsultationpoint), [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket), [actOnReceptionQueueTicket](#op-actonreceptionqueueticket), [sendEncounterNoteCommand](#op-sendencounternotecommand) |
| `invalid_request` | 415 | [recordTriageArrival](#op-recordtriagearrival), [sendTriageCommand](#op-sendtriagecommand), [sendEncounterNoteCommand](#op-sendencounternotecommand) |
| `invalid_request` | 422 | [recordTriageArrival](#op-recordtriagearrival), [sendTriageCommand](#op-sendtriagecommand), [sendToConsultationPoint](#op-sendtoconsultationpoint), [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket), [readTriageForTicket](#op-readtriageforticket), [actOnReceptionQueueTicket](#op-actonreceptionqueueticket), [sendEncounterNoteCommand](#op-sendencounternotecommand), [listEncounterNotes](#op-listencounternotes) |
| `lock_timeout` | 503 | [listConsultationPoints](#op-listconsultationpoints), [sendToConsultationPoint](#op-sendtoconsultationpoint), [listConsultationQueue](#op-listconsultationqueue), [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket), [readTriageForTicket](#op-readtriageforticket), [listReceptionQueue](#op-listreceptionqueue), [actOnReceptionQueueTicket](#op-actonreceptionqueueticket) |
| `method_not_allowed` | 405 | [listTriageQueue](#op-listtriagequeue), [listConsultationPoints](#op-listconsultationpoints), [sendToConsultationPoint](#op-sendtoconsultationpoint), [listConsultationQueue](#op-listconsultationqueue), [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket), [readTriageForTicket](#op-readtriageforticket), [readPatientForTicket](#op-readpatientforticket), [listReceptionQueue](#op-listreceptionqueue), [actOnReceptionQueueTicket](#op-actonreceptionqueueticket), [provisionEncounter](#op-provisionencounter) |
| `not_found` | 404 | [recordTriageArrival](#op-recordtriagearrival), [sendTriageCommand](#op-sendtriagecommand), [readTriageHandoff](#op-readtriagehandoff), [readTriageAssessment](#op-readtriageassessment), [listTriageQueue](#op-listtriagequeue), [sendToConsultationPoint](#op-sendtoconsultationpoint), [listConsultationQueue](#op-listconsultationqueue), [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket), [readTriageForTicket](#op-readtriageforticket), [readPatientForTicket](#op-readpatientforticket), [listReceptionQueue](#op-listreceptionqueue), [actOnReceptionQueueTicket](#op-actonreceptionqueueticket), [provisionEncounter](#op-provisionencounter), [sendEncounterNoteCommand](#op-sendencounternotecommand), [readEncounterSummary](#op-readencountersummary), [listEncounterNotes](#op-listencounternotes), [readEncounterNote](#op-readencounternote) |
| `patient_deceased` | 409 | [provisionEncounter](#op-provisionencounter) |
| `patient_merged` | 409 | [provisionEncounter](#op-provisionencounter) |
| `payment_clearance_unavailable` | 409 | [sendTriageCommand](#op-sendtriagecommand) |
| `payment_not_cleared` | 409 | [sendTriageCommand](#op-sendtriagecommand) |
| `payment_policy_not_configured` | 409 | [sendTriageCommand](#op-sendtriagecommand) |
| `permission_denied` | 403 | [listConsultationPoints](#op-listconsultationpoints), [sendToConsultationPoint](#op-sendtoconsultationpoint), [listConsultationQueue](#op-listconsultationqueue), [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket), [readTriageForTicket](#op-readtriageforticket), [readPatientForTicket](#op-readpatientforticket), [listReceptionQueue](#op-listreceptionqueue), [actOnReceptionQueueTicket](#op-actonreceptionqueueticket) |
| `point_inactive` | 409 | [sendToConsultationPoint](#op-sendtoconsultationpoint), [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket) |
| `serialization_conflict` | 409 | [sendToConsultationPoint](#op-sendtoconsultationpoint), [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket), [readTriageForTicket](#op-readtriageforticket), [actOnReceptionQueueTicket](#op-actonreceptionqueueticket) |
| `service_unavailable` | 503 | [recordTriageArrival](#op-recordtriagearrival), [sendTriageCommand](#op-sendtriagecommand), [readTriageHandoff](#op-readtriagehandoff), [readTriageAssessment](#op-readtriageassessment), [listTriageQueue](#op-listtriagequeue), [listConsultationPoints](#op-listconsultationpoints), [sendToConsultationPoint](#op-sendtoconsultationpoint), [listConsultationQueue](#op-listconsultationqueue), [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket), [readTriageForTicket](#op-readtriageforticket), [readPatientForTicket](#op-readpatientforticket), [listReceptionQueue](#op-listreceptionqueue), [actOnReceptionQueueTicket](#op-actonreceptionqueueticket), [sendEncounterNoteCommand](#op-sendencounternotecommand), [readEncounterSummary](#op-readencountersummary), [listEncounterNotes](#op-listencounternotes), [readEncounterNote](#op-readencounternote) |
| `signing_authority_missing` | 409 | [sendEncounterNoteCommand](#op-sendencounternotecommand) |
| `stale_revision` | 409 | [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket), [actOnReceptionQueueTicket](#op-actonreceptionqueueticket) |
| `stale_revision` | 412 | [sendTriageCommand](#op-sendtriagecommand) |
| `started_by_colleague` | 409 | [actOnConsultationTicket](#op-actonconsultationticket) |
| `state_conflict` | 409 | [recordTriageArrival](#op-recordtriagearrival), [sendTriageCommand](#op-sendtriagecommand), [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket), [actOnReceptionQueueTicket](#op-actonreceptionqueueticket), [provisionEncounter](#op-provisionencounter), [sendEncounterNoteCommand](#op-sendencounternotecommand), [readEncounterSummary](#op-readencountersummary), [listEncounterNotes](#op-listencounternotes), [readEncounterNote](#op-readencounternote) |
| `unavailable` | 503 | [listConsultationPoints](#op-listconsultationpoints), [sendToConsultationPoint](#op-sendtoconsultationpoint), [listConsultationQueue](#op-listconsultationqueue), [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket), [readTriageForTicket](#op-readtriageforticket), [listReceptionQueue](#op-listreceptionqueue), [actOnReceptionQueueTicket](#op-actonreceptionqueueticket), [provisionEncounter](#op-provisionencounter) |
| `unsupported_media_type` | 415 | [sendToConsultationPoint](#op-sendtoconsultationpoint), [returnToConsultation](#op-returntoconsultation), [actOnConsultationTicket](#op-actonconsultationticket), [actOnReceptionQueueTicket](#op-actonreceptionqueueticket) |

## Marks

- `x-status: planned-first-delivery`: Agreed but not yet implemented. A service that already implements the element conforms; a service that does not yet implement it also conforms. No element carries this mark in version 1.1.0.

## Changes by version

### Version 1.10.0

Additive: the doctor's queue and the caller's own consultations say in standardPriorities that the priorities shown are the published standard levels, which the hospital has not confirmed yet; no member and no problem code was removed.

### Version 1.9.0

Additive: when the consent check gives no answer, the triage board (listTriageQueue) and the doctor's queue say in consentUnanswered how many patients are missing for that reason, so an outage never looks like an empty list. It is a number only: no patient is named, and a refusal of consent is not reported as one. Consent is applied as before; no member and no problem code was removed.

### Version 1.8.0

Additive: the action OBSERVATION_SET records a whole set of vital signs in one step (one revision, one receipt); when one reading is refused, none is recorded. OBSERVATION_RECORD stays; no member and no problem code was removed.

### Version 1.7.0

Additive: every TriageQueueItem carries visitReason, what the patient came for as one short line, and the views AWAITING_ASSIGNMENT and AWAITING_PRIORITY carry standing, the answer of readTriageHandoff for each case, so a list of 30 patients is one read and not one read for each patient. The right (triage:read) and the check of access to each patient are those of the single reads; no member and no problem code was removed.

### Version 1.6.0

Additive: every ConsultationQueueEntry carries recordNumber, the hospital patient number on the patient's card; no member and no problem code was removed.

### Version 1.5.0

Additive: every TriageQueueItem carries signedAt, the time the triage assessment was signed (null while it is not signed), so a list of signed patients shows the time of triage and not the time of arrival; no member and no problem code was removed.

### Version 1.4.0

Additive: the front desk's queue (GET /triage/reception-queue and POST /triage/reception-queue/{entryId}) lets reception call, call again, record no answer, mark gone in and remove a ticket with consultation:arrival, without triage:read, triage:queue or triage:receive. Its rows carry the ticket number, point, state, call facts and payment state only. no member and no problem code was removed.

### Version 1.3.0

Additive: the ticket actions PAUSE, RESUME (V513) and SENT_IN (V750) are stated with their permissions and state changes, and every queue row now always carries pausedReason, pausedAt and sentInAt (null when not set). The front-desk arrivals list was moved to the reception arrivals contract (medicuria-m03-arrival-identify-v1.yaml), where its handler is described; no member and no problem code was removed.

### Version 1.2.0

Each ticket in the doctor's queue can carry the reason for the visit and the time triage signed the assessment. The change is additive: no member and no problem code was removed.

Added:

- Every ConsultationQueueEntry carries `reasonForVisit` (the complaint the nurse wrote at triage, else the triage case's arrival reason, as one line, at most 200 characters) and `triagedAt` (when the assessment was signed). Both are copied onto the ticket when triage sends the patient and are null for a ticket queued without triage; a client written for 1.1.0 can ignore them.

### Version 1.1.0

The elements that 1.0.0 marked as planned are implemented and are now described as the service behaves. The change is additive: no member and no problem code was removed.

Added:

- Signing a triage assessment (ASSESSMENT_ATTEST) may name a consultation point in `reference`; the answer carries `handoff`. The request to send is recorded together with the signature: both, or neither.
- Sending a patient to a consultation point answers `moved` and `pointId` (the point the patient is expected at) on every answer, and can answer 409 `in_consultation` or 409 `already_consulted`.
- The doctor's queue can be asked for `scope=mine-in-consultation`; every ticket carries `startedBy`.
- An action on a ticket may carry `commandId`; its answer always carries `encounterId` and `replay`, and can answer 409 `command_id_reused`. START opens the visit the consultation is written in.
- GET /triage/patients/{patientId}/cases/{caseId}/handoff reads again where a triage case's patient stands for the doctor's queue, and GET /triage/patients/{patientId}/cases/{caseId}/assessment reads what was recorded on the case. Both need `triage:read` and change nothing.

Behaviour changes:

- START and COMPLETE on a ticket now need the permission `triage:receive` and assignment to the ticket's consultation point. Before, `triage:queue` alone was enough. A caller without them is answered 403 `permission_denied`. CALL, NO_ANSWER and REMOVE keep their rule.
- A patient now has one live ticket in a facility, not one per consultation point. When staff send a waiting or called patient to another point, the ticket there is closed and a new one is opened at the requested point; the patient's own check-in scan moves nobody and is answered with the ticket the patient has; a patient in consultation is not moved (409 `in_consultation`); a triage case whose ticket was completed is not queued a second time (409 `already_consulted`). When the change was installed, a patient who was live at several points kept one ticket and the others were closed. A patient has one held request at a time: a new one replaces the earlier ones, and a held request that has not become eligible within the hospital's hold period (24 hours unless the hospital set another) is closed.

Corrected against the planned description of 1.0.0:

- `moved` and `replay` are always present (1.0.0: optional).
- `encounterId` on the answer to a ticket action is always present and may be null (1.0.0: present after START, never null).
- A move opens a new ticket with a new `entryId`; the earlier ticket becomes REMOVED (1.0.0: the same ticket moves).
- `handoff` on a repeated signing request reports where the patient is at that moment (1.0.0: the first answer); it can be absent.
- `handoff.pointId` for QUEUED is the point of the patient's live ticket, which is not always the point asked for.

### Version 1.0.0

First version, written before the code of the first delivery. New elements were marked `x-status: planned-first-delivery`.
