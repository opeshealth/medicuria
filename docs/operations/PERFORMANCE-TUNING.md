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
| `MEDICURIA_EDGE_STATIC_CACHE_CONTROL` | `public, max-age=31536000, immutable` | Cache header for `/_next/static/*` (build-hashed names) |

Also: the CA file is read once at start instead of synchronously on every proxied TLS request; hop-by-hop headers are stripped.
Compression is left to Next.js (`compress` defaults to on, gzip).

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
