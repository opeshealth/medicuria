# Tenant and cell fleet

**State:** Built; not accepted. Checked against the code on 23 December 2026. For many sites; one hospital does not need it. All modules: [module table](README.md).

## Purpose

Installs, upgrades and moves Medicuria installations, and holds the deployment manager (installer).

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Hospital director, IT administrator.
- Users named in the source architecture: Platform operator; release approver.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Tenant and cell fleet | `/workforce/fleet/tenant-and-cell-fleet` | Tenant, placement, tier, capacity, version and lifecycle | Open cell |
| Tenant provisioning | `/workforce/fleet/tenant-provisioning` | Identity, region, tier, services, quotas, residency constraints and owner | Submit provisioning plan |
| Cell qualification | `/workforce/fleet/cell-qualification` | Isolation, dependencies, capacity, identity continuity, backup and test evidence | Approve cell activation |
| Fleet release rollout | `/workforce/fleet/fleet-release-rollout` | Artifact version, canaries, migration compatibility, health gates and rollout status | Start approved staged release |
| Cell migration and routing | `/workforce/fleet/cell-migration-and-routing` | Copy, catchup, freeze, fencing, verify, switch, observe and retirement evidence | Advance permitted migration step |
| System settings | `/workforce/fleet/configuration` | filters, records, actions | Open record |

## Main workflows

- Life cycle: provisioning → qualified → active → draining → fenced → migrated/retired; one authoritative placement.
- Provision, qualify, activate, stage releases and observe; migration freezes and fences before route change.
- Default deployment: one on-premises hospital per installation, many hospitals in total. Multi-cell fleet operation is an option, not the default.
- Release, migration and fencing steps are vendor operator controls, not hospital settings.

## Settings

No setting is registered for this module yet.

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: cell-lifecycle-core. Contract: 1 file, 40 operations, 40 with a described answer.
- Acceptance: 0 of 43 items in `registers/acceptance/modules/tenant-and-cell-fleet.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

- Clean-server offline install test on hold until a 16 GB machine is available.
- The installer records hospital name, country, time zone and languages, but cannot apply other settings yet.

## Open decisions for the owner

None recorded.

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
