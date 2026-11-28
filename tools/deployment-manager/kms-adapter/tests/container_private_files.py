"""Copy only named synthetic fixture files into an isolated Linux private volume."""
import json
import os
from pathlib import Path
import shutil
import sys

allowed = {"password.txt", "client.p12", "ca.pem", "client-key.pem", "server.hcl", "token.txt", "receipts.txt"}
directory = Path("/fixture")
directory.chmod(0o700)
request = json.load(sys.stdin)
for name in request.get("copy", []):
    if name not in allowed: raise SystemExit(2)
    shutil.copyfile(Path("/source") / name, directory / name)
    (directory / name).chmod(0o600)
for name, value in request.get("write", {}).items():
    if name not in allowed or not isinstance(value, str): raise SystemExit(2)
    path = directory / name
    with path.open("w", encoding="utf-8") as output: output.write(value)
    path.chmod(0o600)
print(json.dumps({"filesWritten": len(request.get("copy", [])) + len(request.get("write", {}))}))
