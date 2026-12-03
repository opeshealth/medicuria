"""Verify the original seed archive against its immutable Git and SHA-256 references."""
import hashlib
import io
import json
import subprocess
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
catalog = json.loads((root / "evidence/archived-brand-records.json").read_text(encoding="utf-8"))
entry = catalog["files"]["evidence/seed/MEDICURIA_Baseline_v0.1.0.zip"]
try:
    seed = subprocess.check_output(["git", "cat-file", "blob", entry["blob"]], cwd=root)
except subprocess.CalledProcessError:
    raise SystemExit("Original seed unavailable. Fetch the source commit in evidence/ARCHIVE.md and retry.")
if hashlib.sha256(seed).hexdigest() != entry["originalSha256"]:
    raise SystemExit("Archived seed digest mismatch")
with zipfile.ZipFile(io.BytesIO(seed)) as archive:
    manifest = json.loads(archive.read("evidence/INITIAL_MANIFEST_SHA256.json"))
    for relative, digest in manifest.items():
        if hashlib.sha256(archive.read(relative)).hexdigest() != digest:
            raise SystemExit(f"Original seed member digest mismatch: {relative}")
print(f"PASS: {len(manifest)} original seed entries match their embedded SHA-256 manifest")
