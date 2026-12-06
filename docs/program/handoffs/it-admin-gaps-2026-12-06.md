# IT administrator account: gaps (2026-12-06)

Persona `itadmin` ("IT / Platform administrator"), home M40 (`/workforce/it-admin`), menu R45 "Infrastructure administrator" in `apps/web/lib/app-shell/role-nav.json`.
Grants today (`deploy/synthetic/init/secrets.sh`, `pilot-roles.catalog`): M40 health/telemetry/backup/recovery read, backup policy,
take a backup, request a restore, declare incidents, posture evaluation; M33 account onboarding, privilege/grant requests, session revoke; M37 inbox.

## What already works (reliability-core, M40-S01..S06)
- Service health board (services, signals, failover set), incidents, backup catalogue, encrypted logical backups per database with
  two-person verification and two-person restore, recovery runbooks, telemetry search, backup posture alarms.
- Automatic encrypted backups every 24 h (`AutoBackup`, facility setting), stored in one Docker volume `/var/lib/medicuria/backups`.
- Windows task "Medicuria nightly GitHub backup" 02:00 pushes code refs only (no database data).

## Gaps found
| # | Area | Gap |
|---|------|-----|
| 1 | Server health | No CPU, memory, disk, uptime figures anywhere. Health board shows only services that push signals; no service pushes them in the demo, so it is mostly empty/UNKNOWN. |
| 2 | Container health | No view of each running service's live health endpoint (up/down/response time). |
| 3 | Database | No database reachability, size, connection count shown to IT. |
| 4 | Recent errors | Telemetry search exists but needs services to push events; no "recent errors" summary on the home. |
| 5 | Backup locations | Only one location, on the same host disk as the database. No network share, no offsite copy, no way to choose. |
| 6 | Backup visibility | No single view of "where are backups stored, how much space is left, when did each location last receive a copy". |
| 7 | Database dumps | `deploy/synthetic/backup-nightly.sh` (pg_dump of all databases) exists but is not scheduled. |
| 8 | User/role admin | IT admin can onboard and request grants (M33) but cannot see role policy (M33-S03), access reviews or emergency access; R47 platform-admin menu is not used by any login. |
| 9 | Audit log | No M34 audit read grant: IT cannot view who did what (only the separate auditor can). |
| 10 | Certificates | No screen for TLS certificate expiry (medicuria.hospital CA, OIDC signing keys). |
| 11 | Integrations | M35 integration monitor not in the IT admin menu (R44 is a separate role). |
| 12 | Updates/releases | M39 cells and releases in the menu but itadmin holds no m39 grant; no version/update view. |
| 13 | Alerts | Backup failure notices go to the M37 inbox; no alert rules for disk full, service down, high memory. |
| 14 | Licensing/settings | No system information page (versions, build, uptime, hostname). |

## Built in this change (items 1-6)
- `GET /api/v1/reliability/server-health` (new IT-only permission `m40:server_health_read`): host CPU load, memory, disk of the backup volume,
  uptime, live probe of every configured service health endpoint, database reachability/size/connections, errors in the last 24 h.
- Backup destinations (`medicuria.reliability.backup.destinations`): local disk, network share, offsite. IT chooses which are on
  (new permission `m40:backup_destination_manage`), copies archives there on demand ("Copy backups now") and automatically after each
  automatic backup. Each destination shows connected/not connected, free space, file count and last copy. Every choice and copy is audited.
  A destination whose folder is not mounted or not writable is shown as not connected and copies to it are refused (fail closed).
- Items 7-14 remain open.
