# Mortuary

**State on 24 December 2026:** built; not accepted. Step by step: [workflow page](../../workflows/13-death-and-mortuary.md). All modules: [module table](README.md).

## What it is for

Receives the deceased, confirms identity, keeps custody and storage records, and releases the body with documented approval.

## Who uses it

- Mortuary attendants. The records office reviews and authorises.
- Jobs with its pages in their menu: Medical records officer, Mortuary attendant.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The ward's signed death opens the case.
- The attendant receives the body, confirms identity and gives a place. If the sex was not recorded, the attendant may enter it from the examination.
- Every move is recorded and confirmed. By default the attendant who recorded it may confirm it; `custody_move_second_person` asks for another person.
- Identification keeps the name and what proves it. A release names one body that was identified; a body nobody could identify leaves with a written reason. The database checks this too.
- A release is checked, then authorised by a person who did not ask for it or check it. This is not a setting.
- Another person than who asked for a release, or checked its documents, authorises it (`body_release_needs_second_person`, on). Switching this off takes a reason and a second person.
- When nobody else may authorise a release, the hospital director does (`release_by_director`, on). The release says so.
- The family or the undertaker signs at handover. Police cases are marked.
- The storage fee is a setting (`daily_storage_fee`).
- Printed here: custody/release record.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Mortuary register | `/workforce/mortuary/mortuary-register` | Decedent ID, received time, storage, identification and release status | Open custody record |
| Mortuary intake | `/workforce/mortuary/mortuary-intake` | Identity evidence, originating unit, authorizing document, belongings and receiving staff | Record intake |
| Storage and custody transfer | `/workforce/mortuary/storage-and-custody-transfer` | Current and destination storage, seals, actors, time and condition | Record custody transfer |
| Decedent release review | `/workforce/mortuary/decedent-release-review` | Authority, recipient evidence, required documents, dual checks and approvals | Authorize release |
| Decedent handover record | `/workforce/mortuary/decedent-handover-record` | Recipient verification, authorization, belongings, witnesses and handover time | Confirm release |

Other pages in the menus: Reports.

## Settings

6 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `cold_places` | Cold places in the mortuary (an intake is refused when all are taken) | `6` | on a page |
| `custody_move_second_person` | A body move is confirmed by another person (1 = yes, 0 = no: the attendant who recorded the move may confirm it) | `0` | on a page |
| `daily_storage_fee` | Daily storage fee (hospital currency), stamped on a release | `5000` | on a page |
| `body_release_needs_second_person` | The release of a body is authorised by another person than the one who asked for it or checked the documents (1 = yes, 0 = no) | `1` | on a page |
| `release_by_director` | When no head doctor may authorise the release of a body, the hospital director does (1 = yes, 0 = no) | `1` | on a page |
| `identity_max_age_seconds` | Seconds an identity check stays valid for a release step | `15` | on a page |
| `m27.evidence.issuers` | Authorities accepted as issuers of mortuary death, identity, custody and release evidence | `[]` | on a page |
| `m27.evidence.maxValidityDays` | Longest validity of issued mortuary death, identity, custody and release evidence (days) | none (the hospital enters it) | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: operations-core. Contract: 3 files, 23 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (13, in the database of operations-core, schema `medicuria_operations`): `mortuary_*`.
- Sends: own outbox, deliberately not counted.
- Receives: death confirmation and identity asked from M04 and M01, where that link is set up.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- The death comes from M04. Fees go to billing (M19).
- The release paper prints on the letterhead (M31).

## Not built or not proven

- The hospital must enter its cold places and confirm the storage fee (a starting value is set).
- Whether the death certificate uses the general template rules of M31 or its own is still an open decision.
- None of the 41 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M27 |
| File stem | mortuary |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m27-mortuary-registers-v1.yaml`, `medicuria-m27-mortuary-v1.yaml`, `medicuria-operations-evidence-issuance-v1.json` |
| Screens | M27-S01, M27-S02, M27-S03, M27-S04, M27-S05 |
| Requirement IDs (`registers/acceptance/specifications/mortuary.json`) | M27-SPEC-LIFECYCLE, M27-UX-PERSONAS, M27-UX-WORKFLOW, M27-S01-FIELDS, M27-S01-ACTION, M27-S02-FIELDS, M27-S02-ACTION, M27-S03-FIELDS, M27-S03-ACTION, M27-S04-FIELDS, M27-S04-ACTION, M27-S05-FIELDS, M27-S05-ACTION, M27-PRINT-P17, M27-UX01, M27-UX02, M27-UX03, M27-UX04, M27-UX05, M27-UX06, M27-UX07, M27-UX08, M27-UX09, M27-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-P17 |
| Other acceptance items (`registers/acceptance/modules/mortuary.json`) | M27-LIFECYCLE, M27-GATE-FUNCTIONAL, M27-GATE-API, M27-GATE-DATABASE, M27-GATE-WEB, M27-GATE-NATIVE, M27-GATE-SECURITY, M27-GATE-RELIABILITY, M27-GATE-INTEGRATION, M27-GATE-REPORTS, M27-GATE-OPERATIONS, M27-GATE-CLINICAL |
