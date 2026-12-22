"""SQL policy audit (tools/sql_policy_audit.py): each report a-f on small SQL fixtures in a temporary folder.

No database is contacted. Run: python tests/test_sql_policy_audit.py
"""
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
import sql_policy_audit as spa


class Audit(unittest.TestCase):
    def run_audit(self, files, service='svc-core'):
        """files: {'migration/V001__a.sql': sql}. Returns that service's report."""
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        for rel, sql in files.items():
            p = Path(d.name) / 'services' / service / 'db' / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(sql, encoding='utf-8')
        self.result = spa.audit(d.name)
        return self.result['scopes'][service]

    # ---- a. policies without TO
    def test_a_policy_without_to_is_listed_with_file_line_and_grantees(self):
        s = self.run_audit({'migration/V001__a.sql':
            "CREATE TABLE app.t (id uuid PRIMARY KEY, cell_id uuid);\n"
            "GRANT SELECT,INSERT ON app.t TO app_runtime;\n"
            "CREATE POLICY scoped ON app.t USING (cell_id IS NOT NULL);\n"
            "CREATE POLICY named ON app.t FOR SELECT TO app_runtime USING (cell_id IS NOT NULL);\n"})
        self.assertEqual(s['policies'], 2)
        self.assertEqual([(p['table'], p['policy'], p['at']) for p in s['a_policies_without_to']],
                         [('app.t', 'scoped', 'services/svc-core/db/migration/V001__a.sql:3')])
        self.assertEqual(s['a_policies_without_to'][0]['grantees'], {'app_runtime': ['INSERT', 'SELECT']})

    def test_a_later_alter_policy_to_clears_the_finding(self):
        s = self.run_audit({
            'migration/V001__a.sql': "CREATE TABLE app.t (id uuid);\nCREATE POLICY scoped ON app.t USING (id IS NOT NULL);\n",
            'migration/V002__b.sql': "ALTER POLICY scoped ON app.t TO app_runtime;\n"})
        self.assertEqual(s['a_policies_without_to'], [])
        self.assertEqual(s['policies'], 1)

    def test_a_later_drop_policy_clears_the_finding_and_the_count(self):
        s = self.run_audit({
            'migration/V001__a.sql': "CREATE TABLE app.t (id uuid);\nCREATE POLICY scoped ON app.t USING (id IS NOT NULL);\n",
            'migration/V010__b.sql': "DROP POLICY IF EXISTS scoped ON app.t;\n"})
        self.assertEqual((s['policies'], s['a_policies_without_to']), (0, []))

    def test_a_files_apply_in_version_order_then_runtime_authority(self):
        # V010 sorts before V002 by name; the R overlay runs after every V file.
        s = self.run_audit({
            'migration/V010__drop.sql': "DROP POLICY scoped ON app.t;\n",
            'migration/V002__make.sql': "CREATE TABLE app.t (id uuid);\nCREATE POLICY scoped ON app.t USING (id IS NOT NULL);\n",
            'runtime-authority/R001__again.sql': "CREATE POLICY scoped ON app.t USING (id IS NOT NULL);\n"})
        self.assertEqual([p['at'] for p in s['a_policies_without_to']],
                         ['services/svc-core/db/runtime-authority/R001__again.sql:1'])

    def test_a_foreach_loop_is_expanded_and_marked_dynamic(self):
        s = self.run_audit({'migration/V001__a.sql':
            "CREATE TABLE app.a (id uuid);\nCREATE TABLE app.b (id uuid);\n"
            "DO $$\nDECLARE rel text;\nBEGIN\n FOREACH rel IN ARRAY ARRAY['a','b'] LOOP\n"
            "  EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',rel);\n"
            "  EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY',rel);\n"
            "  EXECUTE format('CREATE POLICY scoped ON app.%I USING '||\n   '(id::text = current_setting(''app.x'',true))',rel);\n"
            " END LOOP;\nEND $$;\n"})
        self.assertEqual(sorted(p['table'] for p in s['a_policies_without_to']), ['app.a', 'app.b'])
        self.assertTrue(all(p['dynamic'] for p in s['a_policies_without_to']))
        self.assertEqual(s['a_policies_without_to'][0]['at'].split(':')[-1], '9')
        self.assertEqual((s['b_enable_without_force'], s['b_no_row_security'], s['unparsed']), ([], [], []))

    def test_a_dynamic_sql_that_cannot_be_expanded_is_unparsed_not_guessed(self):
        s = self.run_audit({'migration/V001__a.sql':
            "CREATE TABLE app.a (id uuid);\n"
            "DO $$ DECLARE t text; BEGIN FOR t IN SELECT tablename FROM pg_tables LOOP\n"
            " EXECUTE format('CREATE POLICY p ON app.%I USING (true)',t);\nEND LOOP; END $$;\n"
            "DO $$ DECLARE scope text := 'x'; BEGIN\n EXECUTE 'CREATE POLICY q ON app.a USING ('||scope||')';\nEND $$;\n"})
        self.assertEqual(s['policies'], 0)
        self.assertEqual([u['at'].split(':')[-1] for u in s['unparsed']], ['3', '6'])

    def test_a_comments_and_strings_are_not_statements(self):
        s = self.run_audit({'migration/V001__a.sql':
            "CREATE TABLE app.t (id uuid, note text DEFAULT 'CREATE POLICY x ON app.t; USING (true)');\n"
            "-- CREATE POLICY commented ON app.t USING (true);\n/* CREATE POLICY blocked ON app.t; */\n"
            "CREATE FUNCTION app.f() RETURNS void LANGUAGE sql AS $f$ SELECT 'CREATE POLICY y ON app.t' $f$;\n"})
        self.assertEqual((s['policies'], s['tables'], s['unparsed']), (0, 1, []))

    # ---- b. ENABLE / FORCE
    def test_b_enable_without_force_and_no_row_security(self):
        s = self.run_audit({'migration/V001__a.sql':
            "CREATE TABLE app.enabled_only (id uuid);\nCREATE TABLE app.both (id uuid);\nCREATE TABLE app.neither (id uuid);\n"
            "ALTER TABLE app.enabled_only ENABLE ROW LEVEL SECURITY;\n"
            "ALTER TABLE app.both ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;\n"})
        self.assertEqual([t['table'] for t in s['b_enable_without_force']], ['app.enabled_only'])
        self.assertEqual([t['table'] for t in s['b_no_row_security']], ['app.neither'])

    def test_b_net_state_follows_later_files(self):
        s = self.run_audit({
            'migration/V001__a.sql': "CREATE TABLE app.late (id uuid);\nALTER TABLE app.late ENABLE ROW LEVEL SECURITY;\n"
                                     "CREATE TABLE app.undone (id uuid);\nALTER TABLE app.undone ENABLE ROW LEVEL SECURITY;\n"
                                     "ALTER TABLE app.undone FORCE ROW LEVEL SECURITY;\n",
            'migration/V002__b.sql': "ALTER TABLE app.late FORCE ROW LEVEL SECURITY;\nALTER TABLE app.undone NO FORCE ROW LEVEL SECURITY;\n"})
        self.assertEqual([t['table'] for t in s['b_enable_without_force']], ['app.undone'])

    def test_b_unqualified_and_qualified_names_are_one_table(self):
        s = self.run_audit({'migration/V001__a.sql':
            "CREATE TABLE IF NOT EXISTS public.t (id uuid);\nALTER TABLE t ENABLE ROW LEVEL SECURITY;\nALTER TABLE t FORCE ROW LEVEL SECURITY;\n"})
        self.assertEqual((s['tables'], s['b_enable_without_force'], s['b_no_row_security']), (1, [], []))

    def test_b_table_created_elsewhere_is_reported_apart(self):
        s = self.run_audit({'migration/V001__a.sql': "ALTER TABLE other.t ENABLE ROW LEVEL SECURITY;\n"})
        self.assertEqual((s['tables'], s['b_enable_without_force']), (0, []))
        self.assertEqual(s['b_row_security_on_tables_created_elsewhere'], [{'table': 'other.t', 'enabled': True, 'forced': False}])

    # ---- c. literal true
    def test_c_literal_true_lists_the_role(self):
        s = self.run_audit({'migration/V001__a.sql':
            "CREATE TABLE app.outbox (id uuid, cell_id uuid);\n"
            "CREATE POLICY read_all ON app.outbox FOR SELECT TO app_dispatcher USING (true);\n"
            "CREATE POLICY write_all ON app.outbox FOR INSERT TO app_dispatcher WITH CHECK ( ( TRUE ) );\n"
            "CREATE POLICY open ON app.outbox USING(true) WITH CHECK(true);\n"
            "CREATE POLICY scoped ON app.outbox TO app_runtime USING (cell_id IS NOT NULL AND true);\n"})
        got = {p['policy']: (p['to'], p['using_true'], p['with_check_true']) for p in s['c_literal_true']}
        self.assertEqual(got, {'read_all': (['app_dispatcher'], True, False), 'write_all': (['app_dispatcher'], False, True),
                               'open': (['PUBLIC'], True, True)})

    def test_c_later_alter_policy_using_clears_it(self):
        s = self.run_audit({
            'migration/V001__a.sql': "CREATE TABLE app.t (id uuid);\nCREATE POLICY p ON app.t TO r USING (true);\n",
            'migration/V002__b.sql': "ALTER POLICY p ON app.t USING (id IS NOT NULL);\n"})
        self.assertEqual(s['c_literal_true'], [])

    # ---- d. patient_id
    def test_d_patient_id_policies_and_uncovered_tables(self):
        s = self.run_audit({
            'migration/V001__a.sql':
                "CREATE TABLE app.covered (id uuid, patient_id uuid NOT NULL);\nCREATE TABLE app.bare (id uuid, patient_id uuid);\n"
                "CREATE TABLE app.dropped_later (id uuid, patient_id uuid);\nCREATE TABLE app.no_patient (id uuid);\n"
                "CREATE POLICY own ON app.covered TO r USING (patient_id::text = current_setting('app.patient', true));\n"
                "CREATE POLICY own ON app.dropped_later TO r USING (patient_id IS NOT NULL);\n"
                "CREATE POLICY cell ON app.bare TO r USING (id IS NOT NULL);\n",
            'migration/V002__b.sql': "DROP POLICY own ON app.dropped_later;\nALTER TABLE app.no_patient ADD COLUMN IF NOT EXISTS patient_id uuid;\n"})
        self.assertEqual([(p['table'], p['policy']) for p in s['d_subject_scoped_policies']], [('app.covered', 'own')])
        self.assertEqual([t['table'] for t in s['d_unscoped_subject_tables']],
                         ['app.bare', 'app.dropped_later', 'app.no_patient'])
        self.assertEqual(s['d_subject_tables'], 4)

    # ---- e. duplicate versions
    def test_e_duplicate_versions_per_folder(self):
        s = self.run_audit({'migration/V007__a.sql': "SELECT 1;\n", 'migration/V007__b.sql': "SELECT 1;\n",
                            'migration/V008__c.sql': "SELECT 1;\n", 'runtime-authority/R007__d.sql': "SELECT 1;\n",
                            'runtime-authority/R008__e.sql': "SELECT 1;\n", 'runtime-authority/R08__f.sql': "SELECT 1;\n"})
        self.assertEqual(s['e_duplicate_versions'], [
            {'folder': 'services/svc-core/db/migration', 'version': 'V7', 'files': ['V007__a.sql', 'V007__b.sql']},
            {'folder': 'services/svc-core/db/runtime-authority', 'version': 'R8', 'files': ['R008__e.sql', 'R08__f.sql']}])

    # ---- f. foreign keys without a leading index
    FK = ("CREATE TABLE app.parent (id uuid PRIMARY KEY, a uuid, b uuid, UNIQUE (a, b));\n"
          "CREATE TABLE app.child (\n id uuid PRIMARY KEY,\n"
          " inline_fk uuid NOT NULL REFERENCES app.parent(id) ON DELETE CASCADE,\n"
          " indexed_fk uuid REFERENCES app.parent,\n"
          " second_col_fk uuid REFERENCES app.parent(id),\n"
          " partial_fk uuid REFERENCES app.parent(id),\n"
          " unique_fk uuid UNIQUE REFERENCES app.parent(id),\n"
          " a uuid, b uuid, amount numeric(12,2) CHECK (amount >= 0),\n"
          " CONSTRAINT child_ab FOREIGN KEY (a, b) REFERENCES app.parent (a, b)\n);\n"
          "CREATE INDEX child_indexed ON app.child (indexed_fk);\n"
          "CREATE INDEX child_second ON app.child (id, second_col_fk);\n"
          "CREATE INDEX child_partial ON app.child (partial_fk) WHERE a IS NOT NULL;\n")

    def uncovered(self, s):
        return sorted(tuple(f['columns']) for f in s['f_foreign_keys_without_leading_index'])

    def test_f_only_leading_plain_indexes_cover_a_foreign_key(self):
        s = self.run_audit({'migration/V001__a.sql': self.FK})
        self.assertEqual(s['f_foreign_keys'], 6)
        self.assertEqual(self.uncovered(s), [('a', 'b'), ('inline_fk',), ('partial_fk',), ('second_col_fk',)])
        self.assertEqual(s['unparsed'], [])

    def test_f_later_index_in_any_column_order_and_alter_table_keys(self):
        s = self.run_audit({
            'migration/V001__a.sql': self.FK,
            'migration/V002__b.sql':
                "CREATE INDEX IF NOT EXISTS child_ba ON app.child USING btree (b DESC, a, id);\n"
                "CREATE UNIQUE INDEX child_inline ON app.child (inline_fk);\n"
                "ALTER TABLE app.child ADD COLUMN late_fk uuid REFERENCES app.parent(id), ADD COLUMN plain text;\n"
                "ALTER TABLE ONLY app.child ADD CONSTRAINT child_plain_fk FOREIGN KEY (plain) REFERENCES app.parent(id);\n"
                "ALTER TABLE app.child ADD CONSTRAINT child_plain_key UNIQUE (plain, id);\n"})
        self.assertEqual(s['f_foreign_keys'], 8)
        self.assertEqual(self.uncovered(s), [('late_fk',), ('partial_fk',), ('second_col_fk',)])

    def test_f_dropped_index_and_dropped_constraint(self):
        s = self.run_audit({
            'migration/V001__a.sql': self.FK,
            'migration/V002__b.sql': "DROP INDEX IF EXISTS app.child_indexed;\nALTER TABLE app.child DROP CONSTRAINT child_ab;\n"})
        self.assertEqual(s['f_foreign_keys'], 5)
        self.assertEqual(self.uncovered(s), [('indexed_fk',), ('inline_fk',), ('partial_fk',), ('second_col_fk',)])

    def test_f_a_partial_index_covers_only_when_it_leaves_out_nothing_but_null_keys(self):
        table = "CREATE TABLE app.p (id uuid PRIMARY KEY);\nCREATE TABLE app.c (id uuid PRIMARY KEY, state text, p_id uuid REFERENCES app.p(id));\n"
        for where, left in (("p_id IS NOT NULL", []), ("state IS NOT NULL", [('p_id',)]), ("state = 'OPEN'", [('p_id',)]),
                            ("p_id IS NOT NULL AND state = 'OPEN'", [('p_id',)])):
            s = self.run_audit({'migration/V001__a.sql': table + f"CREATE INDEX c_part ON app.c (p_id) WHERE {where};\n"})
            self.assertEqual(self.uncovered(s), left, where)

    def test_f_expression_and_gin_indexes_do_not_cover(self):
        s = self.run_audit({'migration/V001__a.sql':
            "CREATE TABLE app.p (id uuid PRIMARY KEY);\nCREATE TABLE app.c (id uuid PRIMARY KEY, p_id uuid REFERENCES app.p(id), q_id uuid REFERENCES app.p(id));\n"
            "CREATE INDEX c_expr ON app.c (lower(p_id::text), p_id);\nCREATE INDEX c_gin ON app.c USING gin (q_id);\n"})
        self.assertEqual(self.uncovered(s), [('p_id',), ('q_id',)])

    # ---- totals and output
    def test_totals_and_summary(self):
        self.run_audit({'migration/V001__a.sql': "CREATE TABLE app.t (id uuid);\nCREATE POLICY p ON app.t USING (true);\n"})
        t = self.result['totals']
        self.assertEqual((t['policies'], t['a_policies_without_to'], t['c_literal_true'], t['b_no_row_security']), (1, 1, 1, 1))
        text = spa.summary(self.result, full=True)
        self.assertIn('1 of 1', text)
        self.assertIn('svc-core a_policies_without_to', text)

    def test_repository_scan_runs_and_has_no_parser_errors(self):
        result = spa.audit(ROOT)
        errors = [u for s in result['scopes'].values() for u in s['unparsed'] if u['reason'].startswith('parser error')]
        self.assertEqual(errors, [])
        self.assertGreater(result['totals']['policies'], 0)


if __name__ == '__main__':
    unittest.main(verbosity=2)
