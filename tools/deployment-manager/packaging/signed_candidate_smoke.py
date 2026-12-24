#!/usr/bin/env python3
"""Exercise real candidate signing/import with an isolated, explicitly synthetic key.

This creates no production trust, starts no infrastructure, and removes its private
temporary test directory after checking restored payload bytes and signatures.
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from assemble import CHECKSUM_NAME, MANIFEST_NAME, Rejected, sha256


KEYGEN = r'''package main

import (
    "crypto/ed25519"
    "crypto/rand"
    "crypto/x509"
    "encoding/pem"
    "os"
    "path/filepath"
)

func main() {
    public, private, err := ed25519.GenerateKey(rand.Reader)
    if err != nil {
        panic("synthetic key generation failed")
    }
    privateDER, err := x509.MarshalPKCS8PrivateKey(private)
    if err != nil {
        panic("synthetic private key encoding failed")
    }
    publicDER, err := x509.MarshalPKIXPublicKey(public)
    if err != nil {
        panic("synthetic public key encoding failed")
    }
    privatePEM := pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: privateDER})
    if err = os.WriteFile(filepath.Join(os.Args[1], "synthetic-signing-key.pem"), privatePEM, 0600); err != nil {
        panic("synthetic key fixture write failed")
    }
    publicPEM := pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: publicDER})
    if err = os.WriteFile(filepath.Join(os.Args[1], "synthetic-trust.pub"), publicPEM, 0600); err != nil {
        panic("synthetic public key fixture write failed")
    }
}
'''


def command(arguments: list[str], root: Path, *, timeout: int = 180) -> str:
    result = subprocess.run(arguments, cwd=root, capture_output=True, encoding="utf-8", timeout=timeout,
                            env={**os.environ, "PYTHONUTF8": "1", "GOTOOLCHAIN": "local"})
    if result.returncode:
        raise Rejected("synthetic signing smoke command failed: " + Path(arguments[0]).name)
    return result.stdout


# Signs, packs and restores a release with throw-away keys, and checks that nothing changed and that no key was packed.
def smoke(root: Path, go: Path, cli: Path, binary: Path, ui_dist: Path, package_inputs: list[str]) -> dict:
    temporary = Path(tempfile.mkdtemp(prefix="medicuria-sedm-signing-smoke-"))
    try:
        helper = temporary / "synthetic-keygen.go"
        helper.write_text(KEYGEN, encoding="utf-8")
        command([str(go), "run", str(helper), str(temporary)], root / "tools/deployment-manager")
        candidate = temporary / "candidate"
        bundle = temporary / "medicuria-offline-bundle.tar.zst"
        signing_key = temporary / "synthetic-signing-key.pem"
        trust_key = temporary / "synthetic-trust.pub"
        command([sys.executable, str(Path(__file__).with_name("assemble.py")), "--root", str(root),
                 "--binary", str(binary), "--ui-dist", str(ui_dist), "--output", str(candidate),
                 "--release", "synthetic-signing-smoke", "--go", str(go),
                 "--sign-with-cli", str(cli), "--signing-key", str(signing_key), "--bundle", str(bundle), *package_inputs], root)
        with bundle.open("rb") as stream:
            if stream.read(4) != bytes([0x28, 0xb5, 0x2f, 0xfd]):
                raise Rejected("requested .tar.zst candidate did not use Zstandard")
        if (candidate / MANIFEST_NAME).read_bytes() != Path(str(bundle) + ".manifest.json").read_bytes():
            raise Rejected("candidate manifest differs from signer public sidecar")
        if (candidate / "medicuria-offline-bundle-signature").read_bytes() != Path(str(bundle) + ".signature").read_bytes():
            raise Rejected("candidate detached signature differs from signer public sidecar")
        restored = temporary / "restored"
        command([str(cli), "offline", "bundle", "import", "--bundle", str(bundle),
                 "--output", str(restored), "--key", str(trust_key)], root)
        manifest = json.loads((candidate / MANIFEST_NAME).read_text(encoding="utf-8"))
        for artifact in manifest["artifacts"]:
            if "synthetic-signing-key" in artifact["path"] or "synthetic-trust.pub" in artifact["path"]:
                raise Rejected("signing fixture was included in the candidate")
            path = restored / artifact["path"]
            if path.stat().st_size != artifact["size"] or sha256(path) != artifact["sha256"]:
                raise Rejected("restored signed artifact differs from candidate")
        checksums = (candidate / CHECKSUM_NAME).read_text(encoding="utf-8").splitlines()
        for line in checksums:
            expected, relative = line.split("  ", 1)
            if sha256(candidate / relative) != expected:
                raise Rejected("post-sign candidate checksum differs")
        status = json.loads((candidate / "SIGNING_STATUS.json").read_text(encoding="utf-8"))
        if status["productionAuthorized"]:
            raise Rejected("synthetic signing improperly authorized production")
        if package_inputs:
            package_dir = restored / "offline/os-packages"
            report = json.loads(command([sys.executable, str(root / "deploy/provisioning/validate_local_packages.py"),
                                         str(package_dir), str(package_dir / "manifest.json")], root))
            if report["status"] != "CONTENT_INTEGRITY_VERIFIED":
                raise Rejected("restored OS packages failed provisioning verification")
        return {"status": "PASSED", "restoredOsPackagesVerified": bool(package_inputs), "codec": "zstd", "signingAuthority": "isolated_synthetic_test_key",
                "signedPayloadFiles": len(manifest["artifacts"]), "signedArchiveSha256": sha256(bundle),
                "publicSidecarsVerified": True, "restoredArtifactHashesVerified": True,
                "postSigningChecksumsVerified": True, "privateKeyExcluded": True, "productionAuthorized": False}
    finally:
        resolved = temporary.resolve(strict=True)
        if resolved.parent != Path(tempfile.gettempdir()).resolve(strict=True) or not resolved.name.startswith("medicuria-sedm-signing-smoke-"):
            raise Rejected("refusing temporary signing fixture cleanup outside expected directory")
        shutil.rmtree(resolved)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--execute-synthetic-signing", action="store_true", required=True)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[3])
    parser.add_argument("--go", type=Path, required=True)
    parser.add_argument("--cli", type=Path, required=True)
    parser.add_argument("--binary", type=Path, required=True)
    parser.add_argument("--ui-dist", type=Path, required=True)
    parser.add_argument("--os-packages", type=Path)
    parser.add_argument("--os-package-manifest", type=Path)
    arguments = parser.parse_args()
    package_inputs = []
    if arguments.os_packages is not None or arguments.os_package_manifest is not None:
        if arguments.os_packages is None or arguments.os_package_manifest is None:
            parser.error("supply both OS package inputs")
        if arguments.os_package_manifest.is_symlink():
            parser.error("package_manifest_path_invalid")
        package_inputs = ["--os-packages", str(arguments.os_packages.absolute()),
                          "--os-package-manifest", str(arguments.os_package_manifest.absolute())]
    try:
        result = smoke(arguments.root.resolve(strict=True), arguments.go.resolve(strict=True), arguments.cli.resolve(strict=True),
                       arguments.binary.resolve(strict=True), arguments.ui_dist.resolve(strict=True), package_inputs)
        print(json.dumps(result))
        return 0
    except (Rejected, OSError, ValueError, subprocess.TimeoutExpired) as error:
        parser.exit(1, "SEDM synthetic signing smoke failed: " + str(error) + "\n")


if __name__ == "__main__":
    raise SystemExit(main())
