"""Local integration-contract regressions, not PostgreSQL execution."""
import subprocess
import unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
S=ROOT/'services/specialty-core'
SQL=S/'db/migration/V105__m17_compiled_install_ledger.sql'
J=S/'src/main/java/org/medicuria/specialty/install/JdbcInstallationStore.java'
T=S/'src/test/java/org/medicuria/specialty/install'
class GateContract(unittest.TestCase):
    def test_timestamp_after_lock(self):
        s=SQL.read_text(); self.assertLess(s.index('PERFORM pg_advisory_xact_lock'),s.index('NEW.installed_at:=clock_timestamp()'))
        self.assertLess(s.index("RAISE EXCEPTION 'm17_install_predecessor_mismatch'"),s.index('NEW.installed_at:=clock_timestamp()'))
    def test_deferred_commit_guard(self):
        s=SQL.read_text(); self.assertIn('CREATE CONSTRAINT TRIGGER m17_install_commit_deadline',s);self.assertIn('DEFERRABLE INITIALLY DEFERRED',s)
        body=s.split('CREATE FUNCTION medicuria_specialty.check_install_commit_deadline()',1)[1].split('END $deadline$',1)[0]
        for name in ('trust_valid_until','compiler_valid_until','m30_decision_expires_at','m30_competency_expires_at','operation_expires_at','grant_expires_at','earliest_evidence_at'):
            self.assertIn('NEW.'+name,body)
    def test_grant_expiry_persisted(self):
        self.assertIn('grant_expires_at timestamptz NOT NULL',SQL.read_text());self.assertIn('installed_at<grant_expires_at',SQL.read_text()); self.assertIn('Timestamp.from(actor.grantExpires())',J.read_text())
    def test_installer_rls_fixture_uses_canonical_grants(self):
        s=(T/'TypedRecordPgIntegrationTest.java').read_text();self.assertIn('installer-role-grants.REVIEW_ONLY.sql',s);self.assertIn('SELECT count(*) FROM medicuria_specialty.package_definitions',s)
    def test_full_populated_upgrade(self):
        s=(S/'src/test/java/org/medicuria/specialty/SpecialtyDefinitionMigrationPgTest.java').read_text()
        for f in ('V104__m17_legacy_definition_revision.sql','V105__m17_compiled_install_ledger.sql','V106__m17_typed_record_boundary.sql'): self.assertIn(f,s)
        self.assertLess(s.index('V106__m17_typed_record_boundary.sql'),s.index('assertEquals(before,snapshot(admin,true)'))
    def test_db_commit_negative_written(self):
        s=(T/'PackageInstallerPgIntegrationTest.java').read_text();self.assertIn('Store delayed=new Store()',s);self.assertIn('Thread.sleep(Math.max(0,remaining)+300)',s);self.assertIn('deferred commit refusal must never report success',s)
    def test_non_superuser_owner_case_written(self):
        s=(T/'TypedRecordPgIntegrationTest.java').read_text();self.assertIn('MEDICURIA_M17_RESTRICTED_OWNER_TEST',s);self.assertIn('NOT rolbypassrls',s);self.assertIn('pg_get_userbyid(proowner)',s)
    def test_no_new_grants(self):
        self.assertNotRegex(SQL.read_text(),r'(?im)^\s*(GRANT|CREATE ROLE)\s')
if __name__=='__main__':unittest.main(verbosity=2)
