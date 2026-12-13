# MEDICURIA — Two-Claude Navigation Execution Orders

> **Historical record (13 December 2026).** This file no longer gives instructions. The current rules are in [AGENTS.md](../../AGENTS.md) and the current specification starts at [docs/spec/README.md](../../docs/spec/README.md). Kept because it records the earlier work orders.

**Current main snapshot:** `17c45012452f92b0da160dd74367c426d1085249`. Owner assignment follows `registers/production-completion-ownership-40-v1.json` `workerPools` exactly. This folder is for **navigation/functionality wiring**, not certification. It does not itself start Claude runners.

- [ORIGINAL_CLAUDE.md](ORIGINAL_CLAUDE.md) — 20 modules, 114 module screens (M01–M13, M21–M27).
- [NEWEST_CLAUDE.md](NEWEST_CLAUDE.md) — 20 modules, 135 module screens (M14–M20, M28–M40).
- [dispatch.json](dispatch.json) — exact 10 sequential worker queues per Claude and every owned canonical screen ID. All statuses are `NOT_VERIFIED` and no workers have been started by these documents.

**Total:** 40 modules / 249 module screens + 12 P03 shared screens = 261. P03 owns the shared routing shell and integration gates only, not domain modules. Historical branches and source must be preserved. M18/M19 review required for open navigation PR [#430](https://github.com/Opesware-Technologies/medicuria/pull/430); wiring guide v3 remains unmerged in [#429](https://github.com/Opesware-Technologies/medicuria/pull/429).

**Definition of a wired screen:** authorized shell→correct task with distinct URL state, action→real services, safe patient/encounter/facility context, back/refresh/history, EN/FR, mobile and keyboard, denied/offline/expired, cross-module continuation, and exact-head browser evidence. Formal certification begins after the complete application is functionally integrated; no safety gate is disabled during construction.
