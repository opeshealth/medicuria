# Source documents (reference only)

**Status from 13 December 2026:** the documents in this folder are reference sources. They are not the current specification. Decisions live in [docs/spec/](../spec/README.md), which wins over everything here (after the owner's own words and `AGENTS.md`).

## Why these files are not edited

CI reads several of them byte for byte:

- `MEDICURIA_Platform_Architecture_v2.1.md` and `MEDICURIA_UIUX_Master_v1.1.md`: `tools/verify_spec_extraction.py` checks 1,112 extracted requirements in `registers/acceptance/specifications/*.json` against exact line numbers and verbatim text. Adding even one line (for example a banner) would break every quote. Other readers include `tools/verify_status_matrix.py`, `tests/unified_workspace_navigation.test.mjs` (module icons from UI/UX v1.1), `tests/ui_all_specific_contracts.test.mjs`, `tests/test_production_completion_ownership.py`, two checkpoint tests and the deployment-manager inventory scanner.
- `MEDICURIA_STABLE_RELEASE_POLICY_2026-11-06.md`: read by `tests/stack_stable_policy.test.mjs`.
- `health-programmes/`: read by `tools/verify_health_programmes.py` and the programmes exchange CI.

So their status is written here, not inside them. Do not edit, move or banner them without changing the CI readers in the same pull request.

## What each file is now

| File | Status | Where the current decisions are |
|---|---|---|
| `MEDICURIA_Platform_Architecture_v2.1.md` (23 October 2026) | Reference. Still describes data, concurrency, audit, offline and clinical safety rules that the spec keeps. Its technology table (Kafka, Debezium, Redis, Kong, Kubernetes) and multi-cell default topology are superseded | [01-architecture.md](../spec/01-architecture.md), [02-api.md](../spec/02-api.md) |
| `MEDICURIA_UIUX_Master_v1.1.md` (27 October 2026) | Reference for what each screen contains (fields, actions), workflows and prints. Its look, role homes and 261-screen count are superseded | [03-ui.md](../spec/03-ui.md), [05-modules/](../spec/05-modules/README.md) |
| `MEDICURIA_Master_Styling_v3.0.md` (5 December 2026) | Folded into 03-ui; still linked from `AGENTS.md` as the token source. Not read by CI (comment only); may be archived once `AGENTS.md` points at 03-ui | [03-ui.md](../spec/03-ui.md) |
| `MEDICURIA_STABLE_RELEASE_POLICY_2026-11-06.md` (6 November 2026) | Reference for version pins. Its Kafka, Keycloak, Redis and gateway targets are not used | [01-architecture.md](../spec/01-architecture.md) §1 |
| `health-programmes/` (OHN v2.0, 3 December 2026) | The owner's programme specification, kept unchanged | [05-modules/health-programmes.md](../spec/05-modules/health-programmes.md) |
