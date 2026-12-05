#!/usr/bin/env python3
"""Verify this unpacked handoff against its included SHA-256 manifest; not a trust signature."""
from pathlib import Path
import hashlib, json, sys
root = Path(__file__).resolve().parent
manifest = json.loads((root / 'sha256-manifest.json').read_text(encoding='utf-8'))
errors = []
for name, expected in manifest.items():
    target = root / name
    if not target.is_file() or target.is_symlink() or not target.resolve().is_relative_to(root):
        errors.append(f'missing or unsafe: {name}'); continue
    if hashlib.sha256(target.read_bytes()).hexdigest() != expected:
        errors.append(f'hash mismatch: {name}')
if errors:
    print('\n'.join(errors)); sys.exit(1)
print(f'All {len(manifest)} listed files match SHA-256 checksums. Not a clinical or release signature.')
