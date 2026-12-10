#!/usr/bin/env python3
"""Derive tools/pg_required/<service>.txt from a scan of the Java sources.

A class is "self-skipping" when it calls a JUnit assumption that depends on a *_PG_TEST switch, either
directly (the class text names the switch) or through a helper of the same service whose source names it
(for example `assumeTrue(SafetyPgFixture.enabled())`).

  generate_pg_required.py --check   exit 1 and list every difference (changes nothing)
  generate_pg_required.py --write   rewrite the inventories; new classes are appended, comments are kept

Service inventories (<service>.txt) list every self-skipping class of services/<service> except the
documented allow-list. Lane files (any other *.txt) are hand-written subsets: this tool only removes names
that no longer exist as self-skipping classes; it never adds to them.

tools/pg_known_failing_on_main.txt (`ClassSimpleName | reason`) parks a self-skipping class that already fails on
main for a product or test defect nobody has fixed yet. A parked class is left out of the service inventory (so
the guard does not name it) and --write removes it if listed. Parking hides nothing: the class still runs in every
lane that runs the service's tests and still fails that lane. Delete the line when the defect is fixed; the next
--write puts the class back in the inventory.

Listing a class here does not run it. A lane must still call tools/assert_surefire_ran.py with the file.
"""
import importlib.util
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REQ = ROOT / "tools/pg_required"
ALLOW_FILE = ROOT / "tools/pg_skip_allowlist.txt"
KNOWN_FAILING_FILE = ROOT / "tools/pg_known_failing_on_main.txt"
ASSUME = re.compile(r"assume(True|False)")
HELPER = re.compile(r"assume(?:True|False)\(\s*!?\s*([A-Z]\w*)\.")
HEADER = (
    "# Classes that must EXECUTE (tests>0, skipped=0) in the CI lanes that run them; see tools/assert_surefire_ran.py\n"
    "# Full inventory of self-skipping PostgreSQL classes of services/{service} (checked by tests/test_pg_skip_inventory.py)\n"
)

_spec = importlib.util.spec_from_file_location("asr", ROOT / "tools/assert_surefire_ran.py")
asr = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(asr)


def scan(service, root=ROOT):
    """Simple names of the self-skipping PostgreSQL classes of one service."""
    src = root / "services" / service / "src"
    texts = {f.stem: f.read_text(encoding="utf-8", errors="ignore") for f in src.rglob("*.java")} if src.is_dir() else {}
    found = set()
    for name, text in texts.items():
        if not ASSUME.search(text):
            continue
        if "PG_TEST" in text or any("PG_TEST" in texts.get(h, "") for h in HELPER.findall(text)):
            found.add(name)
    return found


def services(root=ROOT, req=REQ):
    """Every service that has self-skipping classes or already has an inventory file."""
    names = []
    for d in sorted((root / "services").iterdir()):
        if d.is_dir() and (scan(d.name, root) or (req / f"{d.name}.txt").is_file()):
            names.append(d.name)
    return names


def _split(path):
    """Leading comment block and the remaining lines of an inventory file."""
    lines = path.read_text(encoding="utf-8").splitlines() if path.is_file() else []
    head = []
    while lines and lines[0].lstrip().startswith("#"):
        head.append(lines.pop(0))
    return head, lines


def read_known_failing(path=KNOWN_FAILING_FILE):
    """{class: reason} of the classes parked as known failing on main; a missing file means none."""
    return asr.read_allow(path) if Path(path).is_file() else {}


def plan(root=ROOT, req=REQ, allow_file=ALLOW_FILE, known_failing_file=KNOWN_FAILING_FILE):
    """Return {path: (new_text, [reasons])} for every inventory file that differs from the source scan."""
    allow = set(asr.read_allow(allow_file))
    parked = set(read_known_failing(known_failing_file))
    svc = services(root, req)
    found = {s: scan(s, root) for s in svc}
    every = set().union(*found.values()) if found else set()
    changes = {}
    for s in svc:
        path = req / f"{s}.txt"
        head, body = _split(path)
        want = found[s] - allow - parked
        have = [line.split("#", 1)[0].strip() for line in body]
        ghosts = sorted({n for n in have if n} - found[s])
        listed_parked = sorted({n for n in have if n} & parked & found[s])
        missing = sorted(want - set(have))
        if not ghosts and not missing and not listed_parked and path.is_file():
            continue
        kept = [line for line, name in zip(body, have) if not name or (name in found[s] and name not in parked)]
        header = "\n".join(head) + "\n" if head else HEADER.format(service=s)
        text = header + "".join(line + "\n" for line in kept + missing)
        reasons = [f"not guarded: {n}" for n in missing] + [f"listed but not a self-skipping class: {n}" for n in ghosts]
        reasons += [f"listed but parked in {Path(known_failing_file).name}: {n}" for n in listed_parked]
        if not path.is_file():
            reasons.insert(0, "inventory file missing")
        changes[path] = (text, reasons)
    for path in sorted(req.glob("*.txt")):
        if path.stem in svc:
            continue
        head, body = _split(path)
        have = [line.split("#", 1)[0].strip() for line in body]
        ghosts = sorted({n for n in have if n} - every)
        if ghosts:
            kept = [line for line, name in zip(body, have) if not name or name in every]
            text = "".join(line + "\n" for line in head + kept)
            changes[path] = (text, [f"lane names a class that is not a self-skipping class: {n}" for n in ghosts])
    return changes


def main(argv):
    if argv not in (["--check"], ["--write"]):
        print(__doc__)
        return 2
    changes = plan()
    for path, (text, reasons) in sorted(changes.items()):
        for reason in reasons:
            print(f"{path.relative_to(ROOT).as_posix()}: {reason}")
        if argv == ["--write"]:
            path.write_text(text, encoding="utf-8")
    if argv == ["--check"] and changes:
        print("PG inventory drift; run: python tools/generate_pg_required.py --write")
        return 1
    print(f"PG inventory: {len(changes)} file(s) {'rewritten' if argv == ['--write'] else 'differ'}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
