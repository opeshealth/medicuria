# M39 executable clinical edge process — integration contract (2026-11-07)

**Source implementation, not a deployed hospital gateway.** The existing Spring Boot 4.1.2 / Java 25 \`cell-lifecycle-core\` executable has two deliberately exclusive modes:

- \`SYNQORIA_FLEET_PROCESS_MODE=management\` (default): original M39 management-plane API and PostgreSQL RLS authority; excludes **all** \`org.synqoria.fleet.edge\` classes from its component scan.
- \`SYNQORIA_FLEET_PROCESS_MODE=edge\`: distinct Spring Boot application and HTTPS listener; management API, database/data-source beans, fleet administrative endpoints and migrations are **not scanned**. Uses only the existing authenticated M39 signed-decision/fence client and immutable UUID→HTTPS upstream allowlist.

The Java 25 edge process is selected by \`Platform.main\` without creating a second Maven module, a duplicate module implementation, or a second authoritative routing database.

## Deploy-only configuration (never bake secrets into Git)

All required entries are external deployment inputs:

| Configuration key | Meaning |
|---|---|
| \`SYNQORIA_FLEET_PROCESS_MODE=edge\` | Select the independent edge runtime |
| \`SERVER_SSL_ENABLED=true\`, \`SERVER_SSL_CERTIFICATE\`, \`SERVER_SSL_CERTIFICATE_PRIVATE_KEY\` | Start HTTPS; the app fails at bootstrap without \`server.ssl.enabled=true\` |
| \`SYNQORIA_EDGE_ISSUER\`, \`SYNQORIA_EDGE_AUDIENCE\` | P03 clinical-staff JWT signature, issuer, audience validation, never client-chosen |
| \`SYNQORIA_FLEET_ROUTING_KEY\` | Protected M39 signed routing decision verification secret; must be independently distributed and rotated |
| \`SYNQORIA_EDGE_CONTROL_PLANE_URL\` and \`SYNQORIA_EDGE_CONTROL_PLANE_HOST\` | Pinned internal HTTPS management-plane origin, strict hostname validation |
| \`SYNQORIA_EDGE_TRUSTED_DNS_SUFFIX\` | Trusted internal destination suffix (e.g. \`.svc.cluster.local\`) |
| \`SYNQORIA_EDGE_CELL_DESTINATIONS\` | Immutable deployment-provisioned comma-separated \`cell-UUID=https://cell.workload.svc.cluster.local:8443/\` entries; unknown or invalid cells fail closed |
| \`SYNQORIA_EDGE_WORKLOAD_TOKEN_FILE\` | Absolute regular protected file containing current narrowly scoped management workload OAuth2 token; refreshed on **each** signed/fence fetch |
| \`SYNQORIA_EDGE_TLS_CLIENT_P12\`, \`SYNQORIA_EDGE_TLS_CLIENT_PASS_FILE\` | Protected PKCS12 mTLS client identity and passphrase file |
| \`SYNQORIA_EDGE_TLS_TRUST_P12\`, \`SYNQORIA_EDGE_TLS_TRUST_PASS_FILE\` | Dedicated trust anchors / passphrase for management and cell TLS server identity |
| \`SERVER_PORT\` | HTTPS edge listening port, set by the deployment |

These environment variable names correspond to the kebab-case Spring configuration injected into the edge bean factory. Files must be absolute, regular, bounded, mounted from a restricted secret store, and not final-component symlinks. No patient payload, JWT, private key or secret is logged or checked into source. **An operator must provision certificates, OAuth2 workload issuer, certificate trust, DNS and cell allowlist before the process will start.**

## HTTP contract

Endpoint: \`/edge/{routeKey}/api/v1/{clinical-resource}\`.

Spring Security validates each P03 JWT signature/issuer/audience; the forwarding service additionally requires:
1. JWT subject, expiry and issued-at, nonzero \`synqoria_cell\` and \`synqoria_facility\` UUID claims, an unexpired bounded current \`synqoria_grant_expires\`, and a valid nonempty \`synqoria_permissions\` list.
2. **New explicit P03 binding**: \`synqoria_route_key\` must match the requested hospital routing key. The issuer's deployment configuration must be updated to issue this claim; old tokens without it intentionally fail closed.
3. The JWT's cell UUID must exactly equal the signed, live-fenced M39 target cell UUID. A placement change requires a fresh token bound to the new cell; a stale token cannot silently route to another hospital.
4. \`GatewayRouteAdmission.admit\` validates the signed decision and two authenticated directory reads, then \`CellEdgeForwarder\` independently reloads the directory a **third** time immediately before forwarding and compares the cell/epoch/version/health.
5. The outgoing URI must preserve the preconfigured registry hostname, port and HTTPS scheme. Only canonical \`/api/v1/\` paths and bounded query strings are admitted; no path traversal, encoded path segments, cross-host redirect or client-selected upstream.
6. HTTPS upstream uses TLS 1.3 with an independently supplied mTLS identity and trusted peer verification. The gateway forwards the already-verified clinical bearer token, plus operator-derived route epoch/cell ID headers; no browser-supplied \`Host\`, \`X-Synqoria-*\`, \`Cookie\` or \`X-Forwarded-*\` headers are trusted or copied.
7. Restricts methods to GET/POST/PUT/PATCH/DELETE; accepts only JSON/FHIR JSON bodies up to **1 MiB** and matching JSON responses up to **2 MiB**. No redirects, retries, implicit cross-cell failover, attachment or binary clinical imaging upload through this endpoint.
8. Every response returns \`Cache-Control: no-store\`; failures carry stable error codes without backend destinations or credentials. The upstream MUST perform **independent** clinical RBAC, consent, encounter and facility verification.

## Required deployment verification before any hospital ingress

The existing M39 unit/PG18.6 test workflow now includes edge source tests. These cover signed decisions, two-cell switch, P03 route-cell matching, pre-dispatch epoch changes, fail-closed management outages, path traversal, header spoofing, body limits, TLS prerequisites, and invalid response denial.

**Still absent and not claimed:** a production deploy/release configuration, live configured secret store and short-lived workload tokens, two independent disposable HTTPS cells with real certificate chains and live P03 IdP, mTLS handshakes to both cells, upstream-enforced cryptographically authenticated placement epoch or stream-fencing/stream-draining, key rotation, high-availability gateway replicas, clinical workflow/consent acceptance, and verified hospital data residency. The recheck-before-dispatch narrows the race but **cannot guarantee atomic stream cutover** if a placement change occurs after the final recheck. Backend enforcement and coordinated drain are necessary before enabling clinical writes at a hospital.

No provider or clinical release should be marked accepted merely because this project builds and synthetic edge tests pass.
