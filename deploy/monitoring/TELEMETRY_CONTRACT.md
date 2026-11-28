# Local infrastructure telemetry contract

SEDM operational views use allow-listed infrastructure observations with timestamps and source identity. Missing, stale or unauthorized observations are displayed as unknown. No patient identifiers, clinical payloads, employee records, credentials or arbitrary environment maps belong in telemetry.

| Observation | Source | Required action |
|---|---|---|
| Critical workflow availability and latency | Existing per-cell M40 telemetry | Open incident for affected approved workflow |
| CPU, memory and disk pressure | Qualified host/exporter metrics | Compare against measured capacity and stop unsafe admission |
| PostgreSQL connection, storage, locks and transaction health | Restricted monitoring role and approved exporter | Investigate saturation or integrity failure |
| Primary, replay LSN, lag and quorum | Authenticated DB/coordination providers | Block unsafe promotion and notify local operations |
| Backup chain and last verified restore | Existing M40 catalogue and drill evidence | Escalate missing or stale verified recovery |
| Certificate expiry | Certificate inventory without private key data | Schedule an approved rotation |
| OIDC/KMS health | Bounded authenticated readiness probes | Keep protected operations denied on authority outage |
| Outbox age, WAL growth and queue backlog | Existing domain/relay operational views | Preserve durable effects and investigate backlog |
| Hardware health | Read-only approved Redfish/vendor interface | Escalate thermal, power, RAID or disk warnings |

Alerts must reach an on-site operations interface during internet outages. Email/SMS are optional delivery paths. The Prometheus/Grafana/OTel package matrix, target access policies, retention, thresholds and escalation owners must be selected and verified in the site manifest. Existing proposed register versions do not supply live monitoring evidence.

SEDM must not claim an alert was delivered from an attempted request. Local acknowledgement, escalation and durable delivery outcomes remain with the configured authorized notification/operations providers.
