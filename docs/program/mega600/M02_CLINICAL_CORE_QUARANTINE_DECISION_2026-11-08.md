# M02 duplicate scheduling slice: clinical-core V012-V014 versus scheduling-core (decision record, 2026-11-08)

Status: engineering decision by the audit worker; not a clinical or security approval. Reviewable and reversible.

## Finding
Two scheduling implementations exist on main:

| | clinical-core quarantined slice | scheduling-core (authoritative) |
|---|---|---|
| Schema | `V012__appointment_reservation_quarantine.sql`, `V013__appointment_restricted_audit_quarantine.sql`, `V014__appointment_idempotency_quarantine.sql`; tables `medicuria_appointment_*_quarantine` | `services/scheduling-core/db/migration/V001-V008`, schema `medicuria_schedule` |
| Code | Java package `org.medicuria.scheduling` in `services/clinical-core/src/main/java/org/medicuria/scheduling` (81 classes, mocked-JDBC tests) | `services/scheduling-core` service, signed-JWT controller tests, PG18 CI |
| Authority | no GRANT, no policy, no runtime-authority overlay | restricted runtime role, FORCE RLS |
| Reachable | nothing outside its own package references it; no endpoint | served through `/api/scheduling/proxy` (`MEDICURIA_SCHEDULING_API_ORIGIN`) |

## Decision
1. scheduling-core is the single M02 implementation. The clinical-core slice is NOT extended.
2. The slice is NOT deleted in this change: V012-V014 are applied by every clinical-core CI lane and may already exist in deployed databases (removing migrations would break checksum/ordering history, and nothing proves no environment holds rows). Deleting 81 classes plus their tests is a larger reviewable change that needs the owner's consent.
3. The slice is fenced by `tests/test_clinical_core_scheduling_quarantine_fence.py` (wired in `.github/workflows/m02-quarantine-fence.yml`): migrations carry no GRANT/CREATE POLICY and only `*_quarantine` tables; no overlay mentions appointment tables; no code outside the package imports it and the package exposes no endpoint; the scheduling BFF targets scheduling-core.

## Open (for the owner)
Retire the slice: add a forward migration `DROP TABLE ..._quarantine` only after confirming no environment contains rows, then delete the package and `tools/appointment_migration_gate.py`, `tests/test_v300_appointment_*`. Until then the fence test keeps the duplicate inert.
