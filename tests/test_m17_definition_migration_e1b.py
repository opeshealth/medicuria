"""Static generator and release-boundary regression tests; not PostgreSQL execution."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools'))
import m17_definition_migration as migration
import m17_registry as registry

class DefinitionMigration(unittest.TestCase):
    def setUp(self):
        self.catalog = registry.strict_json((ROOT/registry.CATALOG).read_text(encoding='utf8'))
        self.outputs = migration.render(self.catalog)
        self.sql = self.outputs[migration.MIGRATION]
        self.definitions = migration.definitions(self.catalog)
    def test_exact_artifacts(self):
        for path, contents in self.outputs.items():
            self.assertEqual((ROOT/path).read_bytes(),contents.encode('utf8'))
    def test_eight_installed_only(self):
        self.assertEqual([d['packageCode'] for d in self.definitions], list(registry.LEGACY))
    def test_all_revision_one(self):
        self.assertTrue(all(d['definitionRevision']==1 for d in self.definitions))
    def test_payload_digests(self):
        for d in self.definitions:
            self.assertEqual(d['sha256'],hashlib.sha256(d['payloadUtf8'].encode('utf8')).hexdigest())
            self.assertEqual(json.loads(d['payloadUtf8'])['packageCode'],d['packageCode'])
    def test_bilingual_stage_identity(self):
        for p,d in zip(self.catalog['packages'][:8],self.definitions):
            payload=json.loads(d['payloadUtf8'])
            for k in ('nameEn','nameFr','stageIds'):
                self.assertEqual(payload[k],p[k])
    def test_legacy_not_approved(self):
        for d in self.definitions:
            self.assertEqual(json.loads(d['payloadUtf8'])['authority'],'COMPATIBILITY_ONLY_NOT_CLINICAL_APPROVAL')
    def test_deterministic(self):
        self.assertEqual(self.outputs,migration.render(copy.deepcopy(self.catalog)))
    def test_reserved_metadata_does_not_change_migration(self):
        c=copy.deepcopy(self.catalog);c['packages'][10]['nameEn']+=' (draft)'
        self.assertEqual(self.outputs,migration.render(c))
    def test_candidate_promotion_rejected(self):
        c=copy.deepcopy(self.catalog);c['packages'][10]['definitionStatus']='INSTALLED_LEGACY'
        with self.assertRaises(ValueError): migration.render(c)
    def test_legacy_identity_change_rejected(self):
        c=copy.deepcopy(self.catalog);c['packages'][0]['code']='OTHER'
        with self.assertRaises(ValueError): migration.render(c)
    def test_sql_escapes_apostrophes(self):
        self.assertEqual(migration.quote("l'œil"),"'l''œil'")
        c=copy.deepcopy(self.catalog);c['packages'][0]['nameFr']="Service d'obstétrique"
        self.assertIn("d''obstétrique",migration.render(c)[migration.MIGRATION])
    def test_sql_atomic_and_bounded(self):
        self.assertRegex(self.sql,r'(?m)^BEGIN;$')
        self.assertTrue(self.sql.rstrip().endswith('COMMIT;'))
        self.assertIn("SET LOCAL lock_timeout = '5s'",self.sql)
    def test_no_clinical_dml(self):
        commands=[l.strip() for l in self.sql.splitlines() if not l.lstrip().startswith('--')]
        self.assertEqual([l for l in commands if re.match(r'^(INSERT INTO|UPDATE|DELETE FROM|TRUNCATE) ',l,re.I)],
          ['INSERT INTO medicuria_specialty.package_definitions(package_code,definition_revision,manifest_utf8,manifest_sha256) VALUES'])
    def test_revision_fk_all_three_tables(self):
        for table in ('package_activations','pathways','episodes'):
            self.assertIn('ALTER TABLE medicuria_specialty.'+table+'\n ADD COLUMN definition_revision integer NOT NULL DEFAULT 1 CHECK(definition_revision=1)', self.sql)
        self.assertEqual(self.sql.count('REFERENCES medicuria_specialty.package_definitions(package_code,definition_revision)'),3)
    def test_pathway_composite_fk_includes_scope_and_revision(self):
        self.assertIn('FOREIGN KEY(cell_id,facility_id,pathway_id,package_code,definition_revision)',self.sql)
        self.assertIn('REFERENCES medicuria_specialty.pathways(cell_id,facility_id,id,package_code,definition_revision)',self.sql)
    def test_immunity_and_read_only(self):
        self.assertIn('BEFORE UPDATE OR DELETE OR TRUNCATE',self.sql)
        self.assertIn('FORCE ROW LEVEL SECURITY',self.sql)
        self.assertIn('REVOKE ALL ON medicuria_specialty.package_definitions FROM PUBLIC, medicuria_specialty_runtime',self.sql)
        self.assertIn('GRANT SELECT ON medicuria_specialty.package_definitions TO medicuria_specialty_runtime',self.sql)
        self.assertNotRegex(self.sql,r'GRANT (?:ALL|INSERT|UPDATE|DELETE|TRUNCATE)')
    def test_fence_coverage_asserted(self):
        self.assertIn('m39_attach_cell_write_fence()',self.sql)
        self.assertIn('m39_unfenced_tables()',self.sql)
    def test_no_reserved_code_seed(self):
        for p in self.catalog['packages'][8:]:
            self.assertNotIn("'"+p['code']+"'",self.sql)
    def test_database_digest_expression(self):
        self.assertIn("sha256(convert_to(manifest_utf8,'UTF8'))",self.sql)
    def test_cli_refuses_mutated_migration(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)
            for rel,val in self.outputs.items():
                (path/rel).parent.mkdir(parents=True,exist_ok=True)
                (path/rel).write_text(val,encoding='utf8')
            (path/registry.CATALOG).parent.mkdir(parents=True,exist_ok=True)
            (path/registry.CATALOG).write_text(json.dumps(self.catalog),encoding='utf8')
            (path/migration.MIGRATION).write_text('changed',encoding='utf8')
            for option in ('--check','--write-new'):
                r=subprocess.run([sys.executable,str(ROOT/'tools/m17_definition_migration.py'),'--root',tmp,option],capture_output=True)
                self.assertNotEqual(r.returncode,0)
                self.assertEqual((path/migration.MIGRATION).read_text(),'changed')
    def test_missing_migration_refused_in_check(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);(root/registry.CATALOG).parent.mkdir()
            (root/registry.CATALOG).write_text(json.dumps(self.catalog))
            r=subprocess.run([sys.executable,str(ROOT/'tools/m17_definition_migration.py'),'--root',tmp,'--check'],capture_output=True)
            self.assertNotEqual(r.returncode,0)

if __name__=='__main__':unittest.main(verbosity=2)
