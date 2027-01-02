# Performance tuning: install settings

Sized for the reference host (4 vCPU, 8 GB RAM, about 31 containers). Every value below is an environment variable read by
`deploy/synthetic/compose*.yaml` with the default shown; set it in the shell or in `/opt/medicuria/live.env` before `docker compose up`.

## JVM (applied by `secrets-init` on every start, also to existing volumes)

`init/secrets.sh` appends one managed line (`# medicuria-jvm-tuning`) to each service's `service.env`. HotSpot keeps the last value of a
flag, so it overrides the generated defaults. Before this, every service, clinical-core included, ran with a 96–128 MB heap and the C1-only
compiler (`TieredStopAtLevel=1`): quick to start, but slower in steady use and prone to constant garbage collection under load.

| Setting | Default | Meaning |
|---|---|---|
| `MEDICURIA_JVM_PRIORITY_SERVICES` | `clinical-core operations-core pharmacy-core portal-core staff-signin scheduling-core` | Services staff wait on |
| `MEDICURIA_JVM_HEAP_PRIORITY` | `320m` | Max heap, priority services |
| `MEDICURIA_JVM_HEAP_WORKER` | `128m` | Max heap, everything else |
| `MEDICURIA_JVM_JIT_LEVEL_PRIORITY` | `4` | Full JIT (C2) for priority services |
| `MEDICURIA_JVM_JIT_LEVEL_WORKER` | `1` | C1 only for background workers (less CPU and memory) |
| `MEDICURIA_JVM_CODE_CACHE_PRIORITY` / `_WORKER` | `64m` / `24m` | JIT code cache |
| `MEDICURIA_JVM_EXTRA_OPTS` | empty | Extra flags (flags only; quotes, `$`, `;` refused) |

Budget: 6 × 320 MB + ~14 × 128 MB ≈ 3.7 GB maximum heap, plus about 100 MB non-heap per JVM. Serial GC grows the heap only as needed.
On a 16 GB host raise `MEDICURIA_JVM_HEAP_PRIORITY` to `512m`. Do not raise both on 8 GB: swapping is slower than anything it saves.

## CPU priority (`cpu_shares`, only matters when the CPU is busy)

| Setting | Default | Applies to |
|---|---|---|
| `MEDICURIA_CPU_SHARES_WEB` | `2048` | web (Next.js) |
| `MEDICURIA_CPU_SHARES_EDGE` | `2048` | tls-edge |
| `MEDICURIA_CPU_SHARES_CLINICAL` | `2048` | clinical-core |
| `MEDICURIA_CPU_SHARES_CORE` | `1024` | operations-core, pharmacy-core, portal-core |
| `MEDICURIA_CPU_SHARES_BACKGROUND` | `512` | every other Spring service (`x-spring`) |

PostgreSQL and staff-signin keep Docker's 1024. No hard memory limits are set: an OOM kill of a clinical service is worse than sharing.

## Health checks

`MEDICURIA_HEALTHCHECK_INTERVAL` (default `15s`, was 3–5 s). During the first 120 s (`start_period`) Docker still checks every 3 s
(`start_interval`, Docker Engine 25+), so start-up and failover detection stay quick. Each check starts a process (`node`, `python3`,
`pg_isready`); at 3–5 s this was roughly 1 process per second across the stack.

## TLS edge (`deploy/synthetic/e2e/tls-edge.mjs`, Node, not Caddy)

| Setting | Default | Meaning |
|---|---|---|
| `MEDICURIA_EDGE_HTTP2` | `1` | HTTP/2 with HTTP/1.1 fallback; `0` = HTTP/1.1 only |
| `MEDICURIA_EDGE_UPSTREAM_SOCKETS` | `64` | Kept-alive upstream connections per backend |
| `MEDICURIA_EDGE_KEEPALIVE_MS` | `65000` | How long an idle HTTP/1.1 connection to the edge stays open (Node's own 5 s made each page load repeat its TLS handshakes) |
| `MEDICURIA_EDGE_STATIC_CACHE_CONTROL` | `public, max-age=31536000, immutable` | Cache header for `/_next/static/*` (build-hashed names) |

Also: the CA file is read once at start instead of synchronously on every proxied TLS request; hop-by-hop headers are stripped.
Compression is left to Next.js (`compress` defaults to on, gzip).

The web app itself (`apps/web/next.config.ts`) lets a browser keep `/fonts/*` and the pictures of the sign-in page for 30 days: a changed font or
picture gets a new file name. The hospital's seal on the sign-in page comes from `/api/public/hospital-seal?v=<mark of the picture>`, kept for a year
under that mark; a new seal has a new mark and shows within about a minute.

## Log verbosity and restarts

No DEBUG logging is configured in the compose files; logs are capped at 5 × 20 MB per container (`x-logs`). Restart policy stays
`unless-stopped`.

## Not done yet (needs an image build)

- AppCDS archive per service (`-XX:SharedArchiveFile`, created at image build with `-XX:ArchiveClassesAtExit`): ~30–40 % faster start-up.
- `spring.main.lazy-initialization` was not switched on: it moves start-up cost into the first patient request.

## Hot tier: the services staff use all day (owner request, 20 December 2026)

Consultation, triage, vital signs, wards, laboratory and imaging run in clinical-core; pharmacy in pharmacy-core; billing, cashier and gates in operations-core. These three get the largest heap and the G1 collector, which keeps garbage-collection pauses short at this size.

| Setting | Default | Meaning |
|---|---|---|
| `MEDICURIA_JVM_HOT_SERVICES` | `clinical-core operations-core pharmacy-core` | services in the hot tier |
| `MEDICURIA_JVM_HEAP_HOT` | `768m` | maximum heap per hot service |
| `MEDICURIA_JVM_HEAP_HOT_MIN` | `256m` | heap reserved at start, so the first clicks do not wait for the heap to grow |
| `MEDICURIA_JVM_CODE_CACHE_HOT` | `96m` | compiled-code cache |
| `MEDICURIA_JVM_GC_PAUSE_HOT_MS` | `100` | G1 pause target |

The priority tier (`MEDICURIA_JVM_PRIORITY_SERVICES`, default `portal-core staff-signin scheduling-core`) keeps 320m; every other service keeps 128m.

Memory budget at these defaults, worst case: 3 × 768m + 3 × 320m + about 14 × 128m ≈ 5.1 GB of heap, plus PostgreSQL shared buffers (1 GB) and roughly 100 MB of non-heap memory per JVM. That is the limit of an 8 GB host. On a 16 GB host, set `MEDICURIA_JVM_HEAP_HOT=1536m` and `MEDICURIA_PG_SHARED_BUFFERS=2GB`.

## Two copies of clinical-core and web (optional, `compose.scale.yaml`)

Add `-f compose.scale.yaml` last to the demo or live file list. It runs `clinical-core` and `web` twice each (`MEDICURIA_CLINICAL_REPLICAS`, `MEDICURIA_WEB_REPLICAS`, default 2).

**Routing.** No container name is fixed, so Docker DNS answers `clinical-core` and `web` with every running copy in rotating order. The TLS edge (`tls-edge.mjs`, Node `http.Agent` with keep-alive) and the web app's `fetch` resolve the name each time they open a connection, so new connections spread over the copies and a stopped copy drops out at once. This is connection-level spreading, not per-request balancing: a long-lived keep-alive socket stays on one copy. The loopback debug port `127.0.0.1:13000` of `web` is removed under this overlay (two copies cannot share it); browsers always come through the edge.

**Background work runs once.** `MEDICURIA_CLINICAL_BACKGROUND_WORKERS` (`org.medicuria.events.BackgroundWorkGate`):

| Value | Effect |
|---|---|
| `on` (default) | This copy always runs the outbox relays, the M10 reminder and M11 critical-result sweeps and the M12 worklist retry. Unchanged behaviour for a single copy. |
| `off` | API only. Another copy must run the work. |
| `leader` (set by the overlay) | Only the copy holding the PostgreSQL session advisory lock `medicuria.clinical-core.background` (`pg_try_advisory_lock`, one dedicated connection) runs it. Rechecked every `MEDICURIA_CLINICAL_BACKGROUND_LEADER_CHECK_SECONDS` (2–60, default 5). If the leader dies, PostgreSQL frees the lock with its session and the other copy takes over at its next check. Released on shutdown. |

An invalid value refuses start-up (`background_workers_setting_invalid`). A standby's outbox loops stay healthy (they record an idle round), so readiness does not fail on the copy that is waiting.

The gate is a second line of defence: outbox claims already use `FOR UPDATE SKIP LOCKED` with a lease and fence (`ClinicalOutboxDispatcher`), and the M10/M11/M12 sweeps claim with `SKIP LOCKED`, so a short overlap during takeover does not hand one row to two workers.

**Memory.** Each extra clinical-core copy costs one more hot-tier heap (`MEDICURIA_JVM_HEAP_HOT`, 768m) and its pool connections; check the budget above before using the overlay on an 8 GB host.

## Speed alarm (catch slowness before staff complain)

- **What is measured.** `apps/web/lib/speed-alarm.mjs`, installed from `apps/web/instrumentation.ts`, wraps the server-side `fetch` of the web BFF. Every call to a backend `/api/...` route is timed (until the response headers arrive) and kept in an in-process rolling window of one-minute buckets for 60 minutes (at most 300 routes and 2,000 samples per route per minute). Labels are route templates only: method plus path, with every segment that is not a lower-case word, a version (`v1`) or a module code (`M37`) replaced by `:id`, and no query string. No patient identifier is kept. Set `MEDICURIA_SPEED_ALARM_ENABLED=false` to switch it off.
- **How an administrator sees it.** `GET /api/reliability/speed` (signed-in staff session). The server exchanges the session for a reliability token and reads reliability-core's facility settings; that read requires the M40 health-read permission, so anyone without it gets 403. The answer holds `last5` and `last60` (overall and per route: count, p50, p95, p99, max, slowest first), the threshold in force, `alarm` (true while p95 over 5 minutes is above the limit) and `lastAlert`.
- **Alarm.** When p95 over the last 5 minutes is above `speed_alarm_p95_ms` (facility setting, default 1000 ms, M40-S01 settings screen) with at least 20 samples, one line `medicuria.speed_alarm {...}` is logged with the three slowest routes, and an M37 message (`templateRef` `M40_SPEED_ALARM`, severity critical) is sent. It is not sent again for `speed_alarm_repeat_minutes` (default 30). The M37 command id is derived from the facility and minute, so a retry never duplicates the message. The settings are picked up each time an administrator opens the report; until then the defaults apply.
- **M37 delivery** is configured like reliability-core's backup notices: `MEDICURIA_SPEED_ALARM_NOTIFY_ORIGIN`, `_TOKEN_ENDPOINT`, `_CLIENT_ID`, `_CLIENT_SECRET_FILE`, `_AUDIENCE`, `_RECIPIENT` (staff id or `role:KEY`) and `_FACILITY_ID`. Without them the alarm stays in the log and in the report only.
- **Java services.** No service includes `spring-boot-starter-actuator` today, so `http.server.requests` percentiles are not exposed. If actuator is added, expose it only on an internal management port: `management.server.port` bound to the internal network, `management.endpoints.web.exposure.include=health,metrics`, `management.metrics.distribution.percentiles.http.server.requests=0.5,0.95,0.99`. No external monitoring stack is needed.
