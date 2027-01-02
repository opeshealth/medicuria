#!/usr/bin/env python3
"""The one check before a piece of work is called ready. It looks at what changed and runs only what that needs.

  python tools/check.py                 everything that changed against origin/main
  python tools/check.py --list          show what would run, and stop
  python tools/check.py --service clinical-core --service hr-payroll-core     compile these services
  python tools/check.py --web           type check of the web app and all its tests
  python tools/check.py --base HEAD     only what is not committed yet

Java is compiled in a container from a copy in memory: nothing is written into the folder, one container at a time.
Tests with a real database are not here: python tools/local_ci.py runs the repository's own workflow jobs for a commit.
Exit 0 only when every step passed. A step that could not run is NOT RUN and is never a pass.
"""
from __future__ import annotations
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MAVEN = "maven:3.9-eclipse-temurin-25"
NODE = "node:26-bookworm"
NEEDS_DATABASE = "MEDICURIA_POSTGRES_INTEGRATION"
ON_LINUX = {"tests/release_deploy.test.mjs", "tests/hospital_mode_deploy.test.mjs"}
REGISTERS = ["check_duplicate_migration_versions.py", "check_migration_order.py", "check_module_boundaries.py", "check_hardcoded_settings.py", "check_backend_runtimes.py"]


def lines(*cmd: str) -> list[str]:
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    return [x for x in r.stdout.splitlines() if x] if r.returncode == 0 else []


def changed(base: str) -> list[str]:
    return sorted({*lines("git", "diff", "--name-only", base), *lines("git", "ls-files", "--others", "--exclude-standard")})


def services_of(files: list[str]) -> list[str]:
    found = {m[1] for f in files if (m := re.match(r"services/([^/]+)/(?:src/|pom\.xml)", f))}
    return sorted(s for s in found if (ROOT / "services" / s / "pom.xml").exists())


def web_tests(files: list[str]) -> list[str]:
    """Tests that changed, and tests that name a changed web file."""
    names = {f for f in files if f.startswith("apps/web/") and not f.startswith("apps/web/public/")}
    out = {f for f in files if re.fullmatch(r"tests/[^/]+\.test\.mjs", f) and (ROOT / f).exists()}
    stems = {n.removeprefix("apps/web/") for n in names}
    for t in (ROOT / "tests").glob("*.test.mjs"):
        if stems and any(s in (text := t.read_text(encoding="utf-8", errors="replace")) or s.rsplit(".", 1)[0] in text for s in stems):
            out.add(f"tests/{t.name}")
    return sorted(out)


def compile_command(service: str) -> list[str]:
    pom = (ROOT / "services" / service / "pom.xml").read_text(encoding="utf-8")  # some compile the source of a neighbour too
    near = " ".join(f"services/{n}" for n in sorted(set(re.findall(r"\.\./([a-z][a-z-]+)/", pom))) if (ROOT / "services" / n).is_dir())
    inside = (f"cd /src && tar --exclude=target -cf - services/{service} {near} contracts registers | tar -xf - -C /w && cd /w/services/{service} && "
              "mvn -o -q -B -DskipTests test-compile >/tmp/o 2>&1; r=$?; grep -E 'ERROR' /tmp/o | grep -vE 'Help|[Rr]e-run|full stack' | sort -u | cut -c1-300 | head -40; exit $r")
    return ["docker", "run", "--rm", "--name", f"medicuria-check-{service}", "-m", "2500m", "--tmpfs", "/w:size=900m", "--tmpfs", "/tmp:size=300m",
            "-v", f"{ROOT.as_posix()}:/src:ro", "-v", f"{(Path.home() / '.m2').as_posix()}:/root/.m2", MAVEN, "bash", "-c", inside]


def plan(a: argparse.Namespace) -> list[tuple[str, list[str], str]]:
    """(name, command, folder)"""
    asked = a.service or a.web
    files = [] if asked else changed(a.base)
    web = a.web or any(f.startswith(("apps/web/", "packages/")) for f in files)
    tests = [f"tests/{t.name}" for t in sorted((ROOT / "tests").glob("*.test.mjs"))] if a.web else web_tests(files)
    py = [f for f in files if re.fullmatch(r"tests/test_[^/]+\.py", f) and (ROOT / f).exists()]
    steps = []
    if not asked:
        steps += [("tracker", [sys.executable, "tools/tracker.py", "verify", "--base", "origin/main"], ".")]
        steps += [(t.removesuffix(".py"), [sys.executable, f"tools/{t}"], ".") for t in REGISTERS]
        steps += [(f, [sys.executable, f], ".") for f in py]
    if web:
        steps.append(("web types", ["node", "--max-old-space-size=3000", "../../node_modules/typescript/bin/tsc", "--noEmit", "-p", "tsconfig.json", "--incremental", "false"], "apps/web"))
    slow = [t for t in tests if os.name == "nt" and t in ON_LINUX]  # thousands of shell commands: half an hour on Windows, minutes on Linux
    tests = [t for t in tests if t not in slow]
    if os.environ.get("MEDICURIA_POSTGRES_INTEGRATION") != "1":  # named, never counted as passed: their workflows start the database
        need = [t for t in tests if NEEDS_DATABASE in (ROOT / t).read_text(encoding="utf-8")]
        tests = [t for t in tests if t not in need]
        if need:
            print(f"NOT RUN {len(need)} tests that need a database: python tools/local_ci.py --only <workflow>\n" + "\n".join("    " + t for t in need))
    steps += [(f"{t} on Linux", ["docker", "run", "--rm", "--name", "medicuria-check-linux", "-m", "700m", "--tmpfs", "/tmp:exec,size=400m",
                                 "-v", f"{ROOT.as_posix()}:/src:ro", "-w", "/src", NODE, "node", "--test", "--test-timeout=1400000", t], ".") for t in slow]
    for i in range(0, len(tests), 100):  # the Windows command line is short
        steps.append((f"web tests {i + 1}-{min(i + 100, len(tests))} of {len(tests)}", ["node", "--test", "--test-concurrency=2", "--test-timeout=300000", *tests[i:i + 100]], "."))
    steps += [(f"compile {s}", compile_command(s), ".") for s in (a.service or services_of(files))]
    return steps


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--base", default="origin/main")
    p.add_argument("--service", action="append", default=[])
    p.add_argument("--web", action="store_true")
    p.add_argument("--list", action="store_true")
    a = p.parse_args()
    steps, bad = plan(a), []
    if a.list:
        print("\n".join(n for n, _, _ in steps) or "nothing to check")
        return 0
    for name, cmd, where in steps:
        if not shutil.which(cmd[0]) and not Path(cmd[0]).exists():
            print(f"NOT RUN {name}: {cmd[0]} is not on this computer")
            bad.append(name)
            continue
        began = time.time()
        r = subprocess.run(cmd, cwd=ROOT / where, capture_output=True, text=True, encoding="utf-8", errors="replace", env={**os.environ, "MSYS_NO_PATHCONV": "1"})
        print(f"{'passed ' if r.returncode == 0 else 'FAILED '} {name} ({time.time() - began:.0f} s)")
        if r.returncode:
            bad.append(name)
            text = (r.stdout + r.stderr).splitlines()
            short = [x for x in text if re.match(r"\s*(✖|not ok|ERROR|.*error TS|AssertionError)", x)] or text[-25:]
            print("\n".join("    " + x[:280] for x in short[:40]))
    print(json.dumps({"steps": len(steps), "not passed": bad}, ensure_ascii=False))
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
