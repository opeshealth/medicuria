# M02 appointments and resource scheduling - MEGA-600 handoff (Issue #81)

**Source-engineering only.** Not hospital deployment, certification or clinical acceptance. Branch `work/claude-mega-m02-2026-11-07`, based on `main` `3eb2894`. Not self-merged.
Machine-readable matrix: `registers/mega600/M02.json` (validated by `tests/test_mega600_registers.py`). **12 of 30 checkpoints verified; 30/30 is not claimed.**

## 1. What already existed (inventory first; nothing rebuilt)
| Area | Existing source | State found |
|---|---|---|
| Service | `services/scheduling-core` (Spring Boot 4.1.2, Java 25): store, API, OIDC resource-server admission | real service; resources, slots, appointments, waitlist, command idempotency, audit, outbox |
| Database | `scheduling-core/db/migration/V001-V003` | 8 FORCE-RLS tables, slot exclusion constraint, one active appointment per slot, transition trigger, immutable audit |
| Tests | `SchedulingPgIntegrationTest` (5 tests), `tests/m02_scheduling_openapi.test.mjs`, `tests/m02_scheduling_web.test.mjs` | sequential, single cell |
| API | `contracts/openapi/synqoria-m02-scheduling-v1.yaml` | route/response parity test present |
| Web | `components/scheduling/SchedulingWorkbench.tsx`, `lib/scheduling/*`, `/workforce/scheduling` | M02-S01..S05 `source_api_workflow_ci_verified_unaccepted` |
| CI | `m02-scheduling-pg18.yml` (Java 25 and 27), `m02-scheduling-web.yml` | present |
| Overlap | quarantined clinical-core appointment slice (V012-V014, `org.synqoria.scheduling`, 81 files) | earlier, JDK-only; overlaps the live service; left untouched |
| History | every branch and closed PR head is in `main` (PR #65 manifest) | nothing to recover |

M02 is the most complete of the modules examined so far; most checkpoints are satisfied by reuse and the gaps are real functional ones.

## 2. What this PR adds
* `SchedulingConcurrencyIsolationIntegrationTest` (7 tests) against real PostgreSQL 18.6 as the restricted runtime role: 12-way concurrent booking of one slot (exactly one wins, losers are conflicts, no stray audit or outbox rows); 6 concurrent reschedules into one slot (exactly one); cancel and no-show free the slot and terminal states are final; another cell or facility cannot read, book, transition or reschedule, and the same idempotency key in two cells is independent; every action needs exactly its own permission; unknown collections and oversized limits are refused; proofs of another patient or another cell are unusable.
* `m02-scheduling-pg18.yml`: runs the new class and the register validator. `tests/test_mega600_registers.py`, `registers/mega600/M02.json`.
* **No production code, migration, contract or screen was changed**; no source-confirmed gap was small and safe enough to fill without a clinical or integration decision.

## 3. Verification evidence
* Local: PostgreSQL 18.6 container, Java 25, Maven: **12 tests, 0 failures** (5 existing + 7 new).
* `tests/m02_scheduling_openapi.test.mjs` + `tests/m02_scheduling_web.test.mjs`: 5/5 pass. (On a Windows checkout with CRLF line endings one contract assertion fails because it matches `\n`; that is a line-ending artifact, not a defect - it passes with the repository's LF endings used by CI.)
* CI results for the head are attached to the PR.

## 4. Checkpoint matrix (full text in the JSON)
| Status | Count | Checkpoints |
|---|---|---|
| verified_new | 9 | 01, 02, 03, 05, 07, 12, 14, 21, 28 |
| verified_reused | 3 | 08, 25, 26 |
| partial | 13 | 04, 06, 09, 10, 11, 13, 15, 17, 22, 23, 24, 29, 30 |
| gap_confirmed | 4 | 16, 18, 19, 20 |
| unverified | 1 | 27 |

## 5. Confirmed gaps and dependencies (not implemented on purpose)
1. **Staff shift and qualification** (16) and the live roster check (6): scheduling admission trusts the JWT only; needs the roster feed and the P03 verified session.
2. **Referral, encounter and override integration** (18, 19, 20): no contracts with M16, M04 or a governance workflow exist.
3. **Recurrence and facility time zone** (15), **multi-resource capacity** (11), **cursor pagination** (23), **proxy/consent disclosure** (13).
4. **Overlapping quarantined appointment slice** in clinical-core (4): needs a consolidation decision.
5. Reminders (M37) and printable appointment documents were not verified (22).

No hospital release, certification or clinical acceptance is implied.
