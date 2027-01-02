# Tenant and cell fleet

**Stage: 1 Written.** IT can record installations, checks, releases and moves with the hospital director's approval, but these pages install and update nothing; that is done by the scripts on the server.

**Next step to the following stage:** decide whether one hospital needs these pages; if yes, connect the release page to the release script so that it shows the version really running.

**Needed on the first days of the hospital (reception, cashier, triage, doctor):** no.

## What it is for

**One installation serves one hospital, on its own server.** These pages are for an organisation that looks after several separate installations. They keep the register of installations, their versions and their moves. One hospital does not need them for its daily work. The IT administrator and the hospital director have them in their menu.

To install, update or go back, use [operations](../09-operations.md).

## How the work goes

1. An installation is requested and approved. The person who did the real work enters the result.
2. Eight checks are recorded before it may be switched on. The person who completes them is not the one who started them, unless the organisation switched that off. The confirmation that a closed place no longer writes always comes from its own server.
3. A release is approved and followed step by step; a failed or unhealthy step stops it.
4. A move closes the old place before the new one opens, so there is never more than one active place.

## Screens

| Screen | Address |
|---|---|
| Installations | `/workforce/fleet/tenant-and-cell-fleet` |
| New installation | `/workforce/fleet/tenant-provisioning` |
| Checks before switching on | `/workforce/fleet/cell-qualification` |
| Releases | `/workforce/fleet/fleet-release-rollout` |
| Moves | `/workforce/fleet/cell-migration-and-routing` |
| System settings | `/workforce/fleet/configuration` |

## Settings

5 settings. Switching one off takes two people.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `installation_request_needs_second_person` | A new installation is approved by another person than the one who asked (if not, the same person may) | `1` | on a page |
| `installation_check_needs_second_person` | The checks before switching on are closed by another person than the one who opened them (if not, the same person may) | `1` | on a page |
| `installation_config_needs_second_person` | The configuration of an installation is approved by another person than its author (if not, the same person may) | `1` | on a page |
| `release_needs_second_person` | A release is approved by another person than the one who registered it (if not, the same person may) | `1` | on a page |
| `installation_move_needs_second_person` | A move is switched over, or switched back, by another person than its planner (if not, the same person may) | `1` | on a page |

## Connections

- Service: cell-lifecycle-core. Contract: 43 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (19, in the database of cell-lifecycle-core, schema `medicuria_fleet`, `public`): every table.
- Sends: own outbox, only counted by analytics-feed.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->

## Not built or not proven

- The link between these pages and a real installation, release or move.
- Several installations have been tested with invented ones only.
- Automatic tests use invented data; they are not hospital approval.

## Done when

- [ ] The IT administrator records the hospital's installation, and the hospital director approves it.
- [ ] The version shown is the version really running on the server.
- [ ] An installation with a failed check cannot be switched on.
- [ ] A release that fails is shown as stopped.
- [ ] The person who asked cannot approve, unless the organisation switched that off; other jobs are refused the pages.
- [ ] All pages are correct in French.

## Reference

| Item | Values |
|---|---|
| Module | M39, `tenant-and-cell-fleet` |
| Contracts (`contracts/openapi/`) | `medicuria-m39-fleet-v1.yaml` |
