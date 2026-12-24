#!/usr/bin/env python3
"""Module boundaries: every backend package and table has one owner, and modules do not reach into each other.

ADR: docs/architecture/decisions/ADR-backend-shape-2026-12-13.md. Registry: registers/module-boundaries.d/*.json.
Today's violations are frozen in registers/module-boundaries-baseline.json. The check fails when
  - a violation appears that is not in the baseline (new code broke a boundary), or
  - the baseline lists a violation that no longer exists (remove it in the same change: the list only shrinks).

Violations found:
  unregistered-service  a service with Java code has no registry file
  bad-deployable        a registry file names a deployable outside the six (plus "library")
  unowned-package       a Java package matches no kernel, module or legacy entry
  unowned-table         a migration creates a table no entry owns
  foreign-sql           Java in one module names another module's table in SQL
  foreign-import        Java in one module imports another module's class outside its `api` package
  undeclared-dependency an `api` import of a module that is not in dependsOn
  cross-db-grant        a source-authority grant lets one service read another service's database

Usage: python tools/check_module_boundaries.py [--root DIR] [--write-baseline] [--report]
"""
from __future__ import annotations

import argparse
import fnmatch
import json
import re
import sys
from pathlib import Path

DEPLOYABLES = {"clinical", "operations", "identity", "evidence", "portal", "platform", "library"}
KERNEL, LEGACY = "kernel", "legacy"
CREATE_TABLE = re.compile(r'create\s+(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?("?[a-z_][a-z0-9_]*"?(?:\."?[a-z_][a-z0-9_]*"?)?)', re.I)
SQL_TABLE = re.compile(r'\b(?:from|join|into|update|table)\s+("?[a-z_][a-z0-9_]*"?(?:\."?[a-z_][a-z0-9_]*"?)?)', re.I)
PACKAGE = re.compile(r'^\s*package\s+([\w.]+)\s*;', re.M)
IMPORT = re.compile(r'^\s*import\s+(?:static\s+)?(org\.medicuria\.[\w.]+?)(?:\.\*)?\s*;', re.M)


def norm(name: str) -> str:
    name = name.replace('"', '').lower()
    return name[len("public."):] if name.startswith("public.") else name


def literal_chars(pattern: str) -> int:
    return len(pattern.replace("*", "").replace("?", ""))


class Service:
    def __init__(self, data: dict, path: Path):
        self.name = data["service"]
        self.deployable = data.get("deployable", "")
        self.path = path
        self.pkg_owner: list[tuple[str, str]] = []   # (package prefix, owner)
        self.tab_owner: list[tuple[str, str]] = []   # (fnmatch pattern, owner)
        self.depends: dict[str, set[str]] = {}
        for owner, entry in ((KERNEL, data.get("kernel", {})), (LEGACY, data.get("legacy", {}))):
            self.pkg_owner += [(p, owner) for p in entry.get("packages", [])]
            self.tab_owner += [(norm(t), owner) for t in entry.get("tables", [])]
        for module in data.get("modules", []):
            code = module["code"]
            self.pkg_owner += [(p, code) for p in module.get("packages", [])]
            self.tab_owner += [(norm(t), code) for t in module.get("tables", [])]
            self.depends[code] = set(module.get("dependsOn", []))

    def package_owner(self, package: str) -> str | None:
        best = None
        for prefix, owner in self.pkg_owner:
            exact = prefix.startswith("=")
            prefix = prefix.lstrip("=")
            if package == prefix or (not exact and package.startswith(prefix + ".")):
                if best is None or len(prefix) > len(best[0]):
                    best = (prefix, owner)
        return best[1] if best else None

    def table_owner(self, table: str) -> str | None:
        best = None
        for pattern, owner in self.tab_owner:
            if fnmatch.fnmatchcase(table, pattern) or ("." not in pattern and "." in table and fnmatch.fnmatchcase(table.split(".", 1)[1], pattern) and pattern != "*"):
                if best is None or literal_chars(pattern) > literal_chars(best[0]):
                    best = (pattern, owner)
        return best[1] if best else None


def strip_comments(java: str) -> str:
    java = re.sub(r'/\*.*?\*/', ' ', java, flags=re.S)
    return re.sub(r'//[^\n]*', ' ', java)


def string_literals(java: str) -> str:
    blocks = re.findall(r'"""(.*?)"""', java, flags=re.S)
    rest = re.sub(r'"""(.*?)"""', ' ', java, flags=re.S)
    plain = re.findall(r'"((?:[^"\\\n]|\\.)*)"', rest)
    return "\n".join(blocks + plain)


# Reads which module owns which package and table, then finds every use of another module that does not go through its api package.
def collect(root: Path) -> tuple[set[str], list[str]]:
    violations: set[str] = set()
    notes: list[str] = []
    reg_dir = root / "registers" / "module-boundaries.d"
    services: dict[str, Service] = {}
    for f in sorted(reg_dir.glob("*.json")):
        data = json.loads(f.read_text(encoding="utf-8"))
        svc = Service(data, f)
        services[svc.name] = svc
        if svc.deployable not in DEPLOYABLES:
            violations.add(f"bad-deployable:{svc.name}:{svc.deployable}")
    codes: dict[str, str] = {}
    for svc in services.values():
        for code in svc.depends:
            if code in codes:
                violations.add(f"duplicate-module-code:{code}:{codes[code]}:{svc.name}")
            codes[code] = svc.name
    code_service = codes

    for service_dir in sorted((root / "services").iterdir()):
        java_root = service_dir / "src" / "main" / "java"
        if not java_root.is_dir():
            continue
        svc = services.get(service_dir.name)
        if svc is None:
            violations.add(f"unregistered-service:{service_dir.name}")
            continue
        # tables
        tables: dict[str, str | None] = {}
        mig = service_dir / "db" / "migration"
        for sql in sorted(mig.glob("*.sql")) if mig.is_dir() else []:
            for m in CREATE_TABLE.finditer(sql.read_text(encoding="utf-8", errors="replace")):
                t = norm(m.group(1))
                owner = svc.table_owner(t)
                tables[t] = owner
                if t.split(".")[-1] not in {x.split(".")[-1] for x in tables if x != t}:
                    pass
                if owner is None:
                    violations.add(f"unowned-table:{svc.name}:{t}")
        short = {}
        for t, owner in tables.items():
            short.setdefault(t.split(".")[-1], set()).add(owner)
        # java
        for jf in sorted(java_root.rglob("*.java")):
            rel = jf.relative_to(root).as_posix()
            text = strip_comments(jf.read_text(encoding="utf-8", errors="replace"))
            pm = PACKAGE.search(text)
            package = pm.group(1) if pm else ""
            owner = svc.package_owner(package)
            if owner is None:
                violations.add(f"unowned-package:{svc.name}:{package}")
                continue
            if owner in (KERNEL, LEGACY):
                continue
            for m in SQL_TABLE.finditer(string_literals(text)):
                t = norm(m.group(1))
                owners = {tables[t]} if t in tables else short.get(t.split(".")[-1], set())
                for t_owner in owners:
                    if t_owner and t_owner not in (owner, KERNEL):
                        violations.add(f"foreign-sql:{svc.name}:{owner}->{t_owner}:{t}:{rel}")
            for m in IMPORT.finditer(text):
                target = m.group(1)
                target_pkg = target.rsplit(".", 1)[0] if target[target.rfind(".") + 1:][:1].isupper() else target
                if re.search(r'\.[A-Z]', target):
                    target_pkg = target[: re.search(r'\.[A-Z]', target).start()]
                t_owner = svc.package_owner(target_pkg)
                if t_owner is None:
                    other = next((s for s in services.values() if s is not svc and s.package_owner(target_pkg)), None)
                    if other is not None and other.deployable != "library":
                        violations.add(f"foreign-import:{svc.name}:{owner}->{other.name}:{target}:{rel}")
                    continue
                if t_owner in (KERNEL, owner):
                    continue
                if t_owner == LEGACY:
                    violations.add(f"foreign-import:{svc.name}:{owner}->legacy:{target}:{rel}")
                elif ".api." in target_pkg + "." :
                    if t_owner not in svc.depends.get(owner, set()):
                        violations.add(f"undeclared-dependency:{svc.name}:{owner}->{t_owner}:{rel}")
                else:
                    violations.add(f"foreign-import:{svc.name}:{owner}->{t_owner}:{target}:{rel}")
    for grant in sorted(root.glob("services/*/db/source-authority/*.sql")):
        violations.add(f"cross-db-grant:{grant.relative_to(root).as_posix()}")
    notes.append(f"{len(services)} registry files, {len(code_service)} modules")
    return violations, notes


# Fails on a new breach, and on a repaired one still in the baseline: the baseline only shrinks.
def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--root", default=str(Path(__file__).resolve().parents[1]))
    ap.add_argument("--write-baseline", action="store_true")
    ap.add_argument("--report", action="store_true", help="print a count per kind and per module pair")
    args = ap.parse_args()
    root = Path(args.root)
    baseline_path = root / "registers" / "module-boundaries-baseline.json"
    found, notes = collect(root)
    if args.write_baseline:
        baseline_path.write_text(json.dumps({"violations": sorted(found)}, indent=1) + "\n", encoding="utf-8")
        print(f"wrote {len(found)} baseline entries to {baseline_path.relative_to(root)}")
        return 0
    baseline = set(json.loads(baseline_path.read_text(encoding="utf-8"))["violations"]) if baseline_path.exists() else set()
    new, fixed = sorted(found - baseline), sorted(baseline - found)
    if args.report:
        kinds: dict[str, int] = {}
        for v in found:
            kinds[v.split(":")[0]] = kinds.get(v.split(":")[0], 0) + 1
        for k, n in sorted(kinds.items()):
            print(f"{k:24} {n}")
    for n in notes:
        print(n)
    print(f"{len(found)} violations, {len(baseline)} in baseline, {len(new)} new, {len(fixed)} fixed")
    for v in new:
        print(f"NEW    {v}")
    for v in fixed:
        print(f"FIXED  {v}  (remove it from {baseline_path.name})")
    return 1 if new or fixed else 0


if __name__ == "__main__":
    sys.exit(main())
