"""`path` in registers/canonical-screens.json must equal the route in the generated web catalogue.

Fails when the two drift apart. Repair with: python tools/sync_canonical_screen_paths.py --write
"""
import copy
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("sync_paths", ROOT / "tools/sync_canonical_screen_paths.py")
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)

REGISTER = json.loads(sync.REGISTER.read_text(encoding="utf-8"))
ROUTES = sync.catalog_routes(json.loads(sync.CATALOG.read_text(encoding="utf-8")))


def test_register_paths_equal_catalogue_routes():
    problems = sync.differences(REGISTER, ROUTES)
    assert problems == [], problems[:10]


def test_paths_agree_with_the_route_register():
    routes = {r["screen_id"]: r["route"] for r in json.loads((ROOT / "registers/screen-routes.json").read_text(encoding="utf-8"))["screens"]}
    wrong = [s["id"] for s in REGISTER["screen_register"] if routes.get(s["id"]) != s["path"]]
    assert wrong == [], wrong[:10]


def test_no_path_is_a_coded_address():
    coded = [s["id"] for s in REGISTER["screen_register"] if s["id"] in s["path"]]
    assert coded == [], coded[:10]


def test_check_catches_a_changed_path_in_any_copy():
    for key in ("screen_register", "screens", "byId"):
        broken = copy.deepcopy(REGISTER)
        sync.apply(broken, ROUTES)
        record = broken["byId"]["M01-S01"] if key == "byId" else broken[key][20]
        record["path"] = "/workforce/somewhere/else"
        assert any(record["id"] in p for p in sync.differences(broken, ROUTES)), key


def test_check_catches_a_screen_missing_from_either_side():
    fixed = copy.deepcopy(REGISTER)
    sync.apply(fixed, ROUTES)
    fewer = dict(ROUTES)
    fewer.pop("M01-S01")
    assert any("not in the catalogue" in p for p in sync.differences(fixed, fewer))
    assert any("not in the register" in p for p in sync.differences(fixed, {**ROUTES, "M99-S99": "/workforce/x/y"}))


if __name__ == "__main__":
    failed = 0
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            try:
                fn()
                print("PASS", name)
            except AssertionError as e:
                failed += 1
                print("FAIL", name, str(e)[:600])
    raise SystemExit(1 if failed else 0)
