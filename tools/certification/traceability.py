#!/usr/bin/env python3
"""Requirements -> code -> test TRACEABILITY matrix (IEC 62304 5.1.1/5.7.4 software-item style) for the 20 original-Claude modules.

Inputs (repo only, no network, deterministic):
  registers/acceptance/modules/<fileStem>.json   per-requirement status + declared evidence   (status copied verbatim)
  registers/mega600/<fileStem>.json              per-checkpoint status + declared evidence
  registers/canonical-modules.json, registers/canonical-screens.json
  registers/certification/module-source-map.json   curated candidate mapping module -> source/test/contract/migration/workflow paths
  contracts/openapi/*                     operations are enumerated and linked to tests that name the contract file
  registers/certification/ci-evidence.json (optional) {"<workflow file>": {"sha","conclusion","url"}} - last CI evidence if known

Modes:
  --write   write docs/certification/TRACEABILITY_MATRIX.{json,md}
  --check   validate the rules below and exit 1 on any violation (no files written)
  --check-fresh   additionally fail when the committed output differs from a regeneration

FAIL rules (honesty gates): a row whose status is verified-like must cite >=1 declared evidence path and every cited path must exist;
status vocabulary must be known; module/screen ids must agree with the canonical registers; module-level acceptance flags may not be true
while any of its requirements is not verified. Nothing here asserts certification or clinical safety."""
import argparse, json, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MODULES = [f"M{i:02d}" for i in list(range(1, 14)) + list(range(21, 28))]
# Acceptance register vocabulary is unverified|blocked|verified|not_applicable (tools/verify_module_acceptance.py); mega600 adds partial etc.
ACCEPT_MAP = {"unverified": "unverified", "blocked": "blocked", "not_applicable": "not_applicable", "verified": "engineering_verified",
              "partial": "partial", "engineering_verified": "engineering_verified"}
ACCEPT_STATUS = {"unverified", "partial", "engineering_verified", "blocked", "not_applicable"}
MEGA_MAP = {"verified_new": "engineering_verified", "verified_reused": "engineering_verified", "partial": "partial",
            "gap_confirmed": "unverified", "blocked": "unverified", "unverified": "unverified"}
VERIFIED = {"engineering_verified"}
OUT_JSON = ROOT / "docs/certification/TRACEABILITY_MATRIX.json"
OUT_MD = ROOT / "docs/certification/TRACEABILITY_MATRIX.md"
TESTY = re.compile(r"(^tests/|/src/(test|it)/|^\.github/workflows/|/tests?/|\.test\.|_test\.|Test\.java$)")


def load(p):
    return json.loads((ROOT / p).read_text(encoding="utf-8"))


def evidence_paths(ev):
    """Repo-relative file paths cited by an evidence list. Entries are plain strings or dicts with path/paths/file(s) keys."""
    out = []
    for e in ev or []:
        if isinstance(e, str):
            out.append(e)
        elif isinstance(e, dict):
            for k in ("path", "paths", "file", "files"):
                v = e.get(k)
                out.extend([v] if isinstance(v, str) else list(v or []))
    return out


def tracked_files():
    try:
        out = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True).stdout.decode("utf-8")
        files = [f for f in out.split("\0") if f]
        if files:
            return sorted(files)
    except Exception:
        pass
    skip = {"node_modules", ".git", "target", ".next"}
    return sorted(str(p.relative_to(ROOT)).replace("\\", "/") for p in ROOT.rglob("*")
                  if p.is_file() and not (set(p.relative_to(ROOT).parts) & skip))


def glob_re(g):
    out, i = "", 0
    while i < len(g):
        if g.startswith("**/", i): out += "(?:.*/)?"; i += 3
        elif g.startswith("**", i): out += ".*"; i += 2
        elif g[i] == "*": out += "[^/]*"; i += 1
        elif g[i] == "?": out += "[^/]"; i += 1
        else: out += re.escape(g[i]); i += 1
    return re.compile("^" + out + "$")


def expand(globs, files):
    res = set()
    for g in globs:
        r = glob_re(g)
        res.update(f for f in files if r.match(f))
    return sorted(res)


_text_cache = {}
def text(f):
    if f not in _text_cache:
        try: _text_cache[f] = (ROOT / f).read_text(encoding="utf-8", errors="ignore")
        except Exception: _text_cache[f] = ""
    return _text_cache[f]


def contract_ops(f):
    p = ROOT / f
    ops = []
    try:
        if f.endswith(".json"):
            d = json.loads(p.read_text(encoding="utf-8"))
            for path, item in sorted((d.get("paths") or {}).items()):
                for m in sorted(item):
                    if m in ("get", "put", "post", "delete", "patch", "head", "options"):
                        ops.append(f"{m.upper()} {path}")
        else:  # yaml: regex-only, no dependency on PyYAML
            cur = None; in_paths = False
            for line in p.read_text(encoding="utf-8").splitlines():
                if re.match(r"^paths:\s*$", line): in_paths = True; continue
                if in_paths and re.match(r"^\S", line): in_paths = False
                if in_paths:
                    m = re.match(r"^  (/\S*):\s*$", line) or re.match(r"^  ['\"](/[^'\"]*)['\"]:\s*$", line)
                    if m: cur = m.group(1); continue
                    m = re.match(r"^    (get|put|post|delete|patch|head|options):", line)
                    if m and cur: ops.append(f"{m.group(1).upper()} {cur}")
    except Exception as e:
        ops.append(f"UNPARSEABLE: {e}")
    return sorted(set(ops))


# Joins requirements, source, tests, contracts and migrations per module. It reports what is declared; it does not judge acceptance.
def build():
    files = tracked_files()
    fset = set(files)
    smap = load("registers/certification/module-source-map.json")["modules"]
    canon_mod = {m["id"]: m for m in load("registers/canonical-modules.json")["module_register"]}
    canon_scr = {}
    for s in load("registers/canonical-screens.json")["screen_register"]:
        canon_scr.setdefault(s["module"], []).append(s["id"])
    ci = {}
    if (ROOT / "registers/certification/ci-evidence.json").exists():
        ci = load("registers/certification/ci-evidence.json").get("workflows", {})
    test_universe = [f for f in files if TESTY.search(f) and f.startswith(("tests/", "services/", "apps/", "packages/"))
                     and f.endswith((".py", ".mjs", ".cjs", ".java", ".ts", ".tsx", ".js"))]
    web_universe = [f for f in files if f.startswith("apps/") and f.endswith((".ts", ".tsx"))]
    errors = []
    rows, modules_out = [], []
    contracts_seen = {}
    for mid in MODULES:
        if mid not in canon_mod:
            errors.append(f"{mid}: not in canonical-modules.json"); continue
        stem = canon_mod[mid]["fileStem"]
        ap = f"registers/acceptance/modules/{stem}.json"
        if not (ROOT / ap).exists():
            errors.append(f"{mid}: acceptance register missing"); continue
        acc = load(ap)
        sm = smap.get(mid)
        if sm is None:
            errors.append(f"{mid}: not in module-source-map"); continue
        paths = {k: expand(sm[k], files) for k in ("source", "tests", "contracts", "migrations", "workflows", "web")}
        for k, g in sm.items():
            if k in paths and g and not paths[k]:
                errors.append(f"{mid}: source-map section '{k}' has globs matching no tracked file")
        src_all = sorted(set(paths["source"] + paths["web"]))
        test_all = sorted(set(paths["tests"]))
        want_screens = sorted(canon_scr.get(mid, []))
        if sorted(acc.get("canonicalScreenIds", [])) != want_screens:
            errors.append(f"{mid}: acceptance canonicalScreenIds disagree with registers/canonical-screens.json")
        wf_ci = {w: ci.get(w) for w in paths["workflows"]}
        ci_known = {w: v for w, v in wf_ci.items() if v}
        mod_rows = []
        for r in acc["requirements"]:
            typ, gate = r["type"], r.get("gate")
            sid = r.get("screenId")
            if sid:
                src = [f for f in web_universe if sid in text(f)]
                tst = [f for f in test_universe if sid in text(f)]
                con = []
                mig = []
            else:
                src = list(src_all)
                tst = list(test_all)
                con = list(paths["contracts"]) if gate in (None, "functional", "api", "integration") else []
                mig = list(paths["migrations"]) if gate in (None, "functional", "database", "security") else []
                if gate == "api":
                    tst = [t for t in tst if re.search(r"contract|openapi|parity|http|api|jwt", t, re.I)] or tst
                if gate == "database":
                    src = []
                    tst = [t for t in tst if re.search(r"pg|rls|postgres|migration|store", t, re.I)] or []
                if gate == "web":
                    src = list(paths["web"]); tst = [t for t in tst if t.startswith(("tests/m", "apps/")) and not t.endswith(".py")]
                if gate in ("native", "clinical", "operations", "reliability", "reports"):
                    src, tst = [], []
            raw_status = r["status"]
            status = ACCEPT_MAP.get(raw_status)
            if status is None:
                errors.append(f"{r['id']}: unknown status {raw_status!r}"); status = "unverified"
            declared = evidence_paths(r.get("evidence"))
            if status in VERIFIED:
                ents = [e for e in (r.get("evidence") or []) if isinstance(e, dict)]
                if not ents or not all(str(e.get("result")) == "passed" and e.get("commitSha") for e in ents):
                    errors.append(f"{r['id']}: claims verified without passed evidence entries carrying commitSha")
            if status in VERIFIED and not declared:
                errors.append(f"{r['id']}: claims {status} without evidence paths")
            for e in declared:
                if e not in fset and not (ROOT / e).exists():
                    errors.append(f"{r['id']}: evidence path does not exist: {e}")
            row = dict(id=r["id"], module=mid, kind="acceptance", type=typ, gate=gate, screenId=sid,
                       description=r["description"], register_source=r["source"], register_status=raw_status, status=status,
                       declared_evidence=sorted(declared), source_paths=sorted(src), test_paths=sorted(tst),
                       contract_paths=sorted(con), migration_paths=sorted(mig), workflow_paths=sorted(paths["workflows"]) if gate not in ("native",) else [],
                       last_ci_evidence=ci_known or None,
                       trace_state=("no_candidate_source" if not src and gate in (None, "functional", "web", "database") and not mig else
                                    "no_candidate_test" if not tst and gate in (None, "functional", "web", "api", "database") else "candidate_links_present"))
            mod_rows.append(row)
        # mega600 checkpoints (if register exists)
        mp = ROOT / f"registers/mega600/{stem}.json"
        if mp.exists():
            for c in load(f"registers/mega600/{stem}.json")["checkpoints"]:
                st = MEGA_MAP.get(c["status"])
                if st is None:
                    errors.append(f"{c['id']}: unknown mega600 status {c['status']!r}"); st = "unverified"
                ev = sorted(evidence_paths(c.get("evidence")))
                if st in VERIFIED and not ev:
                    errors.append(f"{c['id']}: claims {c['status']} without evidence paths")
                for e in ev:
                    if e not in fset and not (ROOT / e).exists():
                        errors.append(f"{c['id']}: evidence path does not exist: {e}")
                mod_rows.append(dict(id=c["id"], module=mid, kind="mega600_checkpoint", type="checkpoint", gate=None, screenId=None,
                                     description=c["title"], register_source=f"registers/mega600/{stem}.json", register_status=c["status"],
                                     status=st, declared_evidence=ev, source_paths=[e for e in ev if not TESTY.search(e) and not e.startswith("docs/")],
                                     test_paths=[e for e in ev if TESTY.search(e)], contract_paths=[e for e in ev if e.startswith("contracts/")],
                                     migration_paths=[e for e in ev if "/db/" in e], workflow_paths=[e for e in ev if e.startswith(".github/workflows/")],
                                     last_ci_evidence=ci_known or None, remaining=c.get("remaining"),
                                     trace_state="declared_evidence_only"))
        # module-level honesty
        for flag in ("engineeringAccepted", "productionAuthorized", "coverageComplete"):
            if acc.get(flag) and any(x["status"] not in VERIFIED for x in mod_rows if x["kind"] == "acceptance"):
                errors.append(f"{mid}: {flag}=true while requirements are not engineering_verified")
        rows.extend(mod_rows)
        for c in paths["contracts"]:
            contracts_seen[c] = mid
        cnt = {s: sum(1 for x in mod_rows if x["status"] == s) for s in sorted(ACCEPT_STATUS)}
        modules_out.append(dict(module=mid, name=acc["name"], rows=len(mod_rows), by_status=cnt,
                                candidate_counts={k: len(v) for k, v in paths.items()},
                                engineeringAccepted=acc.get("engineeringAccepted"), productionAuthorized=acc.get("productionAuthorized"),
                                source_map_empty=(not src_all)))
    # contracts -> tests
    contracts = []
    for c in sorted(contracts_seen):
        base = c.rsplit("/", 1)[-1]
        refs = sorted(t for t in test_universe if base in text(t))
        ops = contract_ops(c)
        contracts.append(dict(contract=c, module=contracts_seen[c], operations=len(ops), operation_list=ops, referencing_tests=refs,
                              parity_test_found=bool(refs)))
    # migrations -> module attribution & test/workflow reference
    migs = []
    for m in sorted(f for f in files if re.search(r"services/[^/]+/db/migration/V\d+__", f)):
        owners = sorted({mid for mid in MODULES if m in {x for r in rows if r["module"] == mid for x in r["migration_paths"]}})
        migs.append(dict(migration=m, modules=owners))
    unattributed = [x["migration"] for x in migs if not x["modules"]]
    totals = {s: sum(1 for r in rows if r["status"] == s) for s in sorted(ACCEPT_STATUS)}
    doc = dict(schemaVersion="medicuria.cert.traceability.v1",
               notice=("Engineering traceability aid only. NOT a certification, clinical safety case or regulatory submission. "
                       "Status values are copied verbatim from the repo registers; candidate source/test links come from a curated "
                       "path map and name matching and prove location, not correctness. 'engineering_verified' is only what a register "
                       "already declares; nothing here upgrades a status."),
               registersSourceMainSha=load("registers/acceptance/status.json").get("sourceMainSha"),
               ruleset=["verified-like row requires >=1 declared evidence path", "every declared evidence path must exist",
                        "status vocabulary closed", "module/screen ids must match canonical registers",
                        "module acceptance flags cannot be true while requirements are unverified"],
               totals=dict(rows=len(rows), by_status=totals), modules=modules_out, rows=rows, contracts=contracts,
               migrations=dict(total=len(migs), attributed_to_a_listed_module=len(migs) - len(unattributed),
                               not_attributed_to_the_20_modules=unattributed))
    return doc, errors


def render_md(doc):
    L = ["# Requirements -> code -> test traceability (generated)", "",
         "> " + doc["notice"], "",
         f"Generated by `tools/certification/traceability.py --write`. Register baseline: `{doc['registersSourceMainSha']}`.", "",
         f"Rows: **{doc['totals']['rows']}**; by status: " + ", ".join(f"{k}={v}" for k, v in doc["totals"]["by_status"].items()), "",
         "## Per module", "",
         "| Module | Rows | unverified | partial | engineering_verified | candidate src/test/contract/migration/workflow/web | Note |", "|---|---|---|---|---|---|---|"]
    for m in doc["modules"]:
        c = m["candidate_counts"]
        L.append(f"| {m['module']} {m['name'][:48]} | {m['rows']} | {m['by_status']['unverified']} | {m['by_status']['partial']} | "
                 f"{m['by_status']['engineering_verified']} | {c['source']}/{c['tests']}/{c['contracts']}/{c['migrations']}/{c['workflows']}/{c['web']} | "
                 f"{'no module-specific implementation found (gated)' if m['source_map_empty'] else ''} |")
    L += ["", "## Contracts -> operations -> referencing tests", "", "| Contract | Module | Operations | Parity/contract test names it |", "|---|---|---|---|"]
    for c in doc["contracts"]:
        L.append(f"| `{c['contract']}` | {c['module']} | {c['operations']} | {'yes (' + str(len(c['referencing_tests'])) + ')' if c['parity_test_found'] else '**no**'} |")
    mg = doc["migrations"]
    L += ["", "## Migrations", "", f"{mg['total']} service migrations; {mg['attributed_to_a_listed_module']} attributed to one of the 20 modules; "
          f"{len(mg['not_attributed_to_the_20_modules'])} belong to other modules or shared foundations (not listed here).", "",
          "## Row detail", "", "Full row-level detail (source, test, contract, migration, workflow paths, declared evidence, last CI evidence) is in `TRACEABILITY_MATRIX.json`.",
          "", "### Rows that declare progress (partial or engineering_verified)", "", "| Row | Status | Declared evidence | Candidate tests |", "|---|---|---|---|"]
    for r in doc["rows"]:
        if r["status"] != "unverified":
            L.append(f"| {r['id']} | {r['status']} ({r['register_status']}) | {len(r['declared_evidence'])} | {len(r['test_paths'])} |")
    return "\n".join(L) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--check-fresh", action="store_true")
    a = ap.parse_args(argv)
    doc, errors = build()
    if errors:
        print("TRACEABILITY FAIL:", file=sys.stderr)
        for e in errors[:200]:
            print(" -", e, file=sys.stderr)
        return 1
    js = json.dumps(doc, indent=1, sort_keys=True, ensure_ascii=False) + "\n"
    md = render_md(doc)
    if a.write:
        OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
        OUT_JSON.write_text(js, encoding="utf-8", newline="\n"); OUT_MD.write_text(md, encoding="utf-8", newline="\n")
        print(f"wrote {OUT_JSON.relative_to(ROOT)} ({doc['totals']['rows']} rows)")
    if a.check_fresh:
        if not OUT_JSON.exists() or OUT_JSON.read_text(encoding="utf-8").replace("\r\n", "\n") != js:
            print("TRACEABILITY STALE: regenerate with --write", file=sys.stderr); return 2
    print(f"traceability OK: {doc['totals']['rows']} rows, statuses {doc['totals']['by_status']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
