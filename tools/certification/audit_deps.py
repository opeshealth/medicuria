#!/usr/bin/env python3
"""Dependency pin / supply-chain / vulnerability audit. Offline-capable; honest about what it did NOT check.

Offline checks (always): npm lock integrity + registry host + git/http/file specs + declared ranges + deprecations; Maven parent pin, version
ranges, SNAPSHOTs, absence of a dependency-lock/enforcer mechanism; GitHub Actions pinned by tag vs commit SHA; Dockerfile base-image pins.
Vulnerability matching: ONLY against registers/certification/advisories.json (a local snapshot; ships EMPTY and is not a vulnerability database)
and, when supplied, `npm audit --json` output (--npm-audit-json FILE) produced in CI with network. 0 vulnerability findings offline therefore
means "not checked", never "no known vulnerabilities".

Exit codes: 0 ok / below threshold; 1 findings at or above --fail-on (none|low|medium|high|critical, default none = report only)."""
import argparse, json, re, sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SEV = {"info": 0, "low": 1, "medium": 2, "high": 3, "critical": 4}
NS = {"m": "http://maven.apache.org/POM/4.0.0"}


def parse_pom(path):
    """Parse a pom and force the Maven namespace on every element (a few poms in the repo omit xmlns)."""
    root = ET.parse(path).getroot()
    for el in root.iter():
        if isinstance(el.tag, str):
            el.tag = "{http://maven.apache.org/POM/4.0.0}" + el.tag.rsplit("}", 1)[-1]
    return root
F = []


def add(sev, cat, subject, msg, ref=None):
    F.append(dict(severity=sev, category=cat, subject=subject, message=msg, ref=ref))


def vtuple(v):
    return tuple(int(x) if x.isdigit() else 0 for x in re.split(r"[.\-+]", re.sub(r"^[^\d]*", "", v))[:4])


def npm_checks(lock):
    pk = lock["packages"]
    bad_int = bad_host = deprecated = scripts = 0
    for path, p in sorted(pk.items()):
        if not path or p.get("link") or "node_modules/" not in path:
            continue
        r = p.get("resolved", "")
        if not p.get("integrity"):
            bad_int += 1; add("medium", "npm-integrity", path, "lock entry has no integrity hash")
        if r and not r.startswith("https://registry.npmjs.org/"):
            bad_host += 1; add("high" if not r.startswith("https://") else "medium", "npm-registry", path, f"resolved outside registry.npmjs.org: {r[:80]}")
        if p.get("deprecated"):
            deprecated += 1; add("low", "npm-deprecated", f"{path}@{p.get('version')}", str(p["deprecated"])[:160])
        if p.get("hasInstallScript"):
            scripts += 1
    add("info", "npm-summary", "package-lock.json", f"lockfileVersion {lock.get('lockfileVersion')}; {len(pk)-1} entries; install-script packages {scripts}; deprecated {deprecated}")
    for wp in [""] + [k for k in pk if k and "node_modules/" not in k and not pk[k].get("link")]:
        pj = ROOT / (wp + "/package.json" if wp else "package.json")
        if not pj.exists():
            continue
        d = json.loads(pj.read_text(encoding="utf-8"))
        for sect in ("dependencies", "devDependencies", "optionalDependencies"):
            for n, spec in sorted((d.get(sect) or {}).items()):
                if re.match(r"^(git|http|file|github:|[\w.-]+/[\w.-]+$)", spec) or spec in ("*", "latest", ""):
                    add("high", "npm-spec", f"{wp or '.'}:{n}", f"non-registry or floating spec '{spec}'")
                elif re.match(r"^[\^~<>=]", spec):
                    add("info", "npm-range", f"{wp or '.'}:{n}", f"range '{spec}' (resolved/pinned only by package-lock.json; reproducible only with `npm ci`)")


def maven_checks():
    for pom in sorted((ROOT / "services").glob("*/pom.xml")):
        svc = pom.parent.name
        t = parse_pom(pom)
        txt = lambda e, tag: (e.find(f"m:{tag}", NS).text or "").strip() if e.find(f"m:{tag}", NS) is not None else None
        par = t.find("m:parent", NS)
        if par is None:
            add("medium", "maven-parent", svc, "no pinned parent BOM")
        else:
            v = txt(par, "version")
            if re.search(r"[\[\(,]|LATEST|RELEASE|\$\{", v or ""):
                add("high", "maven-parent", svc, f"parent version not exact: {v}")
        for d in t.findall("m:dependencies/m:dependency", NS):
            v = txt(d, "version")
            sub = f"{svc}:{txt(d,'groupId')}:{txt(d,'artifactId')}"
            if v and re.search(r"[\[\(,]|LATEST|RELEASE", v):
                add("high", "maven-range", sub, f"version range {v}")
            elif v is None:
                add("info", "maven-managed", sub, f"version managed by {txt(par,'artifactId') if par is not None else '?'} BOM, not pinned in pom")
        ver = txt(t, "version") or (txt(par, "version") if par is not None else "")
        if ver and ver.endswith("SNAPSHOT"):
            add("info", "maven-snapshot", svc, f"own version {ver} (SNAPSHOT; no release versioning yet)")
        if not any(b in pom.read_text(encoding="utf-8") for b in ("maven-enforcer-plugin", "dependency-lock", "dependency-check")):
            add("medium", "maven-lock", svc, "no maven-enforcer/dependency-lock/vulnerability plugin: transitive versions are not locked or scanned")


def workflow_checks():
    unpinned, total = {}, 0
    for wf in sorted((ROOT / ".github/workflows").glob("*.y*ml")):
        for i, line in enumerate(wf.read_text(encoding="utf-8", errors="ignore").splitlines(), 1):
            m = re.match(r"\s*-?\s*uses:\s*([^\s#]+)", line)
            if m and not m.group(1).startswith("./"):
                total += 1
                if not re.search(r"@[0-9a-f]{40}$", m.group(1)):
                    unpinned.setdefault(m.group(1), 0); unpinned[m.group(1)] += 1
    n = sum(unpinned.values())
    if n:
        add("medium", "actions-pin", ".github/workflows", f"{n} of {total} action references are pinned by mutable tag, not commit SHA ({len(unpinned)} distinct): " +
            ", ".join(sorted(unpinned)[:8]))
    for df in sorted(ROOT.glob("**/Dockerfile*")):
        if "node_modules" in df.parts: continue
        for line in df.read_text(encoding="utf-8", errors="ignore").splitlines():
            m = re.match(r"\s*FROM\s+(\S+)", line, re.I)
            if m and "@sha256:" not in m.group(1):
                add("low", "docker-pin", str(df.relative_to(ROOT)), f"base image {m.group(1)} not pinned by digest")


def advisory_checks(lock):
    p = ROOT / "registers/certification/advisories.json"
    adv = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {"advisories": []}
    n = 0
    for a in adv["advisories"]:
        for path, e in lock["packages"].items():
            if path.endswith("node_modules/" + a["name"]) and e.get("version") and vtuple(e["version"]) < vtuple(a["fixedIn"]):
                n += 1; add(a.get("severity", "high"), "advisory-local", f"{a['name']}@{e['version']}", f"{a['id']}: {a.get('summary','')} (fixed in {a['fixedIn']})")
    add("info", "vuln-coverage", "offline", f"local advisory snapshot holds {len(adv['advisories'])} advisories ({n} matched). This is NOT a vulnerability database: "
        "no CVE/OSV/GHSA lookup was performed offline. Run with --npm-audit-json (CI) and an OSV/OWASP dependency-check scan for Maven.")


def load_exceptions(path=None):
    p = Path(path) if path else ROOT / "registers/certification/audit_exceptions.json"
    return json.loads(p.read_text(encoding="utf-8")).get("exceptions", []) if p.exists() else []


def ingest_npm_audit(path, exceptions=None, today=None):
    """An exception is honoured only if it names the package, lists EVERY advisory id currently reported for it, is unexpired
    (expires >= today), carries reason + owner and does not understate the reported severity. Anything else keeps its real severity and gates.
    An honoured finding also keeps its real severity, so reports count it; it is flagged excepted and only the gate skips it.
    A report that cannot be read, or whose per-package severities disagree with its own metadata totals, is a high finding: 'could not audit' is never 0."""
    import datetime
    today = today or datetime.date.today().isoformat()
    exceptions = load_exceptions() if exceptions is None else exceptions
    try:
        d = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        add("high", "npm-audit-unavailable", str(path), f"npm audit report unreadable: {exc}")
        return
    v = d.get("vulnerabilities") if isinstance(d, dict) else None
    if not isinstance(v, dict) or "error" in d:
        add("high", "npm-audit-unavailable", str(path), f"npm audit report has no vulnerabilities map: {str(d.get('error') if isinstance(d, dict) else d)[:160]}")
        return
    sev_map = {"info": "info", "low": "low", "moderate": "medium", "high": "high", "critical": "critical"}
    totals = (d.get("metadata") or {}).get("vulnerabilities")
    if isinstance(totals, dict):
        seen = {k: sum(1 for e in v.values() if e.get("severity") == k) for k in sev_map}
        wrong = {k: (seen[k], totals.get(k, 0)) for k in sev_map if seen[k] != totals.get(k, 0)}
        if wrong:
            add("high", "npm-audit-unavailable", str(path), f"per-package severities disagree with metadata totals (seen, reported): {wrong}")
    for n, e in sorted(v.items()):
        sev = sev_map.get(e.get("severity"), "medium")
        ids = sorted({(x.get("url") or "").rsplit("/", 1)[-1] for x in e.get("via", []) if isinstance(x, dict)})
        msg = f"severity {e.get('severity')}; fixAvailable={bool(e.get('fixAvailable'))}; direct={e.get('isDirect')}"
        cat, excepted = "npm-audit", False
        for x in exceptions:
            if x.get("package") != n or not (x.get("reason") and x.get("owner") and x.get("expires")):
                continue
            # An empty id set means the package is only affected through another one; an exception cannot vouch for advisories it does not name.
            if not ids or not set(ids) <= set(x.get("advisories", [])):
                continue
            if x.get("severity") and SEV[sev] > SEV[sev_map.get(x["severity"], "critical")]:
                msg += f"; EXCEPTION COVERS ONLY {x['severity']} (owner {x['owner']})"
            elif x["expires"] < today:
                msg += f"; EXCEPTION EXPIRED {x['expires']} (owner {x['owner']})"
            else:
                cat, excepted = "npm-audit-excepted", True
                msg += f"; ACCEPTED until {x['expires']} by {x['owner']}: {x['reason']}"
            break
        add(sev, cat, f"{n}@{e.get('range','')}", msg)
        if excepted:
            F[-1]["excepted"] = True
    add("info", "vuln-coverage", "npm audit", f"ingested {len(v)} vulnerable packages from {path}")


# Writes the dependency report and fails from the chosen severity on. An accepted exception counts only until its end date.
def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="build/audit")
    ap.add_argument("--fail-on", default="none", choices=["none", "low", "medium", "high", "critical"])
    ap.add_argument("--npm-audit-json")
    ap.add_argument("--exceptions")
    ap.add_argument("--today", help="YYYY-MM-DD override (tests)")
    a = ap.parse_args(argv)
    lock = json.loads((ROOT / "package-lock.json").read_text(encoding="utf-8"))
    npm_checks(lock); maven_checks(); workflow_checks(); advisory_checks(lock)
    if a.npm_audit_json:
        ingest_npm_audit(a.npm_audit_json, load_exceptions(a.exceptions), a.today)
    F.sort(key=lambda f: (-SEV[f["severity"]], f["category"], f["subject"]))
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    counts = {s: sum(1 for f in F if f["severity"] == s) for s in SEV}
    excepted = {s: sum(1 for f in F if f["severity"] == s and f.get("excepted")) for s in SEV}
    gating = {s: counts[s] - excepted[s] for s in SEV}
    (out / "dependency-audit.json").write_text(json.dumps({"schemaVersion": "medicuria.cert.dep-audit.v1", "counts": counts, "gating_counts": gating, "excepted_counts": excepted, "findings": F}, indent=1, sort_keys=True), encoding="utf-8", newline="\n")
    md = ["# Dependency audit (generated)", "", f"Counts: {counts}", "", f"Gating counts (explicit unexpired exceptions removed): {gating}", "",
          "Offline run does not consult any vulnerability database; see category `vuln-coverage`.", "",
          "| Severity | Category | Subject | Finding |", "|---|---|---|---|"]
    for f in F:
        if f["severity"] != "info" or f["category"] in ("vuln-coverage", "npm-summary"):
            md.append(f"| {f['severity']} | {f['category']} | `{f['subject']}` | {f['message'][:240]} |")
    (out / "dependency-audit.md").write_text("\n".join(md) + "\n", encoding="utf-8", newline="\n")
    print(f"audit: {counts}; gating: {gating}; written to {out}")
    thr = SEV.get(a.fail_on, 99) if a.fail_on != "none" else 99
    return 1 if any(SEV[f["severity"]] >= thr and not f.get("excepted") for f in F) else 0


if __name__ == "__main__":
    sys.exit(main())
