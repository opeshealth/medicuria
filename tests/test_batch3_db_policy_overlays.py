"""Batch 3 database files: the policy role lists (ALTER POLICY .. TO) and the foreign-key indexes.

Static only: the files are read and compared with the earlier files of the same service through tools/sql_policy_audit.py.
No database is contacted. Run: python tests/test_batch3_db_policy_overlays.py
"""
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
import sql_policy_audit as spa

POLICY_FILES = (
    'services/audit-core/db/migration/V006__m34_policy_named_roles.sql',
    'services/insurance-core/db/migration/V135__m20_policy_named_roles.sql',
    'services/integration-management-core/db/migration/V401__m35_policy_named_roles.sql',
    'services/operations-core/db/runtime-authority/R003__m31_template_definitions_policy_named_roles.sql',
    'services/portal-core/db/migration/V118__m18_policy_named_roles.sql',
    'services/privacy-core/db/runtime-authority/R002__m32_policy_named_roles.sql',
    'services/privacy-core/db/runtime-authority/R003__m32_consent_followups_policy_named_roles.sql',
    'services/referrals-core/db/runtime-authority/R002__m16_policy_named_roles.sql',
    'services/scheduling-core/db/migration/V016__m02_policy_named_roles.sql',
)
INDEX_FILES = (
    'services/analytics-core/db/migration/V014__m28_foreign_key_indexes.sql',
    'services/audit-core/db/migration/V007__m34_foreign_key_indexes.sql',
    'services/cell-lifecycle-core/db/migration/V005__m39_foreign_key_indexes.sql',
    'services/clinical-content-core/db/migration/V010__m30_foreign_key_indexes.sql',
    'services/clinical-core/db/migration/V499__clinical_foreign_key_indexes.sql',
    'services/clinical-core/db/migration/V1212__clinical_foreign_key_indexes_2.sql',
    'services/hr-payroll-core/db/migration/V503__m24_foreign_key_indexes.sql',
    'services/hr-payroll-core/db/migration/V1541__m24_foreign_key_indexes_2.sql',
    'services/insurance-core/db/migration/V136__m20_foreign_key_indexes.sql',
    'services/integration-management-core/db/migration/V402__m35_foreign_key_indexes.sql',
    'services/nutrition-core/db/migration/V008__m26_foreign_key_indexes.sql',
    'services/offline-sync-core/db/migration/V008__m38_foreign_key_indexes.sql',
    'services/operations-core/db/migration/V504__operations_foreign_key_indexes.sql',
    'services/pharmacy-core/db/migration/V009__m13_foreign_key_indexes.sql',
    'services/portal-core/db/migration/V119__m18_foreign_key_indexes.sql',
    'services/privacy-core/db/migration/V007__m32_foreign_key_indexes.sql',
    'services/programmes-core/db/migration/V015__programmes_foreign_key_indexes.sql',
    'services/referrals-core/db/migration/V008__m16_foreign_key_indexes.sql',
    'services/reliability-core/db/migration/V009__m40_foreign_key_indexes.sql',
    'services/scheduling-core/db/migration/V017__m02_foreign_key_indexes.sql',
    'services/specialty-core/db/migration/V109__m17_foreign_key_indexes.sql',
)
ALL_FILES = POLICY_FILES + INDEX_FILES

# A login that reads one of these tables through a policy of its own, so the policy changed here never decided what it reads.
# medicuria_schedule_dispatcher: SELECT on outbox only, policy dispatcher_read_outbox USING(true) (scheduling V007).
# medicuria_portal_dispatcher: SELECT on outbox only, policy dispatcher_read_outbox USING(true) (portal V340).
OWN_POLICY = {('scheduling-core', 'medicuria_schedule.outbox'): {'medicuria_schedule_dispatcher'},
              ('portal-core', 'medicuria_portal.outbox'): {'medicuria_portal_dispatcher'}}
# V008: the store writes its own proof rows. The policy of V006 already names this login, and a guard limits what it may write.
ALREADY_NAMED = {('audit-core', 'medicuria_audit.ingest_attestations'): {'medicuria_audit_runtime'}}
# Its key (tenant_id, patient_id) already finds the row of the foreign key; the third column adds nothing.
FOUND_BY_KEY = {('clinical-core', 'patient_hospital_numbers')}
# Where a role comes into being: the synthetic stack (secrets.sh writes the role lists db-init.sh creates) and the production chart.
ROLE_SOURCES = ('deploy/synthetic/init/secrets.sh', 'deploy/synthetic/init/db-init.sh',
                'deploy/production/chart/medicuria/templates/_helpers.tpl')
FORBIDDEN = re.compile(r'\b(DROP|TRUNCATE|DELETE|UPDATE|INSERT|GRANT|REVOKE|CREATE\s+(?!INDEX\s+IF\s+NOT\s+EXISTS\b)\w+|'
                       r'ALTER\s+(?!POLICY\b)\w+|DISABLE|CONCURRENTLY|EXECUTE|SECURITY\s+DEFINER|SET\s+ROLE)\b', re.I)
ALTER = re.compile(r'^ALTER POLICY (\w+) ON (\w+\.\w+) TO (\w+(?:, \w+)*)$')
INDEX = re.compile(r'^CREATE INDEX IF NOT EXISTS (\w+) ON (\w+(?:\.\w+)?) \((\w+(?:, \w+)*)\)$')


def service_of(rel):
    return rel.split('/')[1]


def model_before(rel):
    """The service's schema as the audit tool reads it from every file applied before rel, and the files after it."""
    service = service_of(rel)
    files = spa.ordered_files(ROOT / 'services' / service / 'db')
    names = [f.relative_to(ROOT).as_posix() for f in files]
    at = names.index(rel)
    scope = spa.Scope(service)
    for f, name in zip(files[:at], names[:at]):
        stmts, _ = spa.statements(f.read_text(encoding='utf-8'))
        for sql, _, dynamic in stmts:
            scope.where = name
            scope.apply(sql, dynamic)
    return scope, names[at + 1:]


def top_statements(rel):
    """Top-level statements of the file, comments removed, the DO body kept whole."""
    text = spa.strip_comments((ROOT / rel).read_text(encoding='utf-8'))
    return [spa.squash(s) for s, _ in spa.split_top(text, ';', depth_zero=False) if s.strip()]


class NewDatabaseFiles(unittest.TestCase):
    maxDiff = None

    def test_every_file_exists_once_and_no_version_is_used_twice(self):
        for rel in ALL_FILES:
            self.assertTrue((ROOT / rel).is_file(), rel)
        self.assertEqual(len(set(ALL_FILES)), len(ALL_FILES))
        result = spa.audit(ROOT)
        self.assertEqual([d for s in result['scopes'].values() for d in s['e_duplicate_versions']], [])

    def test_form_one_transaction_and_nothing_but_alter_policy_or_create_index_if_not_exists(self):
        for rel in ALL_FILES:
            stmts = top_statements(rel)
            self.assertEqual((stmts[0].upper(), stmts[-1].upper()), ('BEGIN', 'COMMIT'), rel)
            body = stmts[1:-1]
            self.assertTrue(body, rel)
            self.assertNotIn('BEGIN', [s.upper() for s in body], rel)
            self.assertNotIn('COMMIT', [s.upper() for s in body], rel)
            for s in body:
                if rel in POLICY_FILES and s.startswith('DO $guard$'):
                    # The guard only reads the catalogue and raises.
                    self.assertIsNone(FORBIDDEN.search(s), f'{rel}: guard changes something')
                    self.assertRegex(s, r'RAISE EXCEPTION')
                    continue
                self.assertRegex(s, ALTER if rel in POLICY_FILES else INDEX, rel)
                self.assertIsNone(FORBIDDEN.search(s), f'{rel}: {s}')
            if rel in POLICY_FILES:
                self.assertEqual(sum(s.startswith('DO $guard$') for s in body), 1, rel)
                self.assertTrue(body[0].startswith('DO $guard$'), f'{rel}: the guard must run before the first change')
            text = (ROOT / rel).read_text(encoding='utf-8')
            self.assertIn('Safe to apply again', text, rel)
            self.assertNotIn('\r', text.replace('\r\n', '\n'), rel)

    def test_policy_files_alter_only_existing_public_policies_to_exactly_the_roles_granted_on_the_table(self):
        sources = '\n'.join((ROOT / p).read_text(encoding='utf-8') for p in ROLE_SOURCES)
        for rel in POLICY_FILES:
            service = service_of(rel)
            scope, later = model_before(rel)
            # Only db/migration and db/runtime-authority reach this service's database (db-init.sh, migrate.sh); the files of
            # operations-core/db/source-authority are applied to the clinical and pharmacy databases.
            later = [n for n in later if '/db/migration/' in n or '/db/runtime-authority/' in n]
            # A later file matters only if it changes grants or policies on a table this file re-scopes (a new table's own GRANT/POLICY does not).
            mine = set(re.findall(r'ALTER POLICY\s+\w+\s+ON\s+([\w.]+)', (ROOT / rel).read_text(encoding='utf-8'), re.I))
            policy_roles = {r for m in re.finditer(r'ALTER POLICY[^;]*\bTO\s+([\w, ]+);', (ROOT / rel).read_text(encoding='utf-8'), re.I) for r in re.split(r',\s*', m.group(1).strip())}
            # A grant to, or a policy for, only a login of OWN_POLICY for that table leaves what this file re-scopes unchanged.
            def touches(n):
                text = (ROOT / n).read_text(encoding='utf-8')
                named = policy_roles
                for t in mine:
                    own = OWN_POLICY.get((service, t), set()) | ALREADY_NAMED.get((service, t), set())
                    pattern = r'\b(GRANT|REVOKE)\s[^;]*\bON\s+(TABLE\s+)?' + re.escape(t) + r'\b[^;]*|(CREATE|ALTER|DROP)\s+POLICY[^;]*\bON\s+' + re.escape(t) + r'\b[^;]*'
                    for m in re.finditer(pattern, text, re.I | re.S):
                        roles = set(re.findall(r'\b(?:TO|FROM)\s+(\w+)', m.group(0), re.I))
                        # The right to write a new column, for the role the policies name already, leaves the policies as they are.
                        if re.match(r'GRANT\s+(INSERT|UPDATE)\s*\(', m.group(0), re.I) and roles and roles <= named:
                            continue
                        if not (own and roles and roles <= own):
                            return True
                return False
            self.assertEqual([n for n in later if n not in ALL_FILES and touches(n)], [], f'{rel}: a later file changes grants or policies on its tables')
            stmts = top_statements(rel)
            guard = next(s for s in stmts if s.startswith('DO $guard$'))
            seen = set()
            for s in stmts:
                m = ALTER.match(s)
                if not m:
                    continue
                policy, table, roles = m.group(1), m.group(2), m.group(3).split(', ')
                self.assertNotIn((table, policy), seen, rel)
                seen.add((table, policy))
                self.assertIn(table, scope.tables, f'{rel}: {table} is not created by an earlier file')
                self.assertTrue(scope.tables[table]['created'], f'{rel}: {table}')
                self.assertIn((table, policy), scope.policies, f'{rel}: no earlier file creates {policy} on {table}')
                self.assertIsNone(scope.policies[(table, policy)]['to'], f'{rel}: {policy} on {table} already names roles')
                granted = set(scope.tables[table]['grants']) - OWN_POLICY.get((service, table), set())
                self.assertEqual(set(roles), granted, f'{rel}: {policy} on {table} must name the roles granted on the table, no more, no fewer')
                self.assertEqual(roles, sorted(roles), rel)
                # The guard checks the same list against the live catalogue before anything changes.
                wanted = "('%s', ARRAY[%s])" % (table.split('.')[1], ', '.join(f"'{r}'" for r in roles))
                self.assertIn(wanted, guard, f'{rel}: guard does not carry {table}')
                for role in roles:
                    self.assertRegex(role, r'^medicuria_[a-z0-9_]+$')
                    self.assertRegex(sources, rf'\b{role}\b', f'{rel}: {role} is created by no init script or chart')
                    self.assertIn(f"'{role}'", guard.split('IF problem IS NOT NULL')[0], f'{rel}: {role} is not checked for existence')
            self.assertTrue(seen, rel)
            self.assertEqual(len(re.findall(r"\('\w+', ARRAY\[", guard)), len({t for t, _ in seen}), f'{rel}: guard lists a table the file does not alter')

    def test_policies_left_alone_on_purpose_are_not_touched(self):
        altered = {(service_of(rel), m.group(2), m.group(1)) for rel in POLICY_FILES for s in top_statements(rel)
                   for m in [ALTER.match(s)] if m}
        # The typed-record writer is given column SELECT on episodes by commissioning, outside the migrations.
        self.assertNotIn(('specialty-core', 'medicuria_specialty.episodes', 'scope'), altered)
        for service in ('identity', 'staff-signin', 'clinical-core'):
            self.assertEqual([a for a in altered if a[0] == service], [])
        for a in altered:
            self.assertNotRegex(a[1], r'correlation|typed_|compiled_definition|m07_nutrition_delivery')

    def test_index_files_name_existing_tables_and_columns_once_within_the_name_limit(self):
        for rel in INDEX_FILES:
            scope, _ = model_before(rel)
            used = {i['name'] for t in scope.tables.values() for i in t['indexes'] if i['name']}
            used |= {n.split('.')[-1] for n in scope.tables}
            names = set()
            for s in top_statements(rel)[1:-1]:
                m = INDEX.match(s)
                name, table, columns = m.group(1), m.group(2), m.group(3).split(', ')
                self.assertLessEqual(len(name), 63, f'{rel}: {name}')
                self.assertTrue(name.startswith('fkx_'), name)
                self.assertNotIn(name, names, f'{rel}: {name} twice')
                self.assertNotIn(name, used, f'{rel}: {name} already names something in this service')
                names.add(name)
                self.assertIn(table, scope.tables, f'{rel}: {table} is not created by an earlier file')
                t = scope.tables[table]
                self.assertTrue(t['created'] and '/db/migration/' in t['created'], f'{rel}: {table}')
                for column in columns:
                    self.assertIn(column, t['columns'], f'{rel}: {table}.{column}')
                self.assertTrue(any(set(f['columns']) == set(columns[:len(f['columns'])]) for f in t['fks']),
                                f'{rel}: {name} leads with no foreign key of {table}')

    def test_the_audit_tool_counts_the_new_files(self):
        result = spa.audit(ROOT)
        left = {(name, p['table'], p['policy']) for name, s in result['scopes'].items() for p in s['a_policies_without_to']}
        for rel in POLICY_FILES:
            for s in top_statements(rel):
                m = ALTER.match(s)
                if m:
                    self.assertNotIn((service_of(rel), m.group(2), m.group(1)), left)
        # What stays without TO is the list this batch left alone on purpose (docs/engineering/db-policy-findings-2026-12-11.md).
        self.assertEqual({name for name, _, _ in left}, {'identity', 'staff-signin', 'clinical-core', 'specialty-core'})
        # Foreign keys still without an index: only keys made of the tenant, facility and cell columns alone.
        for name, s in result['scopes'].items():
            for f in s['f_foreign_keys_without_leading_index']:
                if (name, f['table']) in FOUND_BY_KEY:
                    continue
                self.assertLessEqual(set(f['columns']), {'tenant_id', 'facility_id', 'cell_id'}, f"{name} {f['table']}")


if __name__ == '__main__':
    unittest.main(verbosity=2)
