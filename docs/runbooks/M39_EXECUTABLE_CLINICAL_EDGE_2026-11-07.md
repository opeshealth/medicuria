# M39 executable clinical edge process — integration contract (2026-11-07)

**Source implementation, not a deployed hospital gateway.** The existing Spring Boot 4.1.2 / Java 25 \`cell-lifecycle-core\` executable has two deliberately exclusive modes:

- \`MEDICURIA_FLEET_PROCESS_MODE=management\` (default): original M39 management-plane API and PostgreSQL RLS authority; excludes **all** \`org.medicuria.fleet.edge\` classes from its component scan.
- \`MEDICURIA_FLEET_PROCESS_MODE=edge\`: distinct Spring Boot application and HTTPS listener; management API, database/data-source beans, fleet administrative endpoints and migrations are **not scanned**. Uses only the existing authenticated M39 signed-decision/fence client and immutable UUID→HTTPS upstream allowlist.

The Java 25 edge process is selected by \`Platform.main\` without creating a second Maven module, a duplicate module implementation, or a second authoritative routing database.

## Deploy-only configuration (never bake secrets into Git)

All required entries are external deployment inputs:

| Configuration key | Meaning |
|---|---|
| \`MEDICURIA_FLEET_PROCESS_MODE=edge\` | Select the independent edge runtime |
| \`SERVER_SSL_ENABLED=true\`, \`SERVER_SSL_CERTIFICATE\`, \`SERVER_SSL_CERTIFICATE_PRIVATE_KEY\` | Start HTTPS; the app fails at bootstrap without \`server.ssl.enabled=true\` |
| \`MEDICURIA_EDGE_ISSUER\`, \`MEDICURIA_EDGE_AUDIENCE\` | P03 clinical-staff JWT signature, issuer, audience validation, never client-chosen |
| \`MEDICURIA_FLEET_ROUTING_KEY\` | Protected M39 signed routing decision verification secret; must be independently distributed and rotated |
| \`MEDICURIA_EDGE_CONTROL_PLANE_URL\` and \`MEDICURIA_EDGE_CONTROL_PLANE_HOST\` | Pinned internal HTTPS management-plane origin, strict hostname validation |
| \`MEDICURIA_EDGE_TRUSTED_DNS_SUFFIX\` | Trusted internal destination suffix (e.g. \`.svc.cluster.local\`) |
| \`MEDICURIA_EDGE_CELL_DESTINATIONS\` | Immutable deployment-provisioned comma-separated \`cell-UUID=https://cell.workload.svc.cluster.local:8443/\` entries; unknown or invalid cells fail closed |
| \`MEDICURIA_EDGE_WORKLOAD_TOKEN_FILE\` | Absolute regular protected file containing current narrowly scoped management workload OAuth2 token; refreshed on **each** signed/fence fetch |
| \`MEDICURIA_EDGE_TLS_CLIENT_P12\`, \`MEDICURIA_EDGE_TLS_CLIENT_PASS_FILE\` | Protected PKCS12 mTLS client identity and passphrase file |
| \`MEDICURIA_EDGE_TLS_TRUST_P12\`, \`MEDICURIA_EDGE_TLS_TRUST_PASS_FILE\` | Dedicated trust anchors / passphrase for management and cell TLS server identity |
| \`SERVER_PORT\` | HTTPS edge listening port, set by the deployment |

These environment variable names correspond to the kebab-case Spring configuration injected into the edge bean factory. Files must be absolute, regular, bounded, mounted from a restricted secret store, and not final-component symlinks. No patient payload, JWT, private key or secret is logged or checked into source. **An operator must provision certificates, OAuth2 workload issuer, certificate trust, DNS and cell allowlist before the process will start.**

## HTTP contract

Endpoint: \`/edge/{routeKey}/api/v1/{clinical-resource}\`.

Spring Security validates each P03 JWT signature/issuer/audience; the forwarding service additionally requires:
1. JWT subject, expiry and issued-at, nonzero \`medicuria_cell\` and \`medicuria_facility\` UUID claims, an unexpired bounded current \`medicuria_grant_expires\`, and a valid nonempty \`medicuria_permissions\` list.
2. **New explicit P03 binding**: \`medicuria_route_key\` must match the requested hospital routing key. The issuer's deployment configuration must be updated to issue this claim; old tokens without it intentionally fail closed.
3. The JWT's cell UUID must exactly equal the signed, live-fenced M39 target cell UUID. A placement change requires a fresh token bound to the new cell; a stale token cannot silently route to another hospital.
4. \`GatewayRouteAdmission.admit\` validates the signed decision and two authenticated directory reads, then \`CellEdgeForwarder\` independently reloads the directory a **third** time immediately before forwarding and compares the cell/epoch/version/health.
5. The outgoing URI must preserve the preconfigured registry hostname, port and HTTPS scheme. Only canonical \`/api/v1/\` paths and bounded query strings are admitted; no path traversal, encoded path segments, cross-host redirect or client-selected upstream.
6. HTTPS upstream uses TLS 1.3 with an independently supplied mTLS identity and trusted peer verification. The gateway forwards the already-verified clinical bearer token, plus operator-derived route epoch/cell ID headers; no browser-supplied \`Host\`, \`X-Medicuria-*\`, \`Cookie\` or \`X-Forwarded-*\` headers are trusted or copied.
7. Restricts methods to GET/POST/PUT/PATCH/DELETE; accepts only JSON/FHIR JSON bodies up to **1 MiB** and matching JSON responses up to **2 MiB**. No redirects, retries, implicit cross-cell failover, attachment or binary clinical imaging upload through this endpoint.
8. Every response returns \`Cache-Control: no-store\`; failures carry stable error codes without backend destinations or credentials. The upstream MUST perform **independent** clinical RBAC, consent, encounter and facility verification.

## Required deployment verification before any hospital ingress

The existing M39 unit/PG18.6 test workflow now includes edge source tests. These cover signed decisions, two-cell switch, P03 route-cell matching, pre-dispatch epoch changes, fail-closed management outages, path traversal, header spoofing, body limits, TLS prerequisites, and invalid response denial.

**Still absent and not claimed:** a production deploy/release configuration, live configured secret store and short-lived workload tokens, two independent disposable HTTPS cells with real certificate chains and live P03 IdP, mTLS handshakes to both cells, upstream-enforced cryptographically authenticated placement epoch or stream-fencing/stream-draining, key rotation, high-availability gateway replicas, clinical workflow/consent acceptance, and verified hospital data residency. The recheck-before-dispatch narrows the race but **cannot guarantee atomic stream cutover** if a placement change occurs after the final recheck. Backend enforcement and coordinated drain are necessary before enabling clinical writes at a hospital.

No provider or clinical release should be marked accepted merely because this project builds and synthetic edge tests pass.


## Signed edge-to-cell request proof and transactional cell lock (2026-11-07)

The M39-only integration code adds three components **without modifying Claude's clinical modules or recreating a route**:

- \`CellEpochProof.Issuer\` produces an **HMAC-SHA256-signed, eight-second, one-use** proof after the edge has verified the P03 JWT, signed routing decision and independent live placement fence. The proof is transmitted as \`X-Medicuria-Cell-Proof\`, using a **separately provisioned** key and key ID, never the M39 routing signature key. It binds the exact route key, cell UUID, facility UUID, placement epoch, directory version, method, path, query, staff bearer-token SHA-256, request-body SHA-256, issue/expiry and cryptographically random nonce. The API never stores staff credentials or clinical payloads in the proof.
- \`CellEpochProof.Guard\` is a backend-side verifier for use **only after independently authenticated cell-side mTLS and P03 JWT**. It checks HMAC, trusted cell/facility/route binding, request/body/bearer hash, nonce and freshness, and requires both an atomic distributed replay repository and a transaction-long cell epoch lock. Missing/invalid signing key, malformed proof, expired signature, wrong patient workload identity, missing transaction authority, replay or stale epoch all reject before the clinical command.
- \`PgCellFenceLease\` is an actual PostgreSQL implementation of the two required interfaces. Inside one transaction, it selects \`m39_cell_route_fence\` **FOR SHARE**, verifies cell/facility/epoch/directory version and ACTIVE state, atomically inserts a one-use replay nonce, and invokes the clinical command **within the same held transaction**. A switch/fence \`UPDATE\` must wait for all outstanding FOR SHARE command transactions to drain. A transient database failure rejects rather than accepting stale state. The cell-side tables are in \`services/cell-lifecycle-core/db/cell-ingress/V001__m39_cell_epoch_fence.sql\` and require a separately authorized hospital-cell migration process. They are **not** installed in Claude's clinical-core database by this PR.

**Update 2026-12-03:** clinical-core V145 installs the fence table and takes the same `FOR SHARE` lease by trigger in every clinical write transaction, see the fence section of `M39_fleet_runbook.md`. `PgCellFenceLease` cannot run as the SELECT-only runtime role described here, because PostgreSQL requires an UPDATE privilege for `SELECT ... FOR SHARE`.

The executable edge mode now **requires two new startup settings**:

- \`MEDICURIA_EDGE_CELL_PROOF_KEY_ID\` — configured 3–32-character identifier used for key rotation.
- \`MEDICURIA_EDGE_CELL_PROOF_KEY_FILE\` — absolute protected regular file containing the separately provisioned raw 32–128 byte signing key.

The edge fails startup if the signing key is missing/short. The backend verifier must receive the matching independent trusted key ring from the secrets agent, never from client headers or the proof. A backend must reject all unauthenticated direct requests, not silently continue if the proof header is absent.

**Critical integration boundary:** The guard is an embeddable Java 25 integration component and the database lease is real; it is *not yet registered* into a live clinical-core backend security filter and no actual hospital-cell epoch-migration delivery or certificate issuance has been deployed. Import it into each cell's own Spring MVC security chain only under existing independently validated backend mTLS + OIDC, and use **the same DataSource + transaction manager** for the clinical write and the \`PgCellFenceLease\` lock. A servlet pre-check detached from the final clinical transaction does **not** meet the contract. A coordination worker must first put the source into FENCED under an independently signed authorized update and wait for outstanding source transactions to drain before switching the authoritative route; the new target must be readied separately. The actual deployment must ensure the local fence updates and upstream routing switch are authenticated, ordered and acknowledged. Runtime role gets read-only fence and insert-only replay access; migrations use a distinct privileged role; replay cleanup only after expiry. There is no automatic acceptance or claim that two regional cells can already switch live traffic.

The M39 CI includes deterministic cryptographic negative tests and **disposable actual PostgreSQL 18.6** tests proving row-lock switch blocking, replay uniqueness and rollback. Synthetic evidence does not replace real independently signed JWTs, live workload TLS, failover coordination, multi-replica E2E, hospital clinical or security acceptance.
