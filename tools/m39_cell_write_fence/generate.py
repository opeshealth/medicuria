#!/usr/bin/env python3
"""One source for the M39 cell write fence of every service database.

generate.py           write the migrations and the Java declaration of every service in SERVICES
generate.py --check   fail when a generated file differs, when the clinical V145 rules differ from the template, or when a service database has no fence decision

A merged migration never changes. To change the fence later, add a new template and a new migration number instead of editing these.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent

# service: (migration version, schema that holds the hospital data, Java package, Spring service)
SERVICES = {
    'analytics-core': ('V007', 'synqoria_analytics', 'org.synqoria.analytics', True),
    'analytics-feed': ('V003', 'synqoria_analytics_feed', 'org.synqoria.analyticsfeed', False),
    'audit-core': ('V005', 'synqoria_audit', 'org.synqoria.auditcore', True),
    'audit-relay': ('V004', 'synqoria_audit_relay', 'org.synqoria.auditrelay', False),
    'clinical-content-core': ('V003', 'synqoria_content', 'org.synqoria.content', True),
    'hr-payroll-core': ('V006', 'synqoria_hr', 'org.synqoria.hr', True),
    'insurance-core': ('V132', 'synqoria_insurance', 'org.synqoria.insurance', True),
    'integration-management-core': ('V007', 'synqoria_integration', 'org.synqoria.integrationmanagement', True),
    'nutrition-core': ('V005', 'synqoria_nutrition', 'org.synqoria.nutrition', True),
    'offline-sync-core': ('V005', 'synqoria_offline', 'org.synqoria.offline', True),
    'operations-core': ('V159', 'synqoria_operations', 'org.synqoria.operations', True),
    'pharmacy-core': ('V007', 'synqoria_pharmacy', 'org.synqoria.pharmacy', True),
    'portal-core': ('V116', 'synqoria_portal', 'org.synqoria.portal', True),
    'privacy-core': ('V005', 'synqoria_privacy', 'org.synqoria.privacy', True),
    'referrals-core': ('V005', 'synqoria_referral', 'org.synqoria.referrals', True),
    'scheduling-core': ('V012', 'synqoria_schedule', 'org.synqoria.scheduling', True),
    'specialty-core': ('V103', 'synqoria_specialty', 'org.synqoria.specialty', True),
}
CLINICAL_DELIVERY = 'V158'
# Databases that are not fenced. Each reason is repeated in docs/program/handoffs/M39_CELL_WRITE_FENCE_2026-12-03.md.
NOT_FENCED = {
    'cell-lifecycle-core': 'the management plane that performs the move; it holds no hospital data and must keep writing while a cell is fenced',
    'identity': 'sign-out, grant revocation and emergency access must keep working in a fenced cell; its schema is applied by a database administrator, not by the migrator',
    'reliability-core': 'incident and recovery evidence must stay recordable while a cell is fenced',
}


def render(name: str, **values: str) -> str:
    text = (HERE / name).read_text(encoding='utf-8')
    for key, value in values.items():
        text = text.replace('{{' + key + '}}', value)
    left = re.search(r'\{\{[A-Z_]+\}\}', text)
    if left:
        raise SystemExit(f'{name}: unset placeholder {left.group(0)}')
    return text


def service_values(service: str) -> dict[str, str]:
    _, data, package, _ = SERVICES[service]
    fence = data + '_fence'
    return dict(SERVICE=service, DATA=data, FENCE=fence, DELIVERY=fence, PACKAGE=package,
                FACILITY_SETTING='synqoria.facility', UNFENCED='m39_unfenced_tables')


def outputs() -> dict[Path, str]:
    out = {}
    for service, (version, _, package, spring) in SERVICES.items():
        base, values = ROOT / 'services' / service, service_values(service)
        out[base / f'db/migration/{version}__m39_cell_write_fence.sql'] = render('fence.sql.tmpl', **values) + render('delivery.sql.tmpl', **values)
        java = base / 'src/main/java' / package.replace('.', '/')
        out[java / 'CellPlacements.java'] = render('CellPlacements.java.tmpl', **values)
        if spring:
            out[java / 'CellPlacementWiring.java'] = render('CellPlacementWiring.java.tmpl', **values)
    if CLINICAL_DELIVERY:
        values = dict(FENCE='public', DATA='public', DELIVERY='synqoria_clinical_fence', UNFENCED='m39_unfenced_clinical_tables')
        out[ROOT / f'services/clinical-core/db/migration/{CLINICAL_DELIVERY}__m39_cell_fence_delivery.sql'] = (
            '-- GENERATED from tools/m39_cell_write_fence/delivery.sql.tmpl for clinical-core. Do not edit. The fence itself is V145.\n'
            '-- The receipts live outside the public schema, so V145 does not count them as clinical tables.' + render('delivery.sql.tmpl', **values))
    return out


def lf(path: Path) -> str:
    return path.read_bytes().replace(b'\r\n', b'\n').decode('utf-8')


BODIES = ('lease', 'attach', 'statement', 'row', 'mode')


def body(sql: str, tag: str) -> str:
    found = re.search(rf'\${tag}\$(.*?)\${tag}\$', sql, re.S)
    if not found:
        raise SystemExit(f'${tag}$ not found')
    return found.group(1)


def problems() -> list[str]:
    bad = []
    for path, text in outputs().items():
        if not path.exists() or lf(path) != text:
            bad.append(f'{path.relative_to(ROOT).as_posix()} differs from its template')
    # The clinical fence was written first. Its rules must stay identical to the shared template.
    clinical = lf(ROOT / 'services/clinical-core/db/migration/V145__m39_cell_write_fence.sql')
    shared = render('fence.sql.tmpl', SERVICE='clinical-core', DATA='public', FENCE='public', FACILITY_SETTING='app.facility_id')
    for tag in BODIES:
        if body(clinical, tag).replace('m39_unfenced_clinical_tables', 'm39_unfenced_tables') != body(shared, tag):
            bad.append(f'clinical V145 ${tag}$ differs from the shared fence')
    for migrations in sorted((ROOT / 'services').glob('*/db')):
        service = migrations.parent.name
        if service != 'clinical-core' and service not in SERVICES and service not in NOT_FENCED:
            bad.append(f'{service} has a database but no fence decision')
    return bad


def main() -> int:
    if '--check' in sys.argv[1:]:
        bad = problems()
        print('\n'.join(bad) or f'M39 cell write fence: {len(SERVICES)} service databases match the shared source, {len(NOT_FENCED)} excluded with a reason')
        return 1 if bad else 0
    for path, text in outputs().items():
        path.write_bytes(text.encode('utf-8'))
    print('\n'.join(problems()) or 'written')
    return 0


if __name__ == '__main__':
    sys.exit(main())
