#!/usr/bin/env python3
"""Read-only preflight for a full exact-head MEDICURIA checkout. Never applies a patch."""
from pathlib import Path
import argparse, hashlib, json, subprocess, sys

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("repo", type=Path, help="Path to MEDICURIA Git checkout")
    args=p.parse_args()
    here=Path(__file__).resolve().parent
    pins=json.loads((here/"pinned-source.json").read_text(encoding="utf-8"))
    patch=here/"MEDICURIA_M17_E1abc2_Integration_Corrected.patch"
    def git(*cmd):
        return subprocess.run(["git",*cmd],cwd=args.repo,check=True,capture_output=True,text=True).stdout.strip()
    try:
        root=Path(git("rev-parse","--show-toplevel")).resolve()
        if root!=args.repo.resolve():
            raise ValueError("pass the repository root")
        if git("rev-parse","HEAD")!=pins["commit"]:
            raise ValueError("HEAD differs; re-audit and rebase, never force this patch")
        if hashlib.sha256(patch.read_bytes()).hexdigest()!=pins["patch_sha256"]:
            raise ValueError("patch integrity mismatch")
        for name,expected in pins["blobs"].items():
            if not (root/name).is_file() or git("hash-object","--no-filters",name)!=expected:
                raise ValueError("pinned source changed: "+name)
        for name in pins["new_files"]:
            if (root/name).exists():
                raise ValueError("new path already exists; inspect for overlapping work: "+name)
        if git("status","--porcelain=v1","--untracked-files=all"):
            raise ValueError("checkout is not clean; preserve and reconcile all work")
        tracked=list(pins["blobs"])+pins["new_files"]
        if git("status","--porcelain=v1","--untracked-files=all","--",*tracked):
            raise ValueError("affected paths have changes; preserve and reconcile them")
        git("apply","--check","--whitespace=error-all",str(patch))
        print("PRECHECK PASSED: exact source identity and patch applicability. Not a build or acceptance result.")
        return 0
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        print("PRECHECK REFUSED:",str(exc),file=sys.stderr)
        if getattr(exc,"stderr",None): print(exc.stderr,file=sys.stderr)
        return 1

if __name__=="__main__": raise SystemExit(main())
