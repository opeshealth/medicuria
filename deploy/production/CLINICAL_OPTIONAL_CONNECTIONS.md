# Optional connections of clinical-core

Four settings groups in the chart. All are off by default and render nothing when off. A half configuration refuses to render. None of them enables a gated module: `gatedModules` stays a separate decision (Issue #71).

## M04 bed projection worker

| Value | Meaning |
| --- | --- |
| `bedProjection.enabled` | Starts the worker that applies bed events to `bed_state_projection` |

Steps:

1. Store a new random password at `<secretStore.pathPrefix>/clinical-core/outbox-db-password`. Never put it in values.
2. Set `bedProjection.enabled: true` and upgrade. The provision job sets the existing role `synqoria_outbox_dispatcher` to LOGIN with the restricted runtime attributes, sets this password and grants CONNECT on `synqoria_clinical`. clinical-core receives `SYNQORIA_OUTBOX_DB_URL`, `_USER` and `_PASSWORD`. The URL is the clinical database URL with `sslmode=verify-full`.
3. Check `/health/ready`: `bedProjection.state` becomes `CURRENT` or `CATCHING_UP`. Alert when it is anything else for more than one minute.

To rotate the password, change the stored value, wait for the External Secrets refresh, then run an upgrade and restart clinical-core. The pod reads the password only at start. Between the provision job and the restart, new dispatcher connections from old pods fail and the state becomes stale. Bed placement is not affected.

To withdraw it, set `enabled: false`, upgrade, then have a DBA run `ALTER ROLE synqoria_outbox_dispatcher NOLOGIN PASSWORD NULL` and `REVOKE CONNECT ON DATABASE synqoria_clinical FROM synqoria_outbox_dispatcher`. The chart does not take the login away.

## M08 medication content and M09 bedside devices

| Value | Meaning |
| --- | --- |
| `medicationContent.enabled` | M08 reads the reviewed, active M30 content from clinical-content-core |
| `medicationContent.packageKey` | M30 rule package key. The governed `M08_RULE_PACKAGE` must name the same key |
| `bedsideDevices.enabled` | M09 reads scans from M36 in operations-core. Requires `medicationContent`, and every facility listed here must be listed there |
| `bedsideDevices.productObservationCode` | Observation code of a product scan in the reviewed M36 mapping |
| `bedsideDevices.maxScanAgeSeconds` | Oldest accepted scan, 1 to 900. Clinical governance decides; there is no default |
| `*.serviceActorId` | UUID of the dedicated read-only service identity, one per connection |
| `*.facilityIds` | Lowercase facility UUIDs, 1 to 128 |
| `*.refreshSeconds` | External Secrets refresh, 1 to 60, default 30 |

The chart takes the origin, issuer and audience from `services.<peer>.host`, `oidc.issuer` and `services.<peer>.oidcAudience`, so they cannot differ from the peer's own settings.

| Environment input | `medicationContent` (`SYNQORIA_M08_CONTENT_`) | `bedsideDevices` (`SYNQORIA_M09_DEVICES_`) |
| --- | --- | --- |
| `ORIGIN`, `ISSUER`, `AUDIENCE` | clinical-content-core | operations-core |
| `SERVICE_ACTOR_ID` | `medicationContent.serviceActorId` | `bedsideDevices.serviceActorId` |
| `TOKEN_DIR` | `/run/synqoria/m08-content` | `/run/synqoria/m09-devices` |
| Other | `PACKAGE_KEY` | `PRODUCT_OBSERVATION_CODE`, `MAX_SCAN_AGE_SECONDS` |

### Tokens

1. The site's credential provider issues one short-lived JWT per facility and connection. Claims: `iss`, `aud`, `sub` (the service actor), `synqoria_cell`, `synqoria_facility`, `exp`, `synqoria_grant_expires` (at most 900 seconds ahead) and `synqoria_permissions`.
2. The permission list must be exact. M08: `m30:activation_read`, `m30:formulary_read`, `m30:package_read`, `m30:terminology_read`. M09: `m36:read`.
3. Store the raw JWT at `<secretStore.pathPrefix>/clinical-core/m08-content/<facility UUID>/token` or `.../m09-devices/<facility UUID>/token`. Each has its own ExternalSecret. Only clinical-core mounts them, read-only, mode 0440, as `<facility UUID>.jwt`.
4. Rotate before expiry, with time for the issuer, the External Secrets refresh and the kubelet. clinical-core reads the file on every call, so no restart is needed.
5. To withdraw a facility, revoke the identity at the issuer and remove the remote secret. Confirm that the mounted file disappears. A token already issued works until it expires.

A missing or expired token does not stop clinical-core. M08 answers `formulary_unavailable`, and M09 answers `content_unavailable` or `bedside_verification_unavailable`.

## M11 report and critical alerts to M37

| Value | Meaning |
| --- | --- |
| `laboratoryAlerts.enabled` | clinical-core hands M11 report and critical alert events to M37 in operations-core. Requires `bedProjection`, which supplies the outbox login |
| `laboratoryAlerts.serviceActorId`, `.facilityIds`, `.refreshSeconds` | As above, with a dedicated identity |

1. clinical-core receives `SYNQORIA_M11_ALERTS_` + `ORIGIN`, `ISSUER`, `AUDIENCE`, `SERVICE_ACTOR_ID` and `TOKEN_DIR` (`/run/synqoria/m11-alerts`).
2. Tokens follow the steps above. The store path is `clinical-core/m11-alerts/<facility UUID>/token`. The permission list is exactly `m37:create`.
3. In M37, register, approve and activate the templates `M11_REPORT_RELEASED`, `M11_REPORT_AMENDED`, `M11_CRITICAL_RESULT` and `M11_CRITICAL_ESCALATED`.
4. Before the first start, decide what happens to M11 events that are already pending. The relay sends all of them.

A missing or expired token keeps the event pending with `last_error_class` `M37_UNAVAILABLE` and an ERROR log line. Alert on that line and on dead-lettered `lab_report` and `lab_critical` events.

## Network

No NetworkPolicy changes. clinical-core already reaches the database and the edge on port 443, and the edge already reaches both peers.

## Evidence

`python deploy/production/tests/clinical_optional_connections.py --helm <path-to-Helm>` covers off, on and half-configured cases on the rendered chart. `sedm_migrator_pg18.py --execute-disposable --all-services` checks the dispatcher login on PostgreSQL 18.6. No cluster, secret store, issuer or live peer has been used.
