"""Static contract checks. No PostgreSQL parser or execution is claimed."""
import json
import re
import hashlib
import unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
BASE=ROOT/'services/specialty-core'
JAVA=BASE/'src/main/java/org/medicuria/specialty/install'
SQL=BASE/'db/migration/V105__m17_compiled_install_ledger.sql'
class InstallContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.registry=json.loads((ROOT/'registers/m17-specialty-registry-v1.json').read_text())
        cls.index=json.loads((ROOT/'registers/m17-package-drafts-v1/index.json').read_text())
        cls.legacy=json.loads((ROOT/'registers/m17-legacy-definitions-v1.json').read_text())
        cls.catalog=(JAVA/'InstallCatalog.java').read_text()
        cls.policy=(JAVA/'PackageInstaller.java').read_text()
        cls.adapter=(JAVA/'JdbcInstallationStore.java').read_text()
        cls.sql=SQL.read_text()
        cls.grants=(ROOT/'tools/m17_install/installer-role-grants.REVIEW_ONLY.sql').read_text()
    def test_identity_parity(self):
        expected={(p['id'],p['code']) for p in self.registry['packages']}
        self.assertEqual(len(expected),20)
        self.assertEqual(set(re.findall(r'Map.entry\("(M17-P\d\d)","([A-Z_]+)"\)',self.catalog)),expected)
        self.assertEqual(set(re.findall(r"\(package_id='(M17-P\d\d)' AND package_code='([A-Z_]+)'\)",self.sql)),expected)
        self.assertTrue(all(len(code)<=24 for _,code in expected))
    def test_exact_drafts_refused(self):
        expected={p['definitionSha256'] for p in self.index['packages']}
        self.assertEqual(len(expected),20)
        block=self.catalog.split('REVIEW_ONLY_DIGESTS=Set.of(',1)[1].split(');',1)[0]
        self.assertEqual(set(re.findall(r'"([a-f0-9]{64})"',block)),expected)
        block=self.sql.split('CHECK(definition_sha256 NOT IN(',1)[1].split('))',1)[0]
        self.assertEqual(set(re.findall(r"'([a-f0-9]{64})'",block)),expected)
        for p in self.index['packages']:
            d=(ROOT/'registers/m17-package-drafts-v1'/p['file']).read_bytes()
            self.assertEqual(hashlib.sha256(d).hexdigest(),p['definitionSha256'])
    def test_legacy_pins(self):
        expected={(p['packageCode'],p['sha256']) for p in self.legacy['definitions']}
        self.assertEqual(len(expected),8)
        self.assertEqual(set(re.findall(r'Map.entry\("([A-Z_]+)","([a-f0-9]{64})"\)',self.catalog)),expected)
        self.assertEqual(set(re.findall(r"WHEN '([A-Z_]+)' THEN '([a-f0-9]{64})'",self.sql)),expected)
    def test_columns_match(self):
        columns=re.search(r'String columns="([a-z0-9_,]+)";',self.adapter).group(1).split(',')
        self.assertEqual(len(columns),33);self.assertEqual(len(set(columns)),33)
        table=self.sql.split('CREATE TABLE medicuria_specialty.compiled_definition_installations (',1)[1].split(');',1)[0]
        for c in columns:self.assertRegex(table,rf'\b{c}\s+(uuid|varchar|integer|text|bytea|timestamptz)\b')
        self.assertNotIn('installed_at',columns);self.assertNotIn('disposition',columns)
    def test_no_clinical_table_change(self):
        self.assertEqual(re.findall(r'CREATE TABLE\s+([\w.]+)',self.sql),['medicuria_specialty.compiled_definition_installations'])
        self.assertNotRegex(self.sql,r'ALTER TABLE medicuria_specialty\.(episodes|package_activations|pathways|assessments)\b')
        self.assertNotRegex(self.sql,r'\bDROP\s+(TABLE|TRIGGER|CONSTRAINT)\b')
    def test_no_auto_grants(self):
        self.assertNotRegex(self.sql,r'(?m)^\s*GRANT\s+')
        self.assertIn('FROM PUBLIC, medicuria_specialty_runtime;',self.sql)
        self.assertNotRegex(self.grants,r'GRANT\s+(ALL|UPDATE|DELETE|TRUNCATE)\b')
        self.assertEqual(set(re.findall(r'GRANT (?:SELECT,INSERT|SELECT) ON medicuria_specialty\.([a-z_]+)',self.grants)),{'package_definitions','compiled_definition_installations'})
    def test_inactive_state_only(self):
        self.assertIn("CHECK(disposition='INSTALLED_INACTIVE')",self.sql)
        self.assertIn('return "INSTALLED_INACTIVE"',self.policy)
        self.assertIn('UNCOMMISSIONED=',self.policy)
        self.assertNotIn('@RestController',self.policy)
        self.assertNotIn('@Service',self.adapter)
    def test_scope_and_immutability(self):
        for fragment in ['ENABLE ROW LEVEL SECURITY','FORCE ROW LEVEL SECURITY',"current_user='medicuria_specialty_installer'","session_user<>'medicuria_specialty_installer'",'BEFORE UPDATE OR DELETE OR TRUNCATE','medicuria_specialty.immutable()']:
            self.assertIn(fragment,self.sql)
    def test_version_and_command_uniqueness(self):
        for fragment in ['UNIQUE(cell_id,facility_id,actor_id,command_id)','UNIQUE(cell_id,facility_id,package_code,definition_revision)','UNIQUE(cell_id,facility_id,operation_id)','UNIQUE(cell_id,facility_id,operation_approval_id)','coalesce(last_revision,0)+1',"coalesce(last_digest,'')"]:
            self.assertIn(fragment,self.sql)
    def test_lock_key_parity(self):
        self.assertIn("concat_ws('|','m17install-package',NEW.cell_id,NEW.facility_id,NEW.package_code),17",self.sql)
        self.assertIn('lock("m17install-package",code)',self.adapter)
        self.assertIn('hashtextextended(?,17)',self.adapter)
        self.assertIn('tx.lockCommand(request.commandId())',self.policy)
        self.assertLess(self.policy.index('tx.lockPackage'),self.policy.index('authority.inspect'))
    def test_authority_deadlines(self):
        for expiry in ['trust_valid_until','compiler_valid_until','m30_decision_expires_at','m30_competency_expires_at','operation_expires_at']:
            self.assertIn('installed_at<'+expiry,self.sql)
        self.assertIn("installed_at-earliest_evidence_at<=interval '30 seconds'",self.sql)
        self.assertIn('NEW.installed_at:=clock_timestamp()',self.sql)
    def test_audit_and_fence(self):
        for fragment in ['AFTER INSERT ON medicuria_specialty.compiled_definition_installations','INSERT INTO medicuria_specialty.audit_events','INSERT INTO medicuria_specialty.outbox',"'m17.definition.installed_inactive'",'m39_attach_cell_write_fence()','m39_unfenced_tables()', 'SECURITY DEFINER SET search_path=pg_catalog,pg_temp']:
            self.assertIn(fragment,self.sql)
    def test_legacy_allowlist_not_widened(self):
        installed=(ROOT/'apps/web/lib/specialty/installed-specialty-codes.ts').read_text()
        for p in self.registry['packages']:
            self.assertEqual('"'+p['code']+'"' in installed,p['definitionStatus']=='INSTALLED_LEGACY')
if __name__=='__main__': unittest.main(verbosity=2)
