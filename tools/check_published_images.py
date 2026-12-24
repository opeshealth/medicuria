#!/usr/bin/env python3
"""Check that registers/published-images.json covers every compose build: entry.

Fails when a service in deploy/synthetic/compose*.yaml has a build: section whose
image is not in the register, or whose context/dockerfile differs from it.
With --changed BASE HEAD it prints a JSON list of services to rebuild instead.
"""
from __future__ import annotations

import fnmatch
import glob
import json
import os
import subprocess
import sys

import yaml

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
REGISTER = os.path.join(ROOT, "registers", "published-images.json")
COMPOSE_DIR = os.path.join(ROOT, "deploy", "synthetic")


class _Loader(yaml.SafeLoader):
    pass


def _any_tag(loader, suffix, node):
    if suffix == "reset":
        return None  # compose "!reset": the overlay removes the key
    if isinstance(node, yaml.ScalarNode):
        return loader.construct_scalar(node)
    if isinstance(node, yaml.SequenceNode):
        return loader.construct_sequence(node)
    return loader.construct_mapping(node)


_Loader.add_multi_constructor("!", _any_tag)


def _rel(path: str) -> str:
    rel = os.path.relpath(os.path.normpath(path), ROOT).replace("\\", "/")
    return "." if rel == "." else rel


def compose_builds() -> list[dict]:
    found = []
    for f in sorted(glob.glob(os.path.join(COMPOSE_DIR, "compose*.yaml"))):
        with open(f, encoding="utf-8") as fh:
            doc = yaml.load(fh, Loader=_Loader) or {}
        for name, svc in (doc.get("services") or {}).items():
            if not isinstance(svc, dict) or not svc.get("build"):
                continue
            b = svc["build"]
            if isinstance(b, str):
                b = {"context": b}
            ctx = os.path.join(COMPOSE_DIR, b.get("context", "."))
            dockerfile = os.path.join(ctx, b.get("dockerfile") or "Dockerfile")
            found.append({
                "file": os.path.basename(f),
                "service": name,
                "image": svc.get("image"),
                "context": _rel(ctx),
                "dockerfile": _rel(dockerfile),
            })
    return found


def compose_pulled_images() -> list[tuple[str, str, str]]:
    """(file, service, image repo) for every ghcr.io/opeshealth/medicuria-* image a compose file pulls."""
    out = []
    for f in sorted(glob.glob(os.path.join(COMPOSE_DIR, "compose*.yaml"))):
        with open(f, encoding="utf-8") as fh:
            doc = yaml.load(fh, Loader=_Loader) or {}
        for name, svc in (doc.get("services") or {}).items():
            img = svc.get("image") if isinstance(svc, dict) else None
            if isinstance(img, str) and img.startswith("ghcr.io/opeshealth/medicuria-"):
                out.append((os.path.basename(f), name, img.split("@")[0].split(":")[0]))
    return out


def load_register() -> dict:
    with open(REGISTER, encoding="utf-8") as fh:
        return json.load(fh)


# Compares the images that the compose files use with the register of published ones, in both directions.
def check() -> int:
    reg = load_register()
    by_image = {i["composeImage"]: i for i in reg["images"] if i.get("composeImage")}
    errors = []
    for b in compose_builds():
        where = f"{b['file']}:{b['service']}"
        if not b["image"]:
            errors.append(f"{where}: build: without image:, cannot map to a published image")
            continue
        entry = by_image.get(b["image"])
        if entry is None:
            errors.append(f"{where}: image {b['image']} missing from registers/published-images.json")
            continue
        if entry["context"] != b["context"] or entry["dockerfile"] != b["dockerfile"]:
            errors.append(
                f"{where}: register has context={entry['context']} dockerfile={entry['dockerfile']}, "
                f"compose has context={b['context']} dockerfile={b['dockerfile']}")
    published = {i["image"] for i in reg["images"]}
    for f, name, repo in compose_pulled_images():
        if repo not in published:
            errors.append(f"{f}:{name}: pulls {repo}, which publish-images.yml never publishes")
    for e in reg["images"]:
        for key in ("service", "context", "dockerfile", "image", "paths"):
            if not e.get(key):
                errors.append(f"{e.get('service', '?')}: register entry lacks {key}")
        if not e.get("composeImage") and not e.get("usedBy"):
            errors.append(f"{e['service']}: not a compose build, so usedBy must say what uses it")
        if not os.path.isfile(os.path.join(ROOT, e["dockerfile"])):
            errors.append(f"{e['service']}: dockerfile {e['dockerfile']} not found")
    for e in errors:
        print(f"ERROR {e}", file=sys.stderr)
    if not errors:
        print(f"published-images register covers all {len(compose_builds())} compose build entries")
    return 1 if errors else 0


# Prints the services to build for a change. When the earlier commit is not known, it prints all of them.
def changed(base: str, head: str) -> int:
    reg = load_register()
    allsvc = [i["service"] for i in reg["images"]]
    if not base or set(base) == {"0"}:
        print(json.dumps(allsvc))
        return 0
    try:
        out = subprocess.run(["git", "diff", "--name-only", base, head], cwd=ROOT,
                             check=True, capture_output=True, text=True).stdout
    except subprocess.CalledProcessError:
        print(json.dumps(allsvc))  # unknown base (force push, shallow): rebuild all
        return 0
    files = [f for f in out.splitlines() if f]
    if any(f in reg.get("globalPaths", []) for f in files):
        print(json.dumps(allsvc))
        return 0
    picked = []
    for i in reg["images"]:
        for p in i["paths"]:
            if any(f == p or (p.endswith("/") and f.startswith(p)) or fnmatch.fnmatch(f, p) for f in files):
                picked.append(i["service"])
                break
    print(json.dumps(picked))
    return 0


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[1] == "--changed":
        sys.exit(changed(sys.argv[2], sys.argv[3]))
    sys.exit(check())
