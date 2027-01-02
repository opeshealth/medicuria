#!/usr/bin/env python3
"""The one tracker of what is built, proven and accepted (owner's order, 2 January 2027).

  python tools/tracker.py verify   checks every feature against the code and the evidence; fails on any lie or loss
  python tools/tracker.py write    the same, then writes docs/spec/TRACKER.md
  python tools/tracker.py next     what is left, in the order the hospital needs it

One file per module in registers/tracker.d/<module page name>.json. Nobody types a level: it is worked out from what exists.

  MISSING   a file or page it names is not there                                       (verify fails)
  NOT BUILT nothing is there yet
  PARTIAL   built, but "left" says what a user still cannot do
  BUILT     every file and page exists and nothing is left
  TESTED    BUILT, and an automatic test that is in the repository covers it, with the commit it last passed on
  SEEN      TESTED, and it was used by hand in a browser: who, when, which commit, EN and FR
  ACCEPTED  SEEN, and a member of the hospital's staff did the work with it: job (never a name), day
An evidence commit that is not in the history does not count. A proof is out of date when a file of the feature changed after it: the
level then falls back by itself until it is proven again.
"""
from __future__ import annotations
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FOLDER = ROOT / "registers" / "tracker.d"
PAGES = ROOT / "docs" / "spec" / "05-modules"
APP = ROOT / "apps" / "web" / "app"
OUT = ROOT / "docs" / "spec" / "TRACKER.md"
LEVELS = ["NOT BUILT", "PARTIAL", "BUILT", "TESTED", "SEEN", "ACCEPTED"]
NEEDED = ["first days", "second", "third", "first weeks", "later"]
FEATURE_KEYS = {"id", "name", "who", "accept", "pages", "files", "tests", "left", "tested", "seen", "accepted", "replaces", "removed"}
DAY = re.compile(r"\d{4}-\d{2}-\d{2}")
SHA = re.compile(r"[0-9a-f]{9,40}")


def git(root: Path, *args: str) -> str | None:
    r = subprocess.run(["git", *args], cwd=root, capture_output=True, text=True, encoding="utf-8")
    return r.stdout if r.returncode == 0 else None


def routes(app: Path) -> set[str]:
    """Every staff page address the web app really has, e.g. /workforce/laboratory/result-entry; [x] stays as it is."""
    found = set()
    for page in app.rglob("page.tsx"):
        parts = [p for p in page.parent.relative_to(app).parts if not (p.startswith("(") and p.endswith(")"))]
        found.add("/" + "/".join(parts))
    catalogue = app.parent / "lib" / "app-shell" / "catalog.json"  # next.config.ts serves these addresses too
    if catalogue.exists():
        c = json.loads(catalogue.read_text(encoding="utf-8"))
        parts = [m for g in c["groups"] for m in g["modules"]]
        found |= {s["route"] for m in [c["shared"], *parts] for s in m["screens"]} | {m["home"] for m in parts if m.get("home")} | set(c.get("extraHomes", {}).values())
    return found


def has_page(address: str, known: set[str]) -> bool:
    """A page exists itself, or through a [parameter] page that serves it."""
    path = address.split("?")[0].split("#")[0].rstrip("/") or "/"
    if path in known:
        return True
    want = path.split("/")
    for k in known:
        have = k.split("/")
        if any(h.startswith("[...") or h.startswith("[[...") for h in have):
            i = next(n for n, h in enumerate(have) if h.startswith("[...") or h.startswith("[[..."))
            if len(want) >= i and all(h == w or h.startswith("[") for h, w in zip(have[:i], want[:i])):
                return True
        elif len(have) == len(want) and all(h == w or h.startswith("[") for h, w in zip(have, want)):
            return True
    return False


class Proofs:
    """Whether a commit is in the history and which files changed after it. Each commit is asked once."""

    def __init__(self, root: Path):
        self.root, self.cache = root, {}

    def changed_since(self, commit: str) -> set[str] | None:
        if commit not in self.cache:
            in_history = git(self.root, "merge-base", "--is-ancestor", commit, "HEAD") is not None
            out = git(self.root, "diff", "--name-only", commit) if in_history else None
            self.cache[commit] = None if out is None else set(out.splitlines())
        return self.cache[commit]


def proof_state(proof, need: tuple[str, ...], files: list[str], proofs: Proofs) -> tuple[str, str]:
    """('ok' | 'none' | 'old' | 'bad', why)"""
    if not proof:
        return "none", ""
    for k in need:
        if not proof.get(k):
            return "bad", f"without {k}"
    if not DAY.fullmatch(str(proof.get("day", ""))):
        return "bad", "day is not YYYY-MM-DD"
    if not SHA.fullmatch(str(proof.get("commit", ""))):
        return "bad", "commit is not a commit"
    changed = proofs.changed_since(proof["commit"])
    if changed is None:
        return "bad", f"commit {proof['commit']} is not in the history"
    touched = sorted(f for f in changed if any(f == x or f.startswith(x.rstrip("/") + "/") for x in files))
    return ("old", f"changed since: {touched[0]}" + (f" and {len(touched) - 1} more" if len(touched) > 1 else "")) if touched else ("ok", "")


def level_of(f: dict, root: Path, known: set[str], proofs: Proofs) -> tuple[str, list[str], list[str]]:
    """The level, the errors (verify fails) and the remarks (shown, no failure)."""
    errors, remarks = [], []
    files, pages, tests, left = f.get("files", []), f.get("pages", []), f.get("tests", []), f.get("left", [])
    for x in [*files, *tests]:
        if not (root / x).exists():
            errors.append(f"{x} is gone")
    for p in pages:
        if not has_page(p, known):
            errors.append(f"page {p} is gone")
    if errors:
        return "MISSING", errors, remarks
    if not files and not pages:
        return "NOT BUILT", ([] if left else ["nothing is built and nothing is said to be left"]), remarks
    if left:
        return "PARTIAL", errors, remarks
    level = "BUILT"
    for key, need, reached in (("tested", ("commit", "day"), "TESTED"), ("seen", ("commit", "day", "by", "languages"), "SEEN"), ("accepted", ("commit", "day", "job"), "ACCEPTED")):
        state, why = proof_state(f.get(key), need, [*files, *(tests if key == "tested" else [])], proofs)
        if state == "bad":
            errors.append(f"{key}: {why}")
            break
        if state == "old":
            remarks.append(f"{key} is out of date, {why}")
            break
        if state == "none":
            break
        if key == "tested" and not tests:
            errors.append("tested, but no test is named")
            break
        if key == "seen" and set(f["seen"]["languages"]) != {"en", "fr"}:
            remarks.append("seen in one language only")
            break
        level = reached
    return level, errors, remarks


def load(root: Path = ROOT) -> tuple[list[dict], list[str]]:
    modules, errors, seen = [], [], {}
    for path in sorted((root / "registers" / "tracker.d").glob("*.json")):
        try:
            m = json.loads(path.read_text(encoding="utf-8"))
        except ValueError as e:
            errors.append(f"{path.name}: not readable: {e}")
            continue
        m["_file"] = path.stem
        if not (root / "docs" / "spec" / "05-modules" / (path.stem + ".md")).exists():
            errors.append(f"{path.name}: there is no module page of this name")
        if m.get("needed") not in NEEDED:
            errors.append(f"{path.name}: needed must be one of {', '.join(NEEDED)}")
        for f in m.get("features", []):
            where = f"{path.stem} / {f.get('id', '?')}"
            if extra := set(f) - FEATURE_KEYS:
                errors.append(f"{where}: unknown {', '.join(sorted(extra))}")
            for k in ("id", "name", "who", "accept"):
                if not f.get(k):
                    errors.append(f"{where}: {k} is empty")
            if f.get("id") in seen:
                errors.append(f"{where}: the id is also in {seen[f['id']]}")
            seen[f.get("id")] = path.stem
        modules.append(m)
    return modules, errors


def lost(root: Path, modules: list[dict], base: str) -> list[str]:
    """A feature in the tracker of the base that is not here any more. It may only go with the owner's decision, kept in "removed"."""
    now = {f.get("id") for m in modules for f in m.get("features", [])}
    names = git(root, "ls-tree", "-r", "--name-only", base, "registers/tracker.d/")
    out = []
    for name in (names or "").splitlines():
        try:
            before = json.loads(git(root, "show", f"{base}:{name}") or "{}")
        except ValueError:
            continue
        out += [f"{Path(name).stem} / {f.get('id')}: this feature disappeared from the tracker ({f.get('name')})" for f in before.get("features", []) if f.get("id") not in now]
    return out


def judge(root: Path = ROOT, base: str | None = None):
    modules, errors = load(root)
    known, proofs, rows, used = routes(root / "apps" / "web" / "app"), Proofs(root), [], []
    for m in modules:
        for f in m.get("features", []):
            used += f.get("pages", [])
            if f.get("removed"):
                if not (f["removed"].get("day") and f["removed"].get("decision")):
                    errors.append(f"{m['_file']} / {f['id']}: removed without the owner's decision and its day")
                continue
            level, bad, remarks = level_of(f, root, known, proofs)
            errors += [f"{m['_file']} / {f.get('id')}: {b}" for b in bad]
            rows.append({"module": m, "feature": f, "level": level, "remarks": remarks})
    claimed = {p.split("?")[0].split("#")[0].rstrip("/") for p in used}
    orphans = sorted(r for r in known if r.startswith("/workforce") and "[" not in r and r not in claimed)
    if base:
        errors += lost(root, modules, base)
    return modules, rows, errors, orphans


def summary(rows: list[dict]) -> dict[str, int]:
    return {lv: sum(r["level"] == lv for r in rows) for lv in ["MISSING", *LEVELS]}


def page(modules: list[dict], rows: list[dict], orphans: list[str]) -> str:
    total, n = summary(rows), len(rows)
    clean = lambda s: str(s).replace("|", "/").replace("\n", " ")
    out = ["# Tracker: what is built, proven and accepted", "",
           "Written by `python tools/tracker.py write` from `registers/tracker.d/` and the code. Do not edit this page. Nobody types a level: it is worked out from the files, the tests and the evidence, and it falls back by itself when the code changes after the proof.", "",
           "| Level | Meaning | Features |", "|---|---|---|"]
    meaning = {"NOT BUILT": "Nothing is there yet", "PARTIAL": "Built, but something is left", "BUILT": "Everything is there, no proof yet", "TESTED": "An automatic test passed on this code",
               "SEEN": "Also used by hand in a browser, in English and French", "ACCEPTED": "Also done by a member of the hospital's staff. **Only this counts as complete**"}
    out += [f"| {lv} | {meaning[lv]} | {total[lv]} of {n} |" for lv in LEVELS]
    out += ["", "## By module", "", "| Module | Needed | " + " | ".join(x.capitalize() for x in LEVELS) + " |", "|---|---|" + "---|" * len(LEVELS)]
    order = sorted(modules, key=lambda m: (NEEDED.index(m["needed"]) if m.get("needed") in NEEDED else 9, m["_file"]))
    for m in order:
        t = summary([r for r in rows if r["module"] is m])
        out.append(f"| [{clean(m.get('title', m['_file']))}](05-modules/{m['_file']}.md) | {m.get('needed')} | " + " | ".join(str(t[lv]) for lv in LEVELS) + " |")
    for m in order:
        out += ["", f"## {clean(m.get('title', m['_file']))}", "", "| Feature | Who | Level | Accepted when | Left |", "|---|---|---|---|---|"]
        for r in (r for r in rows if r["module"] is m):
            f = r["feature"]
            out.append(f"| {clean(f['name'])} | {clean(f['who'])} | {r['level']} | {clean(f['accept'])} | {clean('; '.join([*f.get('left', []), *r['remarks']]))} |")
    if orphans:
        out += ["", f"## Pages that belong to no feature ({len(orphans)})", "", "Each must be given to a feature or removed with the owner's decision.", "", *[f"- `{o}`" for o in orphans]]
    return "\n".join(out) + "\n"


def main(argv: list[str]) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    command = argv[0] if argv else "verify"
    if command not in ("verify", "write", "next"):
        print(__doc__)
        return 2
    base = argv[argv.index("--base") + 1] if "--base" in argv else None
    modules, rows, errors, orphans = judge(ROOT, base)
    if command == "next":
        for r in sorted(rows, key=lambda r: (NEEDED.index(r["module"]["needed"]), LEVELS.index(r["level"]) if r["level"] in LEVELS else -1)):
            if r["level"] != "ACCEPTED":
                print(f"{r['module']['needed']:<12} {r['level']:<9} {r['module']['_file']}: {r['feature']['name']}" + (f" | left: {'; '.join(r['feature']['left'])}" if r["feature"].get("left") else ""))
        return 0
    if command == "write":
        OUT.write_text(page(modules, rows, orphans), encoding="utf-8", newline="\n")
    print(", ".join(f"{k} {v}" for k, v in summary(rows).items()) + f"; pages without a feature {len(orphans)}")
    for e in errors:
        print("ERROR", e)
    if command == "verify" and OUT.exists() and OUT.read_text(encoding="utf-8") != page(modules, rows, orphans):
        print("NOTE docs/spec/TRACKER.md is older than the code: run python tools/tracker.py write")
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
