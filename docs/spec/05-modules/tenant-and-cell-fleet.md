# Tenant and cell fleet

**State on 24 December 2026:** built; not accepted. All modules: [module table](README.md).

## What it is for

Installs, upgrades and moves Medicuria installations, and holds the deployment manager (installer).

## Who uses it

- The people who install Medicuria, the IT administrator and the hospital director. One hospital rarely needs these pages.
- Jobs with its pages in their menu: Hospital director, IT administrator.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Medicuria is installed once for each hospital, on its own server.
- An installation is prepared, checked and switched on.
- A release goes out in steps and can be stopped.
- A move freezes and closes the old place before the new one opens. There is never more than one active place.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Tenant and cell fleet | `/workforce/fleet/tenant-and-cell-fleet` | Tenant, placement, tier, capacity, version and lifecycle | Open cell |
| Tenant provisioning | `/workforce/fleet/tenant-provisioning` | Identity, region, tier, services, quotas, residency constraints and owner | Submit provisioning plan |
| Cell qualification | `/workforce/fleet/cell-qualification` | Isolation, dependencies, capacity, identity continuity, backup and test evidence | Approve cell activation |
| Fleet release rollout | `/workforce/fleet/fleet-release-rollout` | Artifact version, canaries, migration compatibility, health gates and rollout status | Start approved staged release |
| Cell migration and routing | `/workforce/fleet/cell-migration-and-routing` | Copy, catchup, freeze, fencing, verify, switch, observe and retirement evidence | Advance permitted migration step |
| System settings | `/workforce/fleet/configuration` | filters, records, actions | Open record |

## Settings

This module has no setting of its own.

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: cell-lifecycle-core. Contract: 1 file, 40 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (19, in the database of cell-lifecycle-core, schema `medicuria_fleet`, `public`): every table.
- Sends: own outbox, only counted by analytics-feed.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Installation and release steps are in [backup, release and going back](../../workflows/24-backup-release-and-going-back.md).
- Health comes from reliability (M40).

## Not built or not proven

- Installing on an empty hospital server is not proven.
- Managing several sites has been tested with invented sites only.
- None of the 43 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M39 |
| File stem | tenant-and-cell-fleet |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m39-fleet-v1.yaml` |
| Screens | M39-S01, M39-S02, M39-S03, M39-S04, M39-S05, M39-S06 |
| Requirement IDs (`registers/acceptance/specifications/tenant-and-cell-fleet.json`) | M39-SPEC-LIFECYCLE, M39-UX-PERSONAS, M39-UX-WORKFLOW, M39-S01-FIELDS, M39-S01-ACTION, M39-S02-FIELDS, M39-S02-ACTION, M39-S03-FIELDS, M39-S03-ACTION, M39-S04-FIELDS, M39-S04-ACTION, M39-S05-FIELDS, M39-S05-ACTION, M39-S06-FIELDS, M39-S06-ACTION, M39-UX01, M39-UX02, M39-UX03, M39-UX04, M39-UX05, M39-UX06, M39-UX07, M39-UX08, M39-UX09, M39-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-T18 |
| Other acceptance items (`registers/acceptance/modules/tenant-and-cell-fleet.json`) | M39-LIFECYCLE, M39-GATE-FUNCTIONAL, M39-GATE-API, M39-GATE-DATABASE, M39-GATE-WEB, M39-GATE-NATIVE, M39-GATE-SECURITY, M39-GATE-RELIABILITY, M39-GATE-INTEGRATION, M39-GATE-REPORTS, M39-GATE-OPERATIONS, M39-GATE-CLINICAL |
