# MEDICURIA — Wiring Guide

## v3.0 — current draft, build first then certify

- **[Complete Wiring and Functional Acceptance Standard v3.0](MEDICURIA_WIRING_AND_FUNCTIONAL_ACCEPTANCE_STANDARD_v3.0.md)** — actionable source-backed startup, first-failing-link, cross-module, security and completion method.
- **[v3 executable inventory/checker](tools/wiring_v3.py)** — pure-Python standard-library checker, source-derived 41 screen/manifests, strict static evidence review and E2E `BLOCKED` rejection. Does **not** claim 40 working modules.
- **[41 starter manifests](manifests/)** — `SHARED.json` + `patient-registration.json`…`reliability-and-recovery.json`, all deliberately `NOT_VERIFIED` pending per-action real tests.
- **[Dependency candidates](dependencies.v3.json)** — architecture-derived, individually marked `PENDING_SOURCE_CONTRACT_REVIEW` until producer/consumer owners verify real endpoints/events.
- **[Self-tests](tests/test_wiring_v3.py)** — synthetic fixture tests of inventory invariants, route drift, negative proof and E2E `BLOCKED` behavior.
- **[v2.0 retained](MEDICURIA_WIRING_AND_FUNCTIONAL_COMPLETION_STANDARD_v2.0.md)** and its earlier checker/template under `tools/` and `manifests/` for history.

### Run from canonical repository root

```bash
python3 'wiring-guide/tools/wiring_v3.py' audit --mode structure
python3 -m unittest discover -s 'wiring-guide/tests' -p 'test_*.py'
# Not-yet-reviewed manifest: evidence gate must FAIL, not claim completion:
python3 'wiring-guide/tools/wiring_v3.py' audit --mode proof --module M01
# Browser step verification only, if actual synthetic E2E output exists:
python3 'wiring-guide/tools/wiring_v3.py' e2e-gate --summary e2e-synthetic-results/summary.json --required M01
```

**Safety:** `bash deploy/synthetic/e2e/up-e2e.sh` runs `down -v` on the disposable `medicuria-synthetic` Compose project. Never run it on production/valuable local volumes or real patient data. Testing requires actual services, authorization, PostgreSQL, browser, and evidence at an exact SHA. A static checker pass is not clinical acceptance.

**Ownership:** Original Claude M01–M13/M21–M27; Newest Claude M14–M20/M28–M40; integration lead P03/shared only; Codex no domain modules. All 40 authorized for implementation, no clinical safety bypasses. No historical branch deletion, force-push or code loss.

**PR:** [#429](https://github.com/Opesware-Technologies/medicuria/pull/429) — remains draft until exact-head CI and review; do not equate push with merge.