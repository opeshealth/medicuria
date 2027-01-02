# Mortuary

**Stage: 2 Built.** The mortuary attendant can receive a body, record who it is and where it lies, record each move, and hand it to the family after the release was checked and authorised.
**Next step to the following stage:** send the storage fee to the cashier's bill, then follow one invented body from intake to handover on the demo.
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** after the first week. Until then a death is written in the paper mortuary register.

Step by step: [workflow page](../../workflows/13-death-and-mortuary.md). All modules: [module table](README.md).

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
- The intake keeps the date and the time the body came, and the date, time and cause of death as the death paper gives them. These three are optional: a body can arrive before its paper. A death is never after the day the body came.
- The register shows the bodies still here first, so that one is never pushed off the list by those already released. It is read again every 30 seconds, but never while something is typed.
- Every move is recorded and confirmed. By default the attendant who recorded it may confirm it; `custody_move_second_person` asks for another person.
- Identification keeps the name and what proves it. A release names one body that was identified; a body nobody could identify leaves with a written reason. The database checks this too.
- A release is asked for, its documents are checked, then it is authorised by another person than who asked or checked (`body_release_needs_second_person`, on). Switching this off takes a reason and a second person.
- Every release step asks that the death paper and the identity papers of the reception and of the identification are still valid that day. This check stays. When one has expired or was taken back, the page says so and says what to do: ask the office that issued it, record the paper again under Authority evidence, and let another person issue it.
- The legal release and the release authorization are also asked for again at the authorization and at the handover. An expired one can be issued again by two people while the body is here, only as a repeat of the first: same case, person, step, case version, reference and recipient.
- When nobody else may authorise a release, the hospital director does (`release_by_director`, on). The release says so.
- The family or the undertaker signs at handover. A body reported to the police, or whose written cause of death is unknown or violent, leaves only with the police or court clearance written on the release (`police_clearance_before_release`, on). This is asked at the request, the authorisation and the handover. A clearance that comes later is written on a new release. Switching this off takes a reason and a second person.
- The storage fee is a setting (`daily_storage_fee`). The release shows the days and the amount owed.
- Printed here: the record of each intake, move, release and handover, and the registers. The older custody and release record prints as a sample only.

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

9 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `cold_places` | Cold places in the mortuary (an intake is refused when all are taken) | `6` | on a page |
| `custody_move_second_person` | A body move is confirmed by another person (1 = yes, 0 = no: the attendant who recorded the move may confirm it) | `0` | on a page |
| `daily_storage_fee` | Daily storage fee (hospital currency), stamped on a release | `5000` | on a page |
| `body_release_needs_second_person` | The release of a body is authorised by another person than the one who asked for it or checked the documents (1 = yes, 0 = no) | `1` | on a page |
| `police_clearance_before_release` | A body of a police case leaves only with the police or court clearance written on its release (1 = yes, 0 = no) | `1` | on a page |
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
- The death comes from M04. Billing (M19) charges one mortuary admission for a death that the ward sent to the mortuary, or for a body recorded in the older case file.
- The release paper prints on the letterhead (M31).

## Done when

- [ ] A death signed on the ward is seen by the mortuary, and the attendant records the intake with place and belongings, without help.
- [ ] When every cold place is taken, the next intake is refused and the page says why.
- [ ] A body without a recorded identity cannot be released, unless the written reason is given.
- [ ] The person who asked for a release is refused when they try to authorise it. Another person authorises it.
- [ ] The storage fee shown on the release is on the cashier's bill, and the receipt is on the release.
- [ ] A police case leaves only with the clearance written on the release.
- [ ] The handover is signed and printed with the right name, reference, recipient and belongings. The same body cannot leave twice.
- [ ] A receptionist who opens the register is refused. The same work is done once in French.

## Not built or not proven

- The hospital must enter its cold places and confirm the storage fee (a starting value is set).
- Launch test repair of 28 December 2026 (MO1), written and not yet checked on the demo: date received, date, time and cause of death on the intake (contract, service and web form; no table changed). The staff phone app does not ask them yet.
- A patient who dies in the hospital reaches the intake from the ward's signed death. The intake form itself cannot yet pick a patient of the hospital by hand, and the day and time of death are not copied from the ward's record.
- **The daily storage fee does not reach the bill by itself.** The cashier must add it, and the release does not check that it is paid. The receipt number is optional.
- **A body recorded in the staff phone app goes into the older case file, not into the register of the web pages.** The web pages show it to read only. Use the web pages for the whole path.
- A body received on the web pages from outside the hospital is not charged by itself.
- The stop for a police case without a clearance (V1995) is written and not yet checked with a real database or on the demo. The program knows a police case by the police notice, or by words in the written cause of death (English and French). When no cause is written and nobody pressed "Police notified", the body is not stopped: the person who authorises must still look. The older case file (phone app) has no police field.
- Whether the death certificate uses the general template rules of M31 or its own is still an open decision.
- Written on 2 January 2027 and not yet checked on the demo: the order of the register, its refresh, the words for an expired paper, and issuing the identification, the legal release and the release authorization again after the case has moved on (before, such a body could never leave).
- Automatic tests on GitHub use fictional data; they are not hospital approval.

## In the code

| Item | Values |
|---|---|
| Module ID | M27 |
| File stem | mortuary |
| Contracts (`contracts/openapi/`) | `medicuria-m27-mortuary-registers-v1.yaml`, `medicuria-m27-mortuary-v1.yaml`, `medicuria-operations-evidence-issuance-v1.json` |
