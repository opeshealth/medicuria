# Optional connections of clinical-core

Settings groups in the chart for M04, M06, M08, M09 and M11. All are off by default and render nothing when off. A half configuration refuses to render. None of them enables a gated module: `gatedModules` stays a separate decision (Issue #71).

## M04 bed projection worker

| Value | Meaning |
| --- | --- |
| `bedProjection.enabled` | Starts the worker that applies bed events to `bed_state_projection`. On by default |
| `bedProjection.generatePassword` | Creates the password once in the cluster and pushes it to the store only if none exists there. On by default |

Steps:

1. With `generatePassword: true` nobody handles the password. This needs a secret store that accepts PushSecret. With `false`, store a random password at `<secretStore.pathPrefix>/clinical-core/outbox-db-password` first. Never put it in values.
2. Install or upgrade. The provision job sets the existing role `medicuria_outbox_dispatcher` to LOGIN with the restricted runtime attributes, sets this password and grants CONNECT on `medicuria_clinical`. clinical-core receives `MEDICURIA_OUTBOX_DB_URL`, `_USER` and `_PASSWORD`. The URL is the clinical database URL with `sslmode=verify-full`.
3. Check `/health/ready`: `bedProjection.state` becomes `CURRENT` or `CATCHING_UP`. Alert when it is anything else for more than one minute.

To rotate the password, change the stored value, wait for the External Secrets refresh, then run an upgrade and restart clinical-core. The pod reads the password only at start. Between the provision job and the restart, new dispatcher connections from old pods fail and the state becomes stale. Bed placement is not affected.

To withdraw it, set `enabled: false`, upgrade, then have a DBA run `ALTER ROLE medicuria_outbox_dispatcher NOLOGIN PASSWORD NULL` and `REVOKE CONNECT ON DATABASE medicuria_clinical FROM medicuria_outbox_dispatcher`. The chart does not take the login away.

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

| Environment input | `medicationContent` (`MEDICURIA_M08_CONTENT_`) | `bedsideDevices` (`MEDICURIA_M09_DEVICES_`) |
| --- | --- | --- |
| `ORIGIN`, `ISSUER`, `AUDIENCE` | clinical-content-core | operations-core |
| `SERVICE_ACTOR_ID` | `medicationContent.serviceActorId` | `bedsideDevices.serviceActorId` |
| `TOKEN_DIR` | `/run/medicuria/m08-content` | `/run/medicuria/m09-devices` |
| Other | `PACKAGE_KEY` | `PRODUCT_OBSERVATION_CODE`, `MAX_SCAN_AGE_SECONDS` |

## M06 observation connections

M06 is not a gated module. These connections act on real captures as soon as they are enabled, so test the token and the peer first. Each one is independent.

| Value | Peer | Environment prefix and token directory | Off | On, but invalid or unreachable |
| --- | --- | --- | --- | --- |
| `observationContent` (also `packageKey`) | M30 in clinical-content-core | `MEDICURIA_M06_CONTENT_`, `/run/medicuria/m06-content` | Codes and units are not checked | The value is stored with "interpretation unavailable" and a local alert. An unknown code or unit is still refused when M30 answers |
| `observationDevices` | M36 in operations-core | `MEDICURIA_M06_DEVICES_`, `/run/medicuria/m06-devices` | `DEVICE_VERIFIED` is refused | Device references and `DEVICE_VERIFIED` are refused |
| `observationAlerts` | M37 in operations-core | `MEDICURIA_M06_ALERTS_`, `/run/medicuria/m06-alerts` | The value is stored. A critical value raises an alert on the M06-S02 worklist, shown as "nobody alerted yet" | The same, and the message is retried until M37 accepts it |

`observationContent.packageKey` names the M30 rule package that lists the `OBSERVATION_CODE` entries. List every facility that records observations. A facility without a token is treated as unreachable.

`observationAlerts` requires `bedProjection`, which supplies the outbox login. The alert is written in the same transaction as the measurement and never waits for M37. It stays open until one person has acknowledged it and an action is documented. When the encounter names no responsible clinician, the message goes to the role `M06_ON_DUTY_TEAM`.

Before enabling `observationAlerts`:

1. In M37, publish a template with the key `M06_CRITICAL_OBSERVATION` through its normal two-person approval. Until then M37 refuses the message and the alerts stay "nobody alerted yet".
2. In M37, activate a role route for `M06_ON_DUTY_TEAM` (`POST /api/v1/operations/connectors/M37/role-routes`, then `.../role-routes/activate` by a second person): the M02 resources whose people on shift form the team, and the escalation target (`staff:<id>` or `role:<KEY>`). M37 reads who is on shift from the M02 roster (`medicuria.ops.notify.roster-url` and `roster-token-dir`, one `{facilityId}.jwt` with `m02:read`). Without a route, a roster or anybody on duty, the message is held, the hold and the escalation are recorded with audit and outbox, it is retried, and `m37:acknowledge` holders see it in their inbox. It is never dropped. Whatever the route does, hospital management (the holders of the jobs in `m37.urgentAlertJobs`, default hospital director and IT administrator) receives its own copy of every urgent alert, on duty or not; `deploy/synthetic/set-urgent-alert-receivers.sh` finishes that set-up on an existing installation and has a dry run.
3. Give staff `observation:alert_read`, `observation:alert_acknowledge`, `observation:alert_act` and `observation:alert_escalate` as their duties require. Administrators need `observation:settings_manage` to change the role, the template, the reminder and the retry interval on M06-S03. `M06_ON_DUTY_TEAM` and `M06_CRITICAL_OBSERVATION` are only the defaults.

M06 uses three service identities: content, devices and alerts. `observationAlerts` is the only connection that writes. Give it its own service identity with `m37:create` and nothing else. Do not reuse a reader identity. The chart refuses to render two enabled connections with the same `serviceActorId`.

## Service tokens for M06, M08 and M09

1. The site's credential provider issues one short-lived JWT per facility and connection. Claims: `iss`, `aud`, `sub` (the service actor), `medicuria_cell`, `medicuria_facility`, `exp`, `medicuria_grant_expires` (at most 900 seconds ahead) and `medicuria_permissions`.
2. The permission list must be exact. M08: `m30:activation_read`, `m30:formulary_read`, `m30:package_read`, `m30:terminology_read`. M09: `m36:read`. M06 content: `m30:activation_read`, `m30:package_read`. M06 devices: `m36:read`. M06 alerts: `m37:create`.
3. Store the raw JWT at `<secretStore.pathPrefix>/clinical-core/m08-content/<facility UUID>/token` or `.../<directory>/<facility UUID>/token`, where the directory is `m09-devices`, `m06-content`, `m06-devices` or `m06-alerts`. Each has its own ExternalSecret. Only clinical-core mounts them, read-only, mode 0440, as `<facility UUID>.jwt`.
4. Rotate before expiry, with time for the issuer, the External Secrets refresh and the kubelet. clinical-core reads the file on every call, so no restart is needed.
5. To withdraw a facility, revoke the identity at the issuer and remove the remote secret. Confirm that the mounted file disappears. A token already issued works until it expires.

A missing or expired token does not stop clinical-core. M08 answers `formulary_unavailable`, and M09 answers `content_unavailable` or `bedside_verification_unavailable`. M06 stores the value as "interpretation unavailable", answers `device_registry_unavailable` for a device claim, and keeps retrying an alert message.

## M11 report and critical alerts to M37

| Value | Meaning |
| --- | --- |
| `laboratoryAlerts.enabled` | clinical-core hands M11 report and critical alert events to M37 in operations-core. Requires `bedProjection`, which supplies the outbox login |
| `laboratoryAlerts.clientId` | Optional. clinical-core then gets and renews its own token at `oidc.tokenEndpoint` with `clinical-core/m11-alerts/client-secret`, at most 900 seconds each. No token files are mounted |
| `laboratoryAlerts.serviceActorId`, `.facilityIds`, `.refreshSeconds` | As above, with a dedicated identity |

1. clinical-core receives `MEDICURIA_M11_ALERTS_` + `ORIGIN`, `ISSUER`, `AUDIENCE`, `SERVICE_ACTOR_ID` and `TOKEN_DIR` (`/run/medicuria/m11-alerts`).
2. Tokens follow the steps above. The store path is `clinical-core/m11-alerts/<facility UUID>/token`. The permission list is exactly `m37:create`.
3. In M37, register, approve and activate the templates `M11_CRITICAL_RESULT`, `M11_CRITICAL_ESCALATED`, `M11_ORDER_RETURNED`, `M11_SPECIMEN_REJECTED`, `M11_OUTSIDE_RESULT` and `M11_ANALYSER_FAULT`, and a role route for `MAINTENANCE_TEAM` (who hears of an analyser fault). The messages that results are ready, corrected or withdrawn need no template: they use the staff message M37 always has. They open the exact order, so operations-core must be updated before clinical-core.
4. Nothing has to be decided about events that are already pending. On its first start in a facility the relay compares each one with the current report version and the acknowledgement. It closes a report message that a later amendment replaced, and a critical alert that was already acknowledged, and records both event ids in `lab_alert_suppressions`. Everything else is sent once, unacknowledged critical results first. A critical alert nobody acknowledged is never closed, also not after repeated refusals; the database refuses it too.

A missing or expired token keeps the event pending with `last_error_class` `M37_UNAVAILABLE` and an ERROR log line. Alert on that line and on dead-lettered `lab_report` and `lab_critical` events.

## M03 routine payment clearance from M19

| Value | Meaning |
| --- | --- |
| `paymentClearance.enabled` | The M03 routine queue reads the M19 payment clearance of the visit from operations-core |
| `paymentClearance.serviceActorId`, `.facilityIds`, `.refreshSeconds` | As above, with a dedicated identity |

1. clinical-core receives `MEDICURIA_M03_CLEARANCE_` + `ORIGIN`, `ISSUER`, `AUDIENCE`, `SERVICE_ACTOR_ID` and `TOKEN_DIR` (`/run/medicuria/m03-clearance`).
2. The store path is `clinical-core/m03-clearance/<facility UUID>/token`. The permission list is exactly `m19:clearance_read`. The answer carries a state and no amount.
3. Give the service actor a current operations `workforce_grants` row with that one permission.

With the connection off, or with a missing or expired token, a routine call answers `payment_clearance_unavailable` and the patient stays in the queue. A case with emergency signs is called without any read. M19 is a gated module: until it is enabled at the site, the routine call stays refused.

## Hospital time zone and the settings of triage, queue and consultation

Times on the API are UTC instants. The hospital's time zone decides only which calendar day an instant falls on: the day of a queue number (numbers start again at 1 at local midnight), today's arrivals list, and a patient's age on today's date. No zone is written in the code.

| Setting | Where it is set | Default | Checked | Who changes it |
| --- | --- | --- | --- | --- |
| Hospital time zone, `m02.facilityTimeZone` | Administration panel: scheduling settings (M02-S05), `POST /api/v1/scheduling/facility/settings`. Kept by scheduling-core with a version and an audit entry | None: the hospital has not chosen until it saves one | An id of the IANA time-zone database | Staff with `m02:facility_settings` |
| `MEDICURIA_FACILITY_TIME_ZONE` | Environment of clinical-core. The chart sets it from `cell.facilityZone`, which is required | Run outside the chart with nothing set: UTC, with a start-up warning | An id of the IANA time-zone database (`Area/City`, or `UTC`); an offset such as `+01:00` is refused. Anything else stops the start with `facility_time_zone` and a log line that names the setting | Deployer |
| `MEDICURIA_M03_SERVICE_DAY_ZONE` | Former name of `MEDICURIA_FACILITY_TIME_ZONE` | Still read when the new name is not set, with a start-up warning | As above | Deployer: rename it |
| `MEDICURIA_FACILITY_ZONE_SCHEDULING_` + `ORIGIN`, `ISSUER`, `AUDIENCE`, `SERVICE_ACTOR_ID` and `TOKEN_DIR` (or `TOKEN_ENDPOINT`, `CLIENT_ID`, `CLIENT_SECRET_FILE`) | Environment of clinical-core: the connection on which it reads the hospital's own zone from scheduling-core | Not set: the hospital's own setting is not read and `MEDICURIA_FACILITY_TIME_ZONE` applies; a start-up warning says so | All values or none: a partial set stops the start with `facility_time_zone`. The service identity holds exactly `m02:read`, bound to the facility | Deployer |
| `MEDICURIA_CONSULTATION_VISIT_REUSE_HOURS` | Environment of clinical-core | 24 | A whole number from 0 to 720. Anything else stops the start with a message that names the setting. 0 means a new consultation never continues an older open visit | Deployer |
| `MEDICURIA_CONSULTATION_HOLD_EXPIRY_HOURS` | Environment of clinical-core | 24 | A whole number from 1 to 720. Anything else stops the start with a message that names the setting. A patient sent to a consultation point who is not yet eligible (not triaged, not signed, not paid) is held and looked at again every few seconds; a request older than this is closed as expired, with an audit entry, and staff send the patient again if needed | Deployer |
| `MEDICURIA_M03_PAYMENT_CLEARED_STATES` | Environment of clinical-core | None: every routine call is refused until it is set | Comma-separated M19 payment states; an unknown state, or `FEE_NOT_CONFIGURED`, counts as not set. Usual value: `PAID,INSURED,EXEMPT,CREDIT,NOT_REQUIRED`, the states the laboratory, imaging and the pharmacy accept | Deployer, on the hospital administrator's decision |
| `MEDICURIA_M03_BILLING_NOT_ANSWERING` | Environment of clinical-core | `CONTINUE`: while billing does not answer, a routine patient goes on and is marked `TO_BE_PAID` | `HOLD` makes the patient wait; anything else counts as `CONTINUE` | Deployer, on the hospital administrator's decision |
| `MEDICURIA_HAND_OFF_LATE_MINUTES` | Environment of clinical-core, pharmacy-core, operations-core, specialty-core and audit-relay | 15 | A whole number from 1 to 1440; anything else counts as 15 | Deployer |
| `MEDICURIA_M03_SELF_CHECKIN_ACTOR_ID`, `MEDICURIA_M03_SELF_CHECKIN_FACILITY_ID` | Environment of clinical-core | None: self check-in by QR code answers `self_check_in_not_configured`; staff registration works. A start-up warning says so | Canonical UUIDs | Deployer |
| `MEDICURIA_M03_QUEUE_CALLS_` + connection values, `MEDICURIA_M03_QUEUE_CALL_CHANNELS` | Environment of clinical-core | None: a call is shown on the waiting-room display and in the portal; no SMS or push message is sent | Channels: `sms`, `push` or both | Deployer |

How the hospital's own zone reaches clinical-core:

1. With the connection set, clinical-core asks scheduling-core for the zone of the caller's facility, keeps the answer for 60 seconds and asks again. A change in the administration panel therefore applies within a minute, without a restart.
2. While scheduling-core cannot be reached, the last zone read stays in use and the read is tried again after 10 seconds. Before any successful read, `MEDICURIA_FACILITY_TIME_ZONE` applies.
3. A hospital that has not saved a zone keeps `MEDICURIA_FACILITY_TIME_ZONE`.

Not done yet:

- The chart renders `MEDICURIA_FACILITY_TIME_ZONE` only. It has no values for the `MEDICURIA_FACILITY_ZONE_SCHEDULING_` connection, the visit reuse hours, the cleared payment states, the self check-in identity or the queue-call channels, so in a chart deployment the first keeps its default and the others stay off. The synthetic stack sets the zone, the self check-in identity and the payment connection, not the scheduling connection.
- The connection to scheduling-core is covered by unit tests with a stand-in for scheduling-core. It has not been run against a live scheduling-core.
- The visit reuse hours, how long a call stays on the display (15 minutes, in code), the cleared payment states and the queue-call channels are hospital choices that are not in the administration panel: clinical-core has no settings table for the consultation flow yet.

## Network

No NetworkPolicy changes. clinical-core already reaches the database and the edge on port 443, and the edge already reaches these peers.

## Evidence

`python deploy/production/tests/clinical_optional_connections.py --helm <path-to-Helm>` covers off, on and half-configured cases on the rendered chart. `sedm_migrator_pg18.py --execute-disposable --all-services` checks the dispatcher login on PostgreSQL 18.6. No cluster, secret store, issuer or live peer has been used.

## M10 caesarean call to theatre (M14)

A caesarean call opens the theatre request in operations-core and alerts theatre. The chart has no settings group for it yet: clinical-core reads `MEDICURIA_M14_REQUESTS_ORIGIN`, `_ISSUER`, `_AUDIENCE`, `_TOKEN_ENDPOINT`, `_CLIENT_ID` and `_CLIENT_SECRET_FILE`. While they are not set the call still reaches the doctor on duty, it waits for theatre, and it is sent when the connection is configured if the labour is still open.

## M09 doses given on the wards to the stores (M22 department stock)

A dose given for an order that the department supplies from its own stock lowers the stock of that ward's department in operations-core, once per dose, and a correction of the dose writes the opposite line. clinical-core reads `MEDICURIA_M09_STOCK_ORIGIN`, `_ISSUER`, `_AUDIENCE`, `_SERVICE_ACTOR_ID` and `_TOKEN_DIR` (or `_TOKEN_ENDPOINT`, `_CLIENT_ID`, `_CLIENT_SECRET_FILE`). The service identity holds exactly `m22:dose_use`. While they are not set the events wait and a start-up warning says so; nothing is lost, and the department writes the use by hand on its Department stock page. The installed stack gets the identity from `init/round3-links.sh`.

## M22 medicines of the departments to the pharmacy (M13)

A medicine a department receives lowers the stock of the pharmacy by the same quantity, once, and one it sends back comes back there. operations-core reads `MEDICURIA_M22_PHARMACY_BASE_URL`, `_TOKEN_ENDPOINT`, `_CLIENT_ID`, `_CLIENT_SECRET`, `_AUDIENCE`, `_CELL` and `_FACILITY`. Without the client secret the connection is off; with it and another value missing the service does not start. The service identity holds exactly `pharmacy.department_supply`. While they are not set the events wait and a start-up warning says so; nothing is lost, and everything that waited is told when the connection is made. The installed stack gets the identity from `init/round3-links.sh`. `deploy/release/deploy.sh` runs it and starts the services again by itself, then asks the pharmacy through `check-links.sh must`: without an answer the release goes back to the earlier services. It asks the same of the two questions "who holds a job" (pharmacy to the identity database, HR to staff sign-in).

## M01 corrected identities and deaths to scheduling (M02)

When the identity of a patient is corrected, the check-in proofs made from it end in scheduling-core; when a death is recorded, the open appointments are cancelled there. clinical-core reads `MEDICURIA_M01_SCHEDULING_ORIGIN`, `_ISSUER`, `_AUDIENCE`, `_SERVICE_ACTOR_ID` and `_TOKEN_DIR` (or `_TOKEN_ENDPOINT`, `_CLIENT_ID`, `_CLIENT_SECRET_FILE`). The service identity holds exactly `m02:proof_revoke`. While they are not set the events wait and a start-up warning says so; nothing is lost. The installed stack gets the identity from `init/round3-links.sh`.
