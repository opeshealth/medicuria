"""Fence for the quarantined clinical-core appointment slice (V012-V014 + org.medicuria.scheduling).

Decision record: docs/program/mega600/M02_CLINICAL_CORE_QUARANTINE_DECISION_2026-11-08.md
scheduling-core is the only M02 implementation. The older clinical-core slice stays in the tree (its
migrations are part of applied history and it is unit-tested), but it must remain unreachable: no
production wiring, no grants, no policies, no overlay, no BFF route. If any assertion here must change,
that is a decision to be made explicitly, not a side effect.
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CC = ROOT / "services/clinical-core"
MIGRATIONS = [CC / "db/migration" / n for n in (
    "V012__appointment_reservation_quarantine.sql",
    "V013__appointment_restricted_audit_quarantine.sql",
    "V014__appointment_idempotency_quarantine.sql")]
PKG = CC / "src/main/java/org/medicuria/scheduling"


def _text(p):
    return p.read_text(encoding="utf-8")


def test_quarantine_migrations_carry_no_authority():
    for m in MIGRATIONS:
        s = _text(m)
        assert not re.search(r"^\s*CREATE\s+POLICY", s, re.M | re.I), m.name
        assert not re.search(r"^\s*GRANT\s", s, re.M | re.I), m.name
        for t in re.findall(r"CREATE TABLE IF NOT EXISTS (\w+)", s):
            assert t.endswith("_quarantine"), (m.name, t)


def test_no_runtime_authority_overlay_touches_quarantine_tables():
    for r in (CC / "db/runtime-authority").glob("*.sql"):
        assert "appointment" not in _text(r).lower(), r.name


def test_quarantined_java_slice_is_unreachable_from_the_rest_of_clinical_core():
    assert PKG.is_dir()
    for j in (CC / "src/main/java").rglob("*.java"):
        if PKG in j.parents:
            continue
        assert "org.medicuria.scheduling" not in _text(j), f"{j} reaches the quarantined scheduling slice"
    for j in PKG.rglob("*.java"):
        s = _text(j)
        assert not re.search(r"@(Rest)?Controller|HttpServer|HttpHandler|@RequestMapping", s), f"{j.name} exposes an endpoint"


def test_scheduling_bff_targets_scheduling_core_not_clinical_core():
    route = _text(ROOT / "apps/web/app/api/scheduling/proxy/[...segments]/route.ts")
    assert "MEDICURIA_SCHEDULING_API_ORIGIN" in route
    assert "MEDICURIA_CC" not in route and "clinical-core" not in route


def test_scheduling_core_owns_the_live_appointment_tables():
    live = _text(ROOT / "services/scheduling-core/db/migration/V001__m02_resource_appointments.sql")
    assert "CREATE TABLE" in live and "appointment" in live.lower()


def test_decision_record_exists_and_names_the_slice():
    d = _text(ROOT / "docs/program/mega600/M02_CLINICAL_CORE_QUARANTINE_DECISION_2026-11-08.md")
    for token in ("V012", "V013", "V014", "scheduling-core", "org.medicuria.scheduling"):
        assert token in d
