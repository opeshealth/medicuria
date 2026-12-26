# Offline synchronization

**State on 24 December 2026:** built; not accepted. Step by step: [workflow page](../../workflows/22-offline-and-phones.md). All modules: [module table](README.md).

## What it is for

Lets devices and the hospital keep working when the internet or the server cannot be reached, then puts the records together with visible conflicts.

## Who uses it

- All staff on phones and workstations. The IT administrator and hospital director solve problems.
- Jobs with its pages in their menu: Hospital director, IT administrator.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The hospital's server is on site, so work goes on without the internet.
- On a device, an entry waits and is shown as waiting, never as saved on the server.
- When the server is back, entries are sent in order and checked. An entry stays bound to the person who made it.
- Two different versions become a conflict for a person to solve. Clinical data is never silently overwritten.
- A phone session has a time limit and stops when it is reached.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Offline synchronization status | `/workforce/offline/offline-synchronization-status` | Local availability, owner cell, last successful sync, queued items and limits | Inspect pending changes |
| Pending changes queue | `/workforce/offline/pending-changes-queue` | Record, action, local timestamp, idempotency key, status and reason | Open pending change |
| Synchronization conflict review | `/workforce/offline/synchronization-conflict-review` | Local and authoritative versions, ownership epoch, source, differing fields and permitted resolutions | Submit reviewed resolution |
| Ownership transfer review | `/workforce/offline/ownership-transfer-review` | Source, destination, freeze state, positive fencing evidence, epoch and reconciliation | Authorize qualified transfer |
| Reconciliation history | `/workforce/offline/reconciliation-history` | Applied changes, rejected changes, reviewer, evidence and final versions | Inspect reconciled record |
| Connectivity and service interruption | `/workforce/workspace/connectivity-and-service-interruption` | Affected services, local capability, pending work, timestamps and approved downtime procedure | Open available local workflow |

## Settings

6 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `conflict_reasons` | Reasons for a conflict decision | `[{"code": "CLINICAL_REVIEW", "en": "Clinical review", "fr...` | on a page |
| `device_session_minutes` | Longest time a device works without the server, in minutes (also suggested when it is registered) | `480` | on a page |
| `device_stale_minutes` | Minutes without contact before a device is shown as stale | `60` | on a page |
| `mobile.outsideUpdates` | Phone apps fetch new versions from the app builder's servers abroad | off | at installation |
| `mobile.pausedForm.ttlHours` | Hours a paused form is kept on a staff phone before it is erased | `12` | at installation |
| `web.staffAppDownload` | Address of the staff app offered on the sign-in page | a download address, given at installation | at installation |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: offline-sync-core. Contract: 1 file, 36 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (13, in the database of offline-sync-core, schema `medicuria_offline`): every table.
- Sends: own outbox, only counted by analytics-feed.
- Receives: entries sent by the phone apps.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Works with every module that accepts offline entries.
- Blank paper sheets for a full power cut are in M31.
- Leads this path across modules: offline continuity.

## Not built or not proven

- Offline work is not proven from end to end, on any device.
- The phone apps have never been proven on real phones.
- None of the 42 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M38 |
| File stem | offline-synchronization |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m38-offline-v1.yaml` |
| Screens | M38-S01, M38-S02, M38-S03, M38-S04, M38-S05, G-S10 |
| Requirement IDs (`registers/acceptance/specifications/offline-synchronization.json`) | M38-SPEC-LIFECYCLE, M38-UX-PERSONAS, M38-UX-WORKFLOW, M38-S01-FIELDS, M38-S01-ACTION, M38-S02-FIELDS, M38-S02-ACTION, M38-S03-FIELDS, M38-S03-ACTION, M38-S04-FIELDS, M38-S04-ACTION, M38-S05-FIELDS, M38-S05-ACTION, M38-FLOW-W12, M38-SAFETY-H06, M38-UX01, M38-UX02, M38-UX03, M38-UX04, M38-UX05, M38-UX06, M38-UX07, M38-UX08, M38-UX09, M38-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-T15, PLATFORM-W12, PLATFORM-H06 |
| Other acceptance items (`registers/acceptance/modules/offline-synchronization.json`) | M38-LIFECYCLE, M38-GATE-FUNCTIONAL, M38-GATE-API, M38-GATE-DATABASE, M38-GATE-WEB, M38-GATE-NATIVE, M38-GATE-SECURITY, M38-GATE-RELIABILITY, M38-GATE-INTEGRATION, M38-GATE-REPORTS, M38-GATE-OPERATIONS, M38-GATE-CLINICAL |
