#!/usr/bin/env python3
"""MEGA-600 forensic source recovery scan for the review-gated modules (Issue #71 / #79). Offline and deterministic.

Searches every place source could be hiding and reports only FACTS (counts, paths). Absence here is a recorded finding about this
repository's object database, never proof that a module was not built elsewhere. Sources searched:
  1. the tracked tree at the baseline commit (paths and, for text files under 1 MB, contents)
  2. EVERY path that ever existed on ANY ref, including refs/remotes/pr/* (history-only paths = deleted or renamed files)
  3. every file inside the tracked archives (zip) in the repository
  4. docs/archive and docs/recovery (quarantined historical sources)
usage: recovery_scan.py --baseline <sha> [--repo .] [--out registers/mega600/recovery-scan.json]
"""
import argparse, io, json, os, re, subprocess, sys, zipfile

# module id -> capability words (lower case). Matching is whole-token, case-insensitive. The words come from the canonical module names.
MODULES = {
 "M07": ["allergy", "allergies", "intolerance", "adverse reaction"],
 "M08": ["prescribing", "prescription", "medication order", "medication reconciliation"],
 "M09": ["medication administration", "dose record", "administered dose", "medication administration record"],
 "M10": ["care plan", "nursing care", "nursing handover", "inpatient task"],
 "M11": ["laboratory", "specimen", "analyte", "lab result", "lab order"],
 "M12": ["imaging", "radiology", "pacs", "dicom"],
 "M13": ["dispensing", "dispense", "pharmacy", "drug inventory", "medication stock"],
 "M14": ["theatre", "surgery", "surgical", "anesthesia", "anaesthesia", "operating room", "recovery room"],
 "M15": ["blood bank", "transfusion", "crossmatch", "blood unit"],
 "M17": ["specialty package", "oncology", "dialysis", "specialty clinical"],
 "M18": ["patient portal", "proxy account", "portal account"],
 "M19": ["invoice", "cashier", "charge capture", "payment reconciliation", "billing"],
 "M20": ["payer", "insurance", "claims processing", "insurance claim", "pre-authorization", "prior authorization"],
 "M36": ["analyzer", "bedside gateway", "device gateway", "hl7", "astm"],
}
TEXT_LIMIT = 1_000_000


def git(root, *args, text=True):
    r = subprocess.run(["git", "-C", root, *args], capture_output=True)
    if r.returncode not in (0, 1):
        raise RuntimeError("git %s: %s" % (" ".join(args), r.stderr.decode("utf-8", "replace")))
    return r.stdout.decode("utf-8", "replace") if text else r.stdout


def rx(word):
    return re.compile(r"(?<![A-Za-z0-9])" + re.escape(word).replace(r"\ ", r"[ _-]") + r"(?![A-Za-z0-9])", re.I)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--baseline", required=True)
    ap.add_argument("--repo", default=".")
    ap.add_argument("--out", default="registers/mega600/recovery-scan.json")
    a = ap.parse_args()
    root = os.path.abspath(a.repo)
    sha = git(root, "rev-parse", "--verify", a.baseline + "^{commit}").strip()
    head_paths = [p for p in git(root, "ls-tree", "-r", "--name-only", sha).splitlines() if p]
    # exclude this assignment's own outputs so the scan is independent of its own results
    own = ("registers/mega600/", "docs/program/mega600/", "tools/mega600/", "tests/test_mega600", ".github/workflows/mega600", "registers/reconciliation/", "docs/program/reconciliation/")
    head_paths = [p for p in head_paths if not p.startswith(own)]
    refs = [r for r in git(root, "for-each-ref", "--format=%(refname)").splitlines() if r]
    ever = set(p for p in git(root, "log", "--all", "--name-only", "--format=").splitlines() if p)
    ever = {p for p in ever if not p.startswith(own) and "/target/" not in p}
    history_only = sorted(ever - set(head_paths))
    # archives
    archives = {}
    for p in head_paths:
        if re.search(r"\.(zip|jar)$", p) and "/target/" not in p:
            blob = git(root, "show", "%s:%s" % (sha, p), text=False)
            try:
                z = zipfile.ZipFile(io.BytesIO(blob))
                archives[p] = sorted(z.namelist())
            except zipfile.BadZipFile:
                archives[p] = None
    # contents of text files at the baseline
    texts = {}
    cat = subprocess.Popen(["git", "-C", root, "cat-file", "--batch"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    ls = git(root, "ls-tree", "-r", "-z", "--long", sha).split("\0")
    wanted = []
    for rec in ls:
        if not rec:
            continue
        meta, path = rec.split("\t", 1)
        _, _, blob, size = meta.split()
        if path in head_paths and size != "-" and int(size) < TEXT_LIMIT:
            wanted.append((path, blob))
    import threading
    def feed():
        for _, blob in wanted:
            cat.stdin.write((blob + "\n").encode())
        cat.stdin.close()
    t = threading.Thread(target=feed)
    t.start()
    for path, _ in wanted:
        head = cat.stdout.readline().split()
        data = cat.stdout.read(int(head[2]))
        cat.stdout.read(1)
        if b"\x00" not in data:
            texts[path] = data.decode("utf-8", "replace")
    t.join()
    cat.wait()
    # code/spec split: authority specs and registers describe modules, they are not implementations
    def kind(p):
        if p.startswith(("docs/", "registers/", "evidence/")) or p.endswith((".md", ".txt")) or re.match(r"[^/]*STATUS[^/]*$", p):
            return "spec_or_record"
        if p.startswith(("apps/", "packages/")):
            return "ui_or_catalog_reference"
        if p.startswith((".github/", "tools/", "tests/", "preview/")) or "/src/test/" in p or "/src/it/" in p:
            return "tooling_or_test_reference"
        if p.startswith("services/") and ("/src/main/" in p or "/db/" in p):
            return "domain_code"
        if p.startswith("contracts/"):
            return "domain_code"
        return "other"
    result = {"schemaVersion": "medicuria.mega600.recovery-scan.v1", "baselineSha": sha,
              "scope": {"trackedPaths": len(head_paths), "textFilesRead": len(texts), "refs": len(refs), "pathsEverOnAnyRef": len(ever),
                        "historyOnlyPaths": history_only, "archives": {k: (None if v is None else len(v)) for k, v in sorted(archives.items())}},
              "method": "whole-token case-insensitive match of capability words in tracked paths, tracked text contents (under 1 MB), history-only paths and archive member names; "
                        "each content hit is classified by where it lives: domain_code (services src/main and db, contracts), ui_or_catalog_reference, tooling_or_test_reference, spec_or_record, other. Only domain_code hits could be an implementation and each is listed for a human to judge.",
              "modules": {}}
    for mod, words in sorted(MODULES.items()):
        pats = [(w, rx(w)) for w in words]
        row = {"capabilityWords": words, "domainCodeHits": [], "countsByContext": {}, "historyOnlyPathMatches": [], "archiveMemberMatches": [], "pathNameMatches": []}
        for p in head_paths:
            if any(r.search(p) for _, r in pats):
                row["pathNameMatches"].append(p)
        for p, tx in texts.items():
            hit = next((w for w, r in pats if r.search(tx)), None)
            if hit:
                k = kind(p)
                row["countsByContext"][k] = row["countsByContext"].get(k, 0) + 1
                if k == "domain_code":
                    row["domainCodeHits"].append({"path": p, "word": hit, "owningContext": "/".join(p.split("/")[:2]) if p.startswith("services/") else p.split("/")[0]})
        for p in history_only:
            if any(r.search(p) for _, r in pats):
                row["historyOnlyPathMatches"].append(p)
        for z, members in archives.items():
            for m in members or []:
                if any(r.search(m) for _, r in pats):
                    row["archiveMemberMatches"].append("%s!%s" % (z, m))
        row["pathNameMatches"] = sorted(set(row["pathNameMatches"]))
        row["domainCodeHits"] = sorted(row["domainCodeHits"], key=lambda h: h["path"])
        row["domainCodeHitCount"] = len(row["domainCodeHits"])
        row["countsByContext"] = dict(sorted(row["countsByContext"].items()))
        result["modules"][mod] = row
    out = os.path.join(root, a.out)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        json.dump(result, f, indent=1, sort_keys=True)
        f.write("\n")
    print(json.dumps({m: r["domainCodeHitCount"] for m, r in result["modules"].items()}), "paths-ever", len(ever), "history-only", len(history_only))


if __name__ == "__main__":
    sys.exit(main())
