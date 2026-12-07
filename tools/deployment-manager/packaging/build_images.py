#!/usr/bin/env python3
"""Build every production image of the chart as an OCI archive and record its manifest digest.

It builds from deploy/production/images/images.json with each image's own Dockerfile. It writes
images.lock.json (what was built) and values.images.json (a Helm values overlay with digest-pinned references
for a local registry). It never pushes, signs or runs a container.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tarfile

DIGEST = re.compile(r"sha256:[0-9a-f]{64}")
REGISTRY = re.compile(r"[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?(:[0-9]{1,5})?")


class BuildRejected(Exception):
    pass


def manifest_digest(archive: Path) -> str:
    """The digest a registry will serve after this archive is pushed: exactly one linux/amd64 manifest."""
    try:
        with tarfile.open(archive) as tar:
            member = tar.getmember("index.json")
            if member.size > 1 << 20:
                raise BuildRejected("OCI index is too large")
            index = json.load(tar.extractfile(member))
    except (KeyError, tarfile.TarError, ValueError, OSError) as error:
        raise BuildRejected(f"{archive.name} is not a readable OCI archive") from error
    manifests = index.get("manifests") if isinstance(index, dict) else None
    if not isinstance(manifests, list) or len(manifests) != 1:
        raise BuildRejected(f"{archive.name} must hold exactly one image manifest")
    entry = manifests[0]
    platform = entry.get("platform", {})
    if platform.get("os") != "linux" or platform.get("architecture") != "amd64":
        raise BuildRejected(f"{archive.name} must be a linux/amd64 image")
    if not isinstance(entry.get("digest"), str) or not DIGEST.fullmatch(entry["digest"]):
        raise BuildRejected(f"{archive.name} has an invalid manifest digest")
    return entry["digest"]


def values_overlay(entries: list[dict], registry: str) -> dict:
    if not REGISTRY.fullmatch(registry):
        raise BuildRejected("registry must be a host name with an optional port, without a scheme or path")
    overlay: dict = {}
    for entry in entries:
        if not DIGEST.fullmatch(entry["manifestDigest"]):
            raise BuildRejected(f"{entry['name']} has an invalid digest")
        node = overlay
        for part in entry["valuesPath"].split("."):
            node = node.setdefault(part, {})
        node["image"] = {"repository": f"{registry}/medicuria/{entry['name']}", "digest": entry["manifestDigest"]}
    return overlay


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(8 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def build(root: Path, item: dict, output: Path, docker: str, resume: bool) -> dict:
    archive = output / f"{item['name']}.oci.tar"
    if archive.exists():
        if not resume:
            raise BuildRejected(f"{archive.name} already exists, use --resume to reuse it")
    else:
        command = [docker, "buildx", "build", "--file", item["dockerfile"], "--output", f"type=oci,dest={archive}", item["context"]]
        result = subprocess.run(command, cwd=root, timeout=3600, check=False)
        if result.returncode:
            archive.unlink(missing_ok=True)
            raise BuildRejected(f"building {item['name']} failed")
    return {"name": item["name"], "valuesPath": item["valuesPath"], "dockerfile": item["dockerfile"], "archive": archive.name,
            "size": archive.stat().st_size, "sha256": sha256(archive), "manifestDigest": manifest_digest(archive)}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[3])
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--registry", required=True, help="local registry host[:port] the images will be pushed to")
    parser.add_argument("--docker", default="docker")
    parser.add_argument("--only", help="comma separated image names")
    parser.add_argument("--resume", action="store_true", help="reuse archives that already exist")
    args = parser.parse_args()
    try:
        root = args.root.resolve(strict=True)
        listed = json.loads((root / "deploy/production/images/images.json").read_text(encoding="utf-8"))["images"]
        wanted = set(args.only.split(",")) if args.only else None
        if wanted and not wanted <= {item["name"] for item in listed}:
            raise BuildRejected("--only names an image that is not listed")
        args.output.mkdir(parents=True, exist_ok=True)
        built = [build(root, item, args.output, args.docker, args.resume) for item in listed if wanted is None or item["name"] in wanted]
        commit = subprocess.run(["git", "rev-parse", "HEAD"], cwd=root, capture_output=True, encoding="utf-8", check=False).stdout.strip()
        lock = {"apiVersion": "deployment.medicuria.io/images-lock-v1", "sourceCommit": commit, "images": built}
        (args.output / "images.lock.json").write_text(json.dumps(lock, indent=2) + "\n", encoding="utf-8", newline="\n")
        if wanted is None:
            (args.output / "values.images.json").write_text(json.dumps(values_overlay(built, args.registry), indent=2) + "\n", encoding="utf-8", newline="\n")
        print(json.dumps({"images": len(built), "bytes": sum(item["size"] for item in built), "overlay": wanted is None}))
        return 0
    except (BuildRejected, OSError, ValueError, KeyError, subprocess.TimeoutExpired) as error:
        print("image build refused: " + str(error), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
