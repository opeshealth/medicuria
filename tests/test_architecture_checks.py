"""The module-boundary and backend-runtime checks catch new breaches and keep their baselines shrinking."""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BOUNDARIES = ROOT / "tools" / "check_module_boundaries.py"
RUNTIMES = ROOT / "tools" / "check_backend_runtimes.py"


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def tree(tmp: Path, triage_sql: str = "SELECT 1") -> Path:
    write(tmp / "registers/module-boundaries.d/demo-core.json", json.dumps({
        "service": "demo-core", "deployable": "clinical",
        "kernel": {"packages": ["org.medicuria.shared"], "tables": ["outbox"]},
        "modules": [
            {"code": "M01", "name": "Registration", "packages": ["org.medicuria.registration"], "tables": ["patient_*"], "dependsOn": []},
            {"code": "M03", "name": "Triage", "packages": ["org.medicuria.triage"], "tables": ["triage_*"], "dependsOn": ["M01"]},
        ],
        "legacy": {"packages": [], "tables": []},
    }))
    write(tmp / "services/demo-core/db/migration/V001__tables.sql",
          "CREATE TABLE patient_index(id uuid);\nCREATE TABLE triage_cases(id uuid);\nCREATE TABLE outbox(id uuid);\n")
    write(tmp / "services/demo-core/src/main/java/org/medicuria/registration/Patients.java",
          'package org.medicuria.registration;\nclass Patients { String q = "SELECT * FROM patient_index"; }\n')
    write(tmp / "services/demo-core/src/main/java/org/medicuria/triage/Cases.java",
          f'package org.medicuria.triage;\nclass Cases {{ String q = "{triage_sql}"; }}\n')
    return tmp


def run(script: Path, root: Path, *extra: str) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, str(script), "--root", str(root), *extra], capture_output=True, text=True)


def test_own_tables_and_kernel_pass(tmp_path):
    root = tree(tmp_path, "INSERT INTO triage_cases VALUES (1); INSERT INTO outbox VALUES (1)")
    result = run(BOUNDARIES, root)
    assert result.returncode == 0, result.stdout


def test_reading_another_modules_table_fails(tmp_path):
    root = tree(tmp_path, "SELECT * FROM triage_cases JOIN patient_index USING (id)")
    result = run(BOUNDARIES, root)
    assert result.returncode == 1
    assert "foreign-sql:demo-core:M03->M01:patient_index" in result.stdout


def test_baseline_freezes_todays_breach_and_must_shrink(tmp_path):
    root = tree(tmp_path, "SELECT * FROM patient_index")
    assert run(BOUNDARIES, root, "--write-baseline").returncode == 0
    assert run(BOUNDARIES, root).returncode == 0
    tree(tmp_path, "SELECT * FROM triage_cases")          # the breach is fixed ...
    result = run(BOUNDARIES, root)
    assert result.returncode == 1                          # ... so its baseline entry must go in the same change
    assert "FIXED" in result.stdout


def test_unowned_table_and_unregistered_service_fail(tmp_path):
    root = tree(tmp_path)
    write(root / "services/demo-core/db/migration/V002__more.sql", "CREATE TABLE stray_things(id uuid);\n")
    write(root / "services/other-core/src/main/java/org/medicuria/other/A.java", "package org.medicuria.other;\nclass A {}\n")
    out = run(BOUNDARIES, root).stdout
    assert "unowned-table:demo-core:stray_things" in out
    assert "unregistered-service:other-core" in out


def test_runtime_check_flags_plain_main_jdk_server_and_web_sql(tmp_path):
    write(tmp_path / "services/x-core/src/main/java/org/medicuria/x/Main.java",
          "package org.medicuria.x;\nimport com.sun.net.httpserver.HttpServer;\n"
          "class Main { public static void main(String[] a) throws Exception { java.sql.DriverManager.getConnection(\"\"); } }\n")
    write(tmp_path / "services/y-core/src/main/java/org/medicuria/y/App.java",
          "package org.medicuria.y;\nclass App { public static void main(String[] a) { SpringApplication.run(App.class, a); } }\n")
    write(tmp_path / "apps/web/lib/store.mjs", 'import pg from "pg";\n')
    write(tmp_path / "apps/web/lib/store.test.mjs", 'import pg from "pg";\n')
    out = run(RUNTIMES, tmp_path).stdout
    assert "non-spring-main:services/x-core/src/main/java/org/medicuria/x/Main.java" in out
    assert "jdk-http-server:services/x-core" in out
    assert "raw-jdbc:services/x-core" in out
    assert "web-sql:apps/web/lib/store.mjs" in out
    assert "y-core" not in out
    assert "store.test.mjs" not in out
