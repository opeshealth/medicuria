# Offline synchronization

**Stage: 1 Written.** IT can register a phone, see waiting changes and decide conflicts; but a change sent through this module stays "Received, not yet confirmed as saved", because no department's service confirms it.

**Next step to the following stage:** make one owning service, for example nursing, record such a change and confirm it (`/commands/{id}/domain-confirmation`), and try it from a real phone.

**Needed on the first days of the hospital (reception, cashier, triage, doctor):** no. When the system is down, staff write on the printed paper sheets.

Step by step: [offline work and phones](../../workflows/22-offline-and-phones.md).

## What it is for

Lets work go on when the internet or the server cannot be reached, then brings the entries together with visible conflicts. Staff use it on phones; the IT administrator solves problems, and the hospital director reads.

## How the work goes

- **Internet lost:** the hospital's server is on site, so work goes on.
- **Server lost, on a computer:** nothing is kept on the computer. Staff write on paper sheets and enter them later.
- **Server lost, on a staff phone:** there are two separate ways.
  1. The daily pages of the app keep only certain steps on the phone and send them later straight to the department's service, once each, under the name of their author. The vital signs form is **not** kept: it must be sent again while it is open. An entry older than 3 days is not sent by itself.
  2. The page **Offline synchronization** of the app uses this module: a registered phone, a locked waiting list, and changes checked against the current version.
- Two different versions become a conflict that a person solves. Nothing is silently overwritten.
- A phone session has a time limit. A lost phone is revoked and its waiting list is erased when it next connects.

## Screens

| Screen | Address |
|---|---|
| Status and phones | `/workforce/offline/offline-synchronization-status` |
| Waiting changes | `/workforce/offline/pending-changes-queue` |
| Conflicts | `/workforce/offline/synchronization-conflict-review` |
| Change of owner of a record | `/workforce/offline/ownership-transfer-review` |
| History | `/workforce/offline/reconciliation-history` |
| Connection and interruptions | `/workforce/workspace/connectivity-and-service-interruption` |

## Settings

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `conflict_reasons` | Reasons for a conflict decision | `[{"code": "CLINICAL_REVIEW", "en": "Clinical review", "fr...` | on a page |
| `device_second_person_required` | A second person confirms a new device (1 = yes, 0 = no) | `1` | on a page |
| `device_session_minutes` | Longest time a device works without the server, in minutes (also suggested when it is registered) | `480` | on a page |
| `device_stale_minutes` | Minutes without contact before a device is shown as stale | `60` | on a page |
| `entry_second_person_required` | A second person confirms offline entries and settles conflicts (1 = yes, 0 = no) | `1` | on a page |
| `mobile.outsideUpdates` | Phone apps fetch new versions from the app builder's servers abroad | off | at installation |
| `mobile.pausedForm.ttlHours` | Hours a paused form is kept on a staff phone before it is erased | `12` | at installation |
| `move_second_person_required` | A second person approves moving a record to another site (1 = yes, 0 = no) | `1` | on a page |
| `rules_second_person_required` | A second person approves the rules for offline work (1 = yes, 0 = no) | `1` | on a page |
| `web.staffAppDownload` | Address of the staff app offered on the sign-in page | a download address, given at installation | at installation |
| `m38.secondJobs` | Jobs that may be the second person for offline work | `BY_RIGHT` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: offline-sync-core. Contract: 39 operations. Phone part: `packages/offline-device-sdk` and `apps/workforce-mobile`.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (13, in the database of offline-sync-core, schema `medicuria_offline`): every table.
- Sends: own outbox, only counted by analytics-feed.
- Receives: entries sent by the phone apps.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- The paper sheets are in **Print lists**, `/workforce/print-lists`.

## Not built or not proven

- Confirmation by the departments' services. Until then, no change sent through this module is in a patient's record.
- Saving in the web pages without the server.
- Work without a connection, from start to end, on a real phone.
- Automatic tests use invented data; they are not hospital approval.

## Done when

- [ ] A nurse with a registered phone loses the network, makes an entry, and sees it as waiting, not as saved.
- [ ] When the network is back, the entry is in the patient's record once, with the nurse's name and the real time.
- [ ] Two people change the same record; the conflict is shown and another person decides it.
- [ ] IT revokes a phone: it can send nothing more and its waiting list is erased.
- [ ] A second person on the same phone cannot see or send the first person's entries.
- [ ] The paper sheets are printed, filled in during an exercise and entered afterwards.
- [ ] French is correct, on a phone and on a computer.

## Reference

| Item | Values |
|---|---|
| Module | M38, `offline-synchronization` |
| Contracts (`contracts/openapi/`) | `medicuria-m38-offline-v1.yaml` |

- 28 December 2026 (written, not checked): offline administration: propose contract and register head are head buttons; devices are a list with the row buttons Session and Replace device.
