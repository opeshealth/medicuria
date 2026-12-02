#!/usr/bin/env python3
"""Verify local provisioning bytes before a separately authorized Ansible run.

This checks content integrity and manifest bounds. Signature verification belongs
to SEDM's trusted release verifier and cannot be replaced by this command.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import stat
from pathlib import Path


class ManifestError(ValueError):
    """The local package set cannot safely be used."""


def read_manifest(path: Path) -> tuple[bytes, dict]:
    if path.is_symlink() or not stat.S_ISREG(path.stat().st_mode):
        raise ManifestError("package_manifest_path_invalid")
    with path.open("rb") as stream:
        raw = stream.read(2 * 1024 * 1024 + 1)
    if len(raw) > 2 * 1024 * 1024:
        raise ManifestError("manifest_too_large")

    def unique_fields(pairs):
        fields = {}
        for key, value in pairs:
            if key in fields:
                raise ManifestError("duplicate_manifest_field")
            fields[key] = value
        return fields

    try:
        return raw, json.loads(raw.decode("utf-8"), object_pairs_hook=unique_fields)
    except (UnicodeError, json.JSONDecodeError) as error:
        raise ManifestError("package_manifest_unreadable") from error


def validate(directory: Path, manifest: dict) -> dict:
    if not isinstance(manifest, dict) or set(manifest) != {"apiVersion", "packages"}:
        raise ManifestError("package_manifest_fields_invalid")
    if manifest["apiVersion"] != "deployment.medicuria.io/packages/v1":
        raise ManifestError("package_manifest_version_unsupported")
    packages = manifest["packages"]
    if not isinstance(packages, list) or not 1 <= len(packages) <= 4096:
        raise ManifestError("package_count_invalid")
    root = directory.resolve(strict=True)
    seen_names: set[str] = set()
    seen_files: set[str] = set()
    verified = []
    for package in packages:
        if not isinstance(package, dict) or set(package) != {"name", "version", "file", "sha256"}:
            raise ManifestError("package_fields_invalid")
        patterns = {
            "name": r"[a-z0-9][a-z0-9+.-]+",
            "version": r"[A-Za-z0-9.+:~_-]+",
            "file": r"[A-Za-z0-9][A-Za-z0-9+._~%-]*\.deb",
            "sha256": r"[a-f0-9]{64}",
        }
        for key, pattern in patterns.items():
            value = package[key]
            if not isinstance(value, str) or len(value) > 255 or not re.fullmatch(pattern, value):
                raise ManifestError(f"package_{key}_invalid")
        if package["sha256"] == "0" * 64:
            raise ManifestError("placeholder_digest_refused")
        if package["name"] in seen_names or package["file"] in seen_files:
            raise ManifestError("duplicate_package_refused")
        seen_names.add(package["name"])
        seen_files.add(package["file"])
        path = root / package["file"]
        if path.is_symlink() or not path.is_file() or path.resolve().parent != root:
            raise ManifestError("package_path_invalid")
        digest = hashlib.sha256()
        with path.open("rb") as stream:
            for block in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(block)
        if digest.hexdigest() != package["sha256"]:
            raise ManifestError("package_integrity_failed")
        verified.append({"name": package["name"], "version": package["version"], "sha256": digest.hexdigest()})
    return {
        "status": "CONTENT_INTEGRITY_VERIFIED",
        "signatureVerified": False,
        "hostChangesAuthorized": False,
        "packages": verified,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("manifest", type=Path)
    arguments = parser.parse_args()
    try:
        _, manifest = read_manifest(arguments.manifest)
        report = validate(arguments.directory, manifest)
    except (ManifestError, OSError, json.JSONDecodeError) as error:
        print(json.dumps({"status": "REFUSED", "code": str(error) if isinstance(error, ManifestError) else "package_input_unreadable"}))
        return 2
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
