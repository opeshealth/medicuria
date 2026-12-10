#!/usr/bin/env python3
"""Keep `path` in registers/canonical-screens.json equal to the route in the generated catalogue.

The catalogue (apps/web/lib/app-shell/catalog.json) is what the web app routes from. The register carries the
same screen three times (screen_register, screens, byId); all three are kept in step.

  sync_canonical_screen_paths.py --check   exit 1 and list every difference (changes nothing)
  sync_canonical_screen_paths.py --write   rewrite `path` only; no other field is touched

A path is an address. Changing it says nothing about whether a screen is built, tested or accepted.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REGISTER = ROOT / "registers/canonical-screens.json"
CATALOG = ROOT / "apps/web/lib/app-shell/catalog.json"


def catalog_routes(catalog):
    """{screen id: route} from the catalogue; a screen listed twice with different routes is an error."""
    routes = {}
    entries = list(catalog["shared"]["screens"])
    for group in catalog["groups"]:
        for module in group["modules"]:
            entries.extend(module["screens"])
    for entry in entries:
        if routes.setdefault(entry["id"], entry["route"]) != entry["route"]:
            raise ValueError(f"catalogue lists {entry['id']} with two routes")
    return routes


def copies(register):
    """Every copy of every screen record in the register, as (where, record)."""
    for key in ("screen_register", "screens"):
        for record in register.get(key, []):
            yield key, record
    for sid, record in register.get("byId", {}).items():
        if record.get("id") != sid:
            raise ValueError(f"byId key {sid} holds record {record.get('id')}")
        yield "byId", record


def differences(register, routes):
    problems = []
    ids = [s["id"] for s in register["screen_register"]]
    for sid in sorted(set(ids) - set(routes)):
        problems.append(f"{sid}: in the register but not in the catalogue")
    for sid in sorted(set(routes) - set(ids)):
        problems.append(f"{sid}: in the catalogue but not in the register")
    for key in ("screens", "byId"):
        if key in register and sorted(register[key] if key == "byId" else [s["id"] for s in register[key]]) != sorted(ids):
            problems.append(f"{key}: does not hold the same screens as screen_register")
    for where, record in copies(register):
        want = routes.get(record["id"])
        if want is not None and record.get("path") != want:
            problems.append(f"{record['id']} ({where}): path {record.get('path')!r} but the catalogue routes to {want!r}")
    return problems


def apply(register, routes):
    changed = 0
    for _, record in copies(register):
        want = routes.get(record["id"])
        if want is not None and record.get("path") != want:
            record["path"] = want
            changed += 1
    return changed


def main(argv):
    if argv not in (["--check"], ["--write"]):
        print(__doc__)
        return 2
    register = json.loads(REGISTER.read_text(encoding="utf-8"))
    routes = catalog_routes(json.loads(CATALOG.read_text(encoding="utf-8")))
    if argv == ["--write"]:
        changed = apply(register, routes)
        REGISTER.write_text(json.dumps(register, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"canonical screen paths: {changed} value(s) rewritten")
    problems = differences(register, routes)
    for problem in problems[:40]:
        print(problem)
    if problems:
        print(f"{len(problems)} difference(s); run: python tools/sync_canonical_screen_paths.py --write")
        return 1
    print(f"canonical screen paths match the catalogue for {len(routes)} screens")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
