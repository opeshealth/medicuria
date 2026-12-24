#!/usr/bin/env python3
"""Assemble a reproducible SEDM engineering candidate from actual built artifacts.

This tool never generates signing keys or marks a candidate deployable. Signing
is optional and uses medicuriactl's existing signed offline-bundle implementation.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile


sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from deploy.provisioning.validate_local_packages import ManifestError, read_manifest, validate as validate_packages

BINARY_NAME = "medicuria-deployment-manager-linux-amd64"
MANIFEST_NAME = "medicuria-deployment-manifest.json"
SBOM_NAME = "medicuria-software-bill-of-materials.json"
CHECKSUM_NAME = "medicuria-deployment-manager-checksums.txt"


class Rejected(Exception):
    pass


def canonical(value: object) -> bytes:
    return json.dumps(value, ensure_ascii=False, indent=2).encode("utf-8")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def invoke(arguments: list[str], cwd: Path) -> str:
    result = subprocess.run(arguments, cwd=cwd, capture_output=True, encoding="utf-8", timeout=120, check=False,
                            env={**os.environ, "PYTHONUTF8": "1"})
    if result.returncode:
        raise Rejected("required build metadata command failed: " + Path(arguments[0]).name)
    return result.stdout


def go_metadata(go: str, binary: Path, root: Path) -> dict:
    output = invoke([go, "version", "-m", str(binary)], root)
    lines = output.splitlines()
    if not lines or "go1.27.4" not in lines[0]:
        raise Rejected("candidate must be built with the approved SEDM Go 1.27.4 toolchain")
    dependencies = []
    settings = {}
    for line in lines[1:]:
        fields = line.strip().split("\t")
        if len(fields) >= 3 and fields[0] == "dep":
            dependencies.append({"type": "library", "name": fields[1], "version": fields[2], "scope": "required"})
        if len(fields) == 2 and fields[0] == "build" and "=" in fields[1]:
            key, value = fields[1].split("=", 1)
            if key in {"GOOS", "GOARCH", "CGO_ENABLED", "vcs.revision", "vcs.modified"}:
                settings[key] = value
    if not dependencies:
        raise Rejected("compiled Go dependency metadata is missing")
    if settings.get("GOOS") != "linux" or settings.get("GOARCH") != "amd64" or settings.get("CGO_ENABLED") != "0":
        raise Rejected("candidate must be a statically built Linux amd64 CLI")
    return {"goVersion": "go1.27.4", "components": dependencies, "buildSettings": settings}


def ui_metadata(node: str, root: Path) -> dict:
    script = """const fs=require('node:fs');const path=require('node:path');const p=require('./package.json');
const lock=JSON.parse(fs.readFileSync('./package-lock.json','utf8'));const components=[];const expected={};const absentOptional=[];
for(const [location,pin] of Object.entries(lock.packages)){if(!location)continue;
const name=location.split('node_modules/').at(-1);expected[name]=pin.version;
const file=path.join(location,'package.json');if(!fs.existsSync(file)){if(pin.optional){absentOptional.push(name);continue;}throw new Error('locked dependency is not installed');}
const actual=JSON.parse(fs.readFileSync(file,'utf8'));components.push({type:'library',name,version:actual.version,scope:pin.dev?'optional':'required'});}
process.stdout.write(JSON.stringify({components,expected:{...expected,...p.dependencies,...p.devDependencies},absentOptional}));"""
    try:
        return json.loads(invoke([node, "-e", script], root / "apps/deployment-manager"))
    except (ValueError, OSError) as error:
        raise Rejected("actual UI dependency metadata is unavailable") from error


def require_regular(path: Path) -> None:
    if path.is_symlink() or not path.is_file():
        raise Rejected("only regular, nonsymlink release inputs are allowed")


def copy_file(source: Path, target: Path, *, executable: bool = False) -> None:
    require_regular(source)
    target.parent.mkdir(parents=True, exist_ok=True)
    with source.open("rb") as incoming, target.open("xb") as outgoing:
        shutil.copyfileobj(incoming, outgoing)
    target.chmod(0o755 if executable else 0o644)


def inventory_manifest(root: Path) -> list[str]:
    raw = invoke(["git", "ls-files", "-z", "services/*/db/*.sql", "services/*/db/**/*.sql"], root)
    paths = sorted({path for path in raw.split("\0") if path.endswith(".sql")})
    if not paths:
        raise Rejected("tracked database migration source is required in the candidate")
    return paths


def include_os_packages(payload: Path, directory: Path, manifest_path: Path) -> tuple[list[dict], dict]:
    """Stage the explicit provisioning set and recheck its bytes before publication."""
    try:
        raw_manifest, manifest = read_manifest(manifest_path)
        validate_packages(directory, manifest)
        target = payload / "offline" / "os-packages"
        target.mkdir(parents=True)
        for item in manifest["packages"]:
            copy_file(directory / item["file"], target / item["file"])
        validate_packages(target, manifest)
    except ManifestError as error:
        raise Rejected(f"offline OS package set refused: {error}") from error
    (target / "manifest.json").write_bytes(raw_manifest)
    components = [
        {"type": "library", "group": "deb", "name": item["name"], "version": item["version"],
         "scope": "required", "hashes": [{"alg": "SHA-256", "content": item["sha256"]}]}
        for item in manifest["packages"]
    ]
    return components, {"packageCount": len(components), "manifest": "offline/os-packages/manifest.json",
                        "manifestSha256": hashlib.sha256(raw_manifest).hexdigest()}


def include_images(payload: Path, directory: Path, source_commit: str) -> tuple[list[dict], dict]:
    """Stage the OCI image archives recorded by build_images.py after rechecking every byte and digest."""
    from build_images import BuildRejected, manifest_digest
    directory = directory.resolve(strict=True)
    target = payload / "offline" / "images"
    try:
        lock_path = directory / "images.lock.json"
        lock = json.loads(read_limited(lock_path, 4 * 1024 * 1024))
        if lock.get("apiVersion") != "deployment.medicuria.io/images-lock-v1" or not isinstance(lock.get("images"), list) or not 1 <= len(lock["images"]) <= 100:
            raise Rejected("image lock file is invalid")
        if lock.get("sourceCommit") != source_commit:
            raise Rejected("images were built from a different source commit than this candidate")
        expected = {"images.lock.json", "values.images.json"}
        components = []
        for item in lock["images"]:
            archive = item["archive"]
            if not re.fullmatch(r"[a-z][a-z0-9-]{0,62}\.oci\.tar", archive) or archive in expected:
                raise Rejected("unsafe image archive name")
            expected.add(archive)
            path = directory / archive
            require_regular(path)
            if path.stat().st_size != item["size"] or sha256(path) != item["sha256"]:
                raise Rejected(f"image archive {archive} differs from its recorded size or checksum")
            if manifest_digest(path) != item["manifestDigest"]:
                raise Rejected(f"image archive {archive} holds a different manifest than recorded")
            components.append({"type": "container", "name": item["name"], "version": item["manifestDigest"], "scope": "required",
                               "hashes": [{"alg": "SHA-256", "content": item["sha256"]}]})
        require_regular(directory / "values.images.json")
        if {path.name for path in directory.iterdir()} != expected:
            raise Rejected("image directory holds files that the lock file does not list")
        target.mkdir(parents=True)
        for name in sorted(expected):
            copy_file(directory / name, target / name)
    except (BuildRejected, KeyError, TypeError, ValueError) as error:
        raise Rejected(f"offline image set refused: {error}") from error
    return components, {"imageCount": len(components), "lock": "offline/images/images.lock.json", "lockSha256": sha256(target / "images.lock.json")}


def read_limited(path: Path, limit: int) -> bytes:
    require_regular(path)
    data = path.read_bytes()
    if len(data) > limit:
        raise Rejected("input exceeds its size limit")
    return data


# Builds the release folder from the tracked files, the Linux program and the wizard. Refuses an existing output and incomplete input.
def assemble(root: Path, binary: Path, ui_dist: Path, destination: Path, release: str,
             source_commit: str, source_dirty: bool, go_info: dict, ui_info: dict,
             source_inventory: dict | None = None, *, os_packages: Path | None = None,
             os_package_manifest: Path | None = None, images: Path | None = None) -> dict:
    root = root.resolve(strict=True)
    binary = binary.resolve(strict=True)
    ui_dist = ui_dist.resolve(strict=True)
    destination = destination.resolve()
    if destination.exists() or destination.is_symlink():
        raise Rejected("candidate output already exists")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,127}", release):
        raise Rejected("invalid release identifier")
    require_regular(binary)
    with binary.open("rb") as stream:
        header = stream.read(20)
    if len(header) < 20 or header[:5] != b"\x7fELF\x02" or header[18:20] != b"\x3e\x00":
        raise Rejected("expected a real Linux amd64 ELF executable")
    if not (ui_dist / "index.html").is_file() or not (ui_dist / "assets/app.js").is_file():
        raise Rejected("build the real management UI before packaging")
    forbidden_outputs = [ui_dist, root / "deploy", root / "tools/deployment-manager/schemas"]
    if any(destination == directory or directory in destination.parents for directory in forbidden_outputs):
        raise Rejected("candidate output must be outside its release input directories")
    if (os_packages is None) != (os_package_manifest is None):
        raise Rejected("supply both the offline OS package directory and manifest")
    if os_packages is not None and destination.is_relative_to(os_packages.resolve(strict=True)):
        raise Rejected("candidate output must be outside the OS package directory")
    destination.parent.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=".sedm-candidate-", dir=destination.parent))
    try:
        payload = staging / "payload"
        payload.mkdir()
        copy_file(binary, payload / BINARY_NAME, executable=True)
        allowed_ui_extensions = {".html", ".js", ".css", ".svg", ".woff2", ".png"}
        for path in sorted(ui_dist.rglob("*")):
            if path.is_symlink():
                raise Rejected("UI symlinks are forbidden")
            if path.is_dir():
                continue
            relative_ui = path.relative_to(ui_dist).as_posix()
            # Font licence and provenance records ship with the fonts they describe, nowhere else.
            font_record = relative_ui.startswith("assets/fonts/") and path.suffix in {".txt", ".json"} and path.name in {"LICENSE.txt", "source.json"}
            if path.suffix not in allowed_ui_extensions and not font_record:
                raise Rejected("unexpected management UI release file")
            copy_file(path, payload / "apps/deployment-manager/dist" / path.relative_to(ui_dist))
        source_directories = [
            "tools/deployment-manager/schemas", "deploy/production/chart/medicuria",
            "deploy/profiles", "deploy/provisioning", "deploy/ha", "deploy/recovery", "deploy/monitoring",
        ]
        for directory in source_directories:
            source = root / directory
            if not source.is_dir():
                raise Rejected("required deployment source directory is missing")
            for path in sorted(source.rglob("*")):
                if path.is_symlink():
                    raise Rejected("deployment source symlink refused")
                if path.is_dir() or "__pycache__" in path.parts or path.suffix == ".pyc" or path.name in {".gitignore", ".gitattributes"}:
                    continue
                if path.suffix not in {".json", ".yaml", ".yml", ".tpl", ".j2", ".cfg", ".md", ".py", ".txt"}:
                    raise Rejected("unexpected deployment release source type")
                copy_file(path, payload / path.relative_to(root))
        migrations = inventory_manifest(root)
        for relative in migrations:
            copy_file(root / relative, payload / relative)
        if source_inventory is None:
            inventory = root / "docs/deployment-manager/inventory/baseline.json"
            copy_file(inventory, payload / "medicuria-deployment-inventory.json")
        else:
            (payload / "medicuria-deployment-inventory.json").write_bytes(canonical(source_inventory))
        copy_file(root / "docs/deployment-manager/README.md", payload / "README.md")
        components = go_info["components"] + ui_info["components"]
        os_package_status = None
        if os_packages is not None:
            packages, os_package_status = include_os_packages(payload, os_packages, os_package_manifest)
            components.extend(packages)
        image_status = None
        if images is not None:
            image_components, image_status = include_images(payload, images, source_commit)
            components.extend(image_components)
            copy_file(root / "deploy/production/images/images.json", payload / "deploy/production/images/images.json")
        components.sort(key=lambda item: (item["name"], item["version"], item.get("group", "")))
        sbom = {"bomFormat": "CycloneDX", "specVersion": "1.6", "version": 1,
                "metadata": {"component": {"type": "application", "name": "Medicuria Enterprise Deployment Manager", "version": release},
                             "properties": [{"name": "medicuria:qualification", "value": "unsigned-engineering-candidate"}]},
                "components": components}
        (payload / SBOM_NAME).write_bytes(canonical(sbom))
        mismatches = [{"name": item["name"], "expected": ui_info["expected"].get(item["name"]), "actual": item["version"]}
                      for item in ui_info["components"] if ui_info["expected"].get(item["name"]) != item["version"]]
        status = {"apiVersion": "medicuria.sedm.release-candidate.v1", "sourceCommit": source_commit,
                  "sourceDirty": source_dirty, "release": release, "signed": False,
                  "productionAuthorized": False, "offlineInstallationDemonstrated": False,
                  "migrationSourceIncluded": len(migrations), "uiDependencyVersionMismatches": mismatches,
                  "blockers": ["release authority signing key and trust distribution", "third-party licence and dependency security review",
                               "complete pinned OS, Kubernetes, OCI images, identity, KMS and monitoring payload",
                               "migration/source-to-image provenance and quarantined migration review",
                               "real offline installation, upgrade, HA and commissioning rehearsals"]}
        if os_package_status is not None:
            status["offlineOsPackageSet"] = os_package_status
        if image_status is not None:
            status["offlineImageSet"] = image_status
            status["blockers"] = [item for item in status["blockers"] if not item.startswith("complete pinned OS")] + [
                "Kubernetes distribution, identity provider, secret store, KMS and monitoring images are not in this candidate",
                "clinical-core needs a site key-management adapter in a derived image"]
        (payload / "RELEASE_STATUS.json").write_bytes(canonical(status))
        artifacts = []
        for path in sorted(payload.rglob("*")):
            if path.is_file():
                artifacts.append({"path": path.relative_to(payload).as_posix(), "sha256": sha256(path), "size": path.stat().st_size,
                                  "executable": path.name == BINARY_NAME or bool(path.stat().st_mode & 0o111)})
        manifest = {"apiVersion": "deployment.medicuria.io/release-v1", "release": release, "artifacts": artifacts}
        (staging / MANIFEST_NAME).write_bytes(canonical(manifest))
        checksums = [f"{sha256(path)}  {path.relative_to(staging).as_posix()}" for path in sorted(staging.rglob("*")) if path.is_file()]
        (staging / CHECKSUM_NAME).write_text("\n".join(checksums) + "\n", encoding="utf-8", newline="\n")
        os.replace(staging, destination)
        return status
    finally:
        if staging.exists():
            shutil.rmtree(staging)


# Signs through the Go program only; the private key is never read here and must lie outside the release. Then checks what was signed.
def sign_candidate(cli: Path, candidate: Path, signing_key: Path, bundle: Path, release: str) -> None:
    if candidate.resolve() in signing_key.resolve().parents:
        raise Rejected("signing key must remain outside the candidate")
    invoke([str(cli), "offline", "bundle", "build", "--input", str(candidate / "payload"), "--bundle", str(bundle),
            "--key", str(signing_key), "--release", release], candidate)
    # The Go signer writes public metadata sidecars for both supported codecs.
    # Python neither decompresses the archive nor handles private key bytes.
    manifest_sidecar = Path(str(bundle) + ".manifest.json")
    signature_sidecar = Path(str(bundle) + ".signature")
    for path, limit in [(manifest_sidecar, 16 * 1024 * 1024), (signature_sidecar, 1024)]:
        require_regular(path)
        if path.stat().st_size > limit:
            raise Rejected("signer metadata sidecar exceeds its size limit")
    signed_manifest = manifest_sidecar.read_bytes()
    signature = signature_sidecar.read_bytes()
    try:
        if len(base64.b64decode(signature.strip(), validate=True)) != 64:
            raise ValueError("invalid signature length")
        declared = json.loads(signed_manifest)
        if declared["apiVersion"] != "deployment.medicuria.io/release-v1" or declared["release"] != release:
            raise ValueError("unexpected manifest authority or release")
        artifacts = declared["artifacts"]
        if not isinstance(artifacts, list) or not artifacts or len(artifacts) > 50000:
            raise ValueError("invalid sidecar artifact list")
        seen = set()
        payload = (candidate / "payload").resolve(strict=True)
        for artifact in artifacts:
            relative = artifact["path"]
            if not isinstance(relative, str):
                raise ValueError("invalid sidecar artifact path")
            parts = relative.split("/")
            if "\\" in relative or ":" in relative or any(part in {"", ".", ".."} for part in parts) or relative in seen:
                raise ValueError("unsafe or duplicate sidecar artifact path")
            seen.add(relative)
            path = (payload / relative).resolve(strict=True)
            if payload not in path.parents:
                raise ValueError("sidecar artifact escapes candidate")
            require_regular(path)
            if artifact["size"] != path.stat().st_size or artifact["sha256"] != sha256(path):
                raise ValueError("signed sidecar differs from candidate bytes")
        actual_paths = {path.relative_to(payload).as_posix() for path in payload.rglob("*") if path.is_file()}
        if seen != actual_paths:
            raise ValueError("signer omitted or added candidate artifacts")
    except (ValueError, KeyError, TypeError, OSError) as error:
        raise Rejected("signer public metadata does not match the complete candidate payload") from error
    # The CLI's signed manifest is authoritative for the exact packaged payload.
    (candidate / MANIFEST_NAME).write_bytes(signed_manifest)
    (candidate / "medicuria-offline-bundle-signature").write_bytes(signature)
    # Keep status honest: production authorization and payload completeness remain denied.
    (candidate / "SIGNING_STATUS.json").write_bytes(canonical({"signedByExplicitAuthority": True, "productionAuthorized": False,
                                                              "bundle": bundle.name, "sha256": sha256(bundle)}))
    checksums = [f"{sha256(path)}  {path.relative_to(candidate).as_posix()}" for path in sorted(candidate.rglob("*"))
                 if path.is_file() and path.name != CHECKSUM_NAME]
    (candidate / CHECKSUM_NAME).write_text("\n".join(checksums) + "\n", encoding="utf-8", newline="\n")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[3])
    parser.add_argument("--binary", type=Path, required=True)
    parser.add_argument("--ui-dist", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--release", required=True)
    parser.add_argument("--go", default="go")
    parser.add_argument("--node", default="node")
    parser.add_argument("--sign-with-cli", type=Path)
    parser.add_argument("--signing-key", type=Path)
    parser.add_argument("--bundle", type=Path)
    parser.add_argument("--os-packages", type=Path, help="Directory with approved local Debian packages")
    parser.add_argument("--os-package-manifest", type=Path, help="Existing exact-version provisioning manifest")
    parser.add_argument("--images", type=Path, help="Directory written by build_images.py")
    args = parser.parse_args()
    root = args.root.resolve(strict=True)
    try:
        signing = [args.sign_with_cli, args.signing_key, args.bundle]
        if any(signing) and not all(signing):
            raise Rejected("signing requires --sign-with-cli, --signing-key and --bundle together")
        source = invoke(["git", "rev-parse", "HEAD"], root).strip()
        dirty = bool(invoke(["git", "status", "--porcelain"], root).strip())
        current_inventory = json.loads(invoke([sys.executable, str(root / "tools/deployment-manager/inventory/scan.py"), "--root", str(root)], root))
        actual_go_info = go_metadata(args.go, args.binary.resolve(strict=True), root)
        if actual_go_info["buildSettings"].get("vcs.revision") != source:
            raise Rejected("compiled CLI source revision differs from the current repository commit")
        status = assemble(root, args.binary, args.ui_dist, args.output, args.release, source, dirty,
                          actual_go_info, ui_metadata(args.node, root), current_inventory,
                          os_packages=args.os_packages, os_package_manifest=args.os_package_manifest, images=args.images)
        if any(signing):
            sign_candidate(args.sign_with_cli.resolve(strict=True), args.output.resolve(strict=True),
                           args.signing_key.resolve(strict=True), args.bundle.resolve(), args.release)
        print(json.dumps({"output": str(args.output), "sourceCommit": status["sourceCommit"], "signed": bool(all(signing)),
                          "productionAuthorized": False, "uiDependencyVersionMismatches": status["uiDependencyVersionMismatches"]}))
        return 0
    except (Rejected, OSError, ValueError, subprocess.TimeoutExpired) as error:
        parser.exit(1, "SEDM candidate packaging refused: " + str(error) + "\n")


if __name__ == "__main__":
    raise SystemExit(main())
