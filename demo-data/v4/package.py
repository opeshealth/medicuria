#!/usr/bin/env python3
"""Package only a validated dataset; check the recorded PostgreSQL data hash first."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import zipfile
from generate import ROOT
from validate import validate


def main():
    generated = ROOT / "generated"
    payload = generated / "medicuria-demo-v4.json"
    data = json.loads(payload.read_text())
    report = validate(data)
    digest = hashlib.sha256(payload.read_bytes()).hexdigest()
    postgres = json.loads((ROOT / "POSTGRES-VERIFICATION.json").read_text())
    if postgres.get("result") != "PASS" or postgres.get("dataset_sha256") != digest:
        raise SystemExit("PostgreSQL verification missing or stale: rerun the actual database tests")
    sql_digest = hashlib.sha256((generated/'MEDICURIA_500_PATIENTS.sql').read_bytes()).hexdigest()
    if postgres.get('sql_sha256') != sql_digest:
        raise SystemExit('SQL import verification is stale: rerun PostgreSQL tests for these exact SQL bytes')
    run = subprocess.run([sys.executable, str(ROOT / "test_dataset.py")], text=True, capture_output=True)
    if run.returncode:
        raise SystemExit(run.stdout + run.stderr)
    (ROOT / "UNIT-VERIFICATION.txt").write_text(run.stdout + run.stderr)
    (ROOT / "DATA-VERIFICATION.json").write_text(json.dumps(report, indent=2)+"\n")
    mapping = {
        "dataset_sha256":digest, "fixture_schema":"medicuria_demo_v4", "fixture_tables":len(data["records"]),
        "fixture_sql_status":"VERIFIED_POSTGRESQL_18_6", "installed_application_import":"NOT_RUN",
        "native_registry_adapter":{
            "status":"VERIFIED_AGAINST_RELEVANT_REPOSITORY_MIGRATIONS",
            "script":"native-registration.sql", "patients":500, "practitioners":100,
            "native_tables":["patient_master_index", "patient_registration_demographics", "practitioner_registry"],
            "imported_patient_fields":["id", "name", "date_of_birth", "sex", "language", "registered_at"],
            "credentials_or_permissions_created":False, "support_workers_imported_into_hr":False,
            "full_running_stack_tested":False,
        },
        "table_imports":{},
        "next_steps":"APPLICATION-IMPORT-HANDOFF.md",
    }
    for table, rows in data["records"].items():
        mapping["table_imports"][table] = {
            "rows":len(rows), "fixture_sql":"VERIFIED", "native_application_import":
                "PARTIAL_FIELDS_REGISTRY_ADAPTER" if table == "patients" else "DIRECTORY_ONLY_REGISTRY_ADAPTER" if table == "practitioners" else "NOT_IMPLEMENTED",
        }
    (ROOT / "IMPORT-COVERAGE.json").write_text(json.dumps(mapping, indent=2)+"\n")
    files = {}
    for path in sorted(generated.rglob("*")):
        if path.is_file(): files[path.relative_to(generated).as_posix()] = path.read_bytes()
    for path in sorted(ROOT.iterdir()):
        if path.is_file() and path.suffix in (".py", ".sql", ".md", ".json", ".txt") and path.name != "ARCHIVE-SHA256.txt":
            if path.name == "departments.json":
                files["source/"+path.name] = path.read_bytes()
            elif path.suffix == ".py":
                files["source/"+path.name] = path.read_bytes()
            else:
                files[path.name] = path.read_bytes()
    # The generator's supporting files are beside its source in the extracted package.
    for name in ("views.sql", "assertions.sql"):
        files["source/"+name] = (ROOT/name).read_bytes()
    checksums = "".join(f"{hashlib.sha256(raw).hexdigest()}  {name}\n" for name, raw in sorted(files.items()))
    files["SHA256SUMS.txt"] = checksums.encode()
    archive = ROOT.parent / "MEDICURIA_Demo_Dataset_v4_500.zip"
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name, raw in sorted(files.items()):
            info = zipfile.ZipInfo(name, (2026,12,5,0,0,0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            z.writestr(info, raw)
    with zipfile.ZipFile(archive) as z:
        if z.testzip() is not None: raise RuntimeError("Archive CRC verification failed")
        for name, raw in files.items():
            if z.read(name) != raw: raise RuntimeError(f"Archive roundtrip mismatch: {name}")
    sha = hashlib.sha256(archive.read_bytes()).hexdigest()
    (ROOT/"ARCHIVE-SHA256.txt").write_text(f"{sha}  {archive.name}\n")
    print(json.dumps({"archive":str(archive), "sha256":sha, "bytes":archive.stat().st_size, "entries":len(files), "dataset":report}))


if __name__ == "__main__":
    main()
