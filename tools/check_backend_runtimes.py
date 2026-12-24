#!/usr/bin/env python3
"""Every backend process runs on Spring Boot, and the web app holds no SQL.

ADR: docs/architecture/decisions/ADR-backend-shape-2026-12-13.md. Today's exceptions are frozen in
registers/backend-runtimes-baseline.json; the check fails on a new one, and on a baseline entry that no longer
exists (remove it in the same change: the list only shrinks).

Violations found:
  non-spring-main     a `main` method in services/*/src/main that never calls SpringApplication
  jdk-http-server     com.sun.net.httpserver used in services/*/src/main
  raw-jdbc            DriverManager used in services/*/src/main (use a pooled DataSource)
  web-sql             the web app opens PostgreSQL itself (imports `pg` or `postgres`)
  other-backend       a backend in another language (package.json or go.mod under services/)

Usage: python tools/check_backend_runtimes.py [--root DIR] [--write-baseline]
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

MAIN = re.compile(r'\bpublic\s+static\s+void\s+main\s*\(')
SPRING = re.compile(r'\bSpringApplication(?:Builder)?\b')
JDK_HTTP = re.compile(r'\bcom\.sun\.net\.httpserver\b')
DRIVER_MANAGER = re.compile(r'\bDriverManager\s*\.\s*getConnection\b')
WEB_PG = re.compile(r'''(?:from\s+|require\(\s*|import\(\s*|\)\(\s*)["'](?:pg|postgres|pg-pool)(?:/[^"']*)?["']|\bnew\s+(?:pg\.)?Pool\s*\(''')
WEB_SKIP = re.compile(r'(?:^|/)(?:__tests__|tests?|e2e)/|\.(?:test|spec)\.[cm]?[jt]sx?$')


def strip_comments(text: str) -> str:
    text = re.sub(r'/\*.*?\*/', ' ', text, flags=re.S)
    return re.sub(r'(?m)//[^\n]*', ' ', text)


# Finds Java programs that do not start with Spring Boot and web files that talk to the database directly. Comments are ignored.
def collect(root: Path) -> set[str]:
    found: set[str] = set()
    for jf in sorted(root.glob("services/*/src/main/java/**/*.java")):
        rel = jf.relative_to(root).as_posix()
        text = strip_comments(jf.read_text(encoding="utf-8", errors="replace"))
        if MAIN.search(text) and not SPRING.search(text):
            found.add(f"non-spring-main:{rel}")
        if JDK_HTTP.search(text):
            found.add(f"jdk-http-server:{rel}")
        if DRIVER_MANAGER.search(text):
            found.add(f"raw-jdbc:{rel}")
    web = root / "apps" / "web"
    for pattern in ("app/**/*", "lib/**/*", "instrumentation.ts", "middleware.ts"):
        for f in sorted(web.glob(pattern)):
            if not f.is_file() or f.suffix not in {".ts", ".tsx", ".js", ".mjs", ".cjs"}:
                continue
            rel = f.relative_to(root).as_posix()
            if WEB_SKIP.search(rel):
                continue
            if WEB_PG.search(strip_comments(f.read_text(encoding="utf-8", errors="replace"))):
                found.add(f"web-sql:{rel}")
    for f in sorted(root.glob("services/*/**/*.mjs")) + sorted(root.glob("services/*/**/*.js")):
        if "node_modules" not in f.parts and "src" not in f.parts:
            found.add(f"other-backend:{f.relative_to(root).as_posix()}")
    for marker in ("package.json", "go.mod"):
        for f in sorted(root.glob(f"services/*/**/{marker}")):
            if "node_modules" not in f.parts:
                found.add(f"other-backend:{f.relative_to(root).as_posix()}")
    return found


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--root", default=str(Path(__file__).resolve().parents[1]))
    ap.add_argument("--write-baseline", action="store_true")
    args = ap.parse_args()
    root = Path(args.root)
    path = root / "registers" / "backend-runtimes-baseline.json"
    found = collect(root)
    if args.write_baseline:
        path.write_text(json.dumps({"violations": sorted(found)}, indent=1) + "\n", encoding="utf-8")
        print(f"wrote {len(found)} baseline entries to {path.relative_to(root)}")
        return 0
    baseline = set(json.loads(path.read_text(encoding="utf-8"))["violations"]) if path.exists() else set()
    new, fixed = sorted(found - baseline), sorted(baseline - found)
    print(f"{len(found)} runtime exceptions, {len(baseline)} in baseline, {len(new)} new, {len(fixed)} fixed")
    for v in new:
        print(f"NEW    {v}")
    for v in fixed:
        print(f"FIXED  {v}  (remove it from {path.name})")
    return 1 if new or fixed else 0


if __name__ == "__main__":
    sys.exit(main())
