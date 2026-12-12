"""Current-state invariants for the historical v0.17-v0.25 checkpoint tests.

Those tests were written when every screen was locked and the ledger stood at their own version.
Their evidence assertions still hold and are kept in each file. Only the point-in-time facts moved
on, so they are checked here against the live registers: register shape, and the release gates
(no clinical review, no acceptance, not certified) which must never have advanced by source alone.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _load(rel):
    return json.loads((ROOT / rel).read_text(encoding="utf-8"))


def assert_release_gates_closed():
    ledger = _load("registers/batch-ledger.json")
    assert ledger["release_status"] == "NOT_CERTIFIED"
    assert ledger["version"] == _load("registers/phases.json")["version"]
    modules = _load("registers/module-status-matrix.json")
    assert modules["version"] == ledger["version"]
    screens = _load("registers/screen-status-matrix.json")
    assert isinstance(screens["version"], str) and screens["version"]
    canonical = _load("registers/canonical-screens.json")
    assert len(modules["items"]) == 40
    # Approved screens are added over time (261 at these checkpoints); the status matrix covers exactly the canonical register.
    assert len(screens["items"]) == canonical["total_screens"] == len(canonical["screen_register"]) >= 261
    assert {s["id"] for s in screens["items"]} == {s["id"] for s in canonical["screen_register"]}
    for item in modules["items"] + screens["items"]:
        assert not item["clinically_reviewed"] and not item["accepted"], item["id"]
    byid = {b["id"]: b for b in ledger["batches"]}
    assert byid["P05-B0027"]["status"].startswith("blocked"), "P05-B0027 must stay blocked"


def assert_workspace_versions_aligned():
    ux = _load("packages/ux-core/package.json")["version"]
    for app in ("web", "staff-mobile", "patient-mobile"):
        assert _load(f"apps/{app}/package.json")["dependencies"]["@medicuria/ux-core"] == ux, app
