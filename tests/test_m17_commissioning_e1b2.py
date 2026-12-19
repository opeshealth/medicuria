"""E1b2 deterministic draft projection tests. Clinical decisions are not exercised."""
import copy
import hashlib
import json
import os
import re
import sys
import unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools'))
import m17_commissioning as c
from m17_registry import strict_json

class DraftProjection(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.registry,cls.regsha,cls.legacy=c.source(ROOT)
        cls.index=strict_json((ROOT/c.INDEX).read_text(encoding='utf8'))
        cls.rows=[strict_json((ROOT/c.DRAFT_DIR/x['file']).read_text(encoding='utf8')) for x in cls.index['packages']]
    def check_row(self,fn):
        row=copy.deepcopy(self.rows[8]);fn(row)
        with self.assertRaises((ValueError,TypeError,KeyError)):
            c.verify_draft(row,self.registry['packages'][8],self.regsha,self.legacy)
    def test_all_artifacts_deterministic(self):
        for path,data in c.outputs(self.rows,self.registry,self.regsha,self.legacy).items():
            self.assertEqual(c.lf((ROOT/path).read_bytes()),data,path)
    def test_twenty_packages(self): self.assertEqual(len(self.rows),20)
    def test_sixty_stages(self): self.assertEqual(sum(len(r['stages']) for r in self.rows),60)
    def test_381_groups(self): self.assertEqual(sum(len(s['fields']) for r in self.rows for s in r['stages']),381)
    def test_legacy_predecessor_pins(self):
        for r in self.rows[:8]:
            self.assertEqual(r['definitionRevision'],2)
            self.assertEqual(r['predecessorSha256'],self.legacy[r['packageCode']])
    def test_new_candidate_pins(self):
        for r in self.rows[8:]: self.assertEqual((r['definitionRevision'],r['predecessorSha256']),(1,''))
    def test_no_activation_claim(self):
        for r in self.rows: self.assertEqual((r['purpose'],r['clinicalApproval'],r['activation']),('DESIGN_REVIEW_ONLY','NOT_GRANTED','DENIED'))
    def test_index_digests(self):
        for x in self.index['packages']:
            raw=c.lf((ROOT/c.DRAFT_DIR/x['file']).read_bytes())
            self.assertEqual((hashlib.sha256(raw).hexdigest(),len(raw)),(x['definitionSha256'],x['bytes']))
    def test_unique_hashes(self): self.assertEqual(len(set(x['definitionSha256'] for x in self.index['packages'])),20)
    def test_no_duplicate_stable_keys(self):
        keys=[f['stableKey'] for r in self.rows for s in r['stages'] for f in s['fields']]
        self.assertEqual(len(keys),len(set(keys)))
    def test_all_field_types_known(self): self.assertEqual(set(f['type'] for r in self.rows for s in r['stages'] for f in s['fields']),c.TYPES)
    def test_unbound_fields_preserved(self):
        keys=[f['stableKey'] for r in self.rows for s in r['stages'] for f in s['fields'] if not f['ownerModules']]
        self.assertEqual(set(keys),{'PEDIATRICS_NEONATOLOGY.FOLLOWUP.immunisation','INFECTIOUS_DISEASE.TREATMENT.reporting','INFECTIOUS_DISEASE.FOLLOWUP.report_status'})
    def test_bad_spec_digest(self):
        with self.assertRaisesRegex(ValueError,'design source digest'):c.project(b'{}',self.registry,self.regsha,self.legacy)
    def test_exact_source_projection(self):
        path=os.environ.get('MEDICURIA_M17_DESIGN_SPEC')
        if not path: self.skipTest('supply MEDICURIA_M17_DESIGN_SPEC for exact original-source projection')
        self.assertEqual(c.project(Path(path).read_bytes(),self.registry,self.regsha,self.legacy),self.rows)
    def test_future_revision_denied(self): self.check_row(lambda d:d.update(definitionRevision=2))
    def test_wrong_predecessor_denied(self): self.check_row(lambda d:d.update(predecessorSha256='a'*64))
    def test_wrong_code_denied(self): self.check_row(lambda d:d.update(packageCode='CARDIOLOGY'))
    def test_wrong_package_id_denied(self): self.check_row(lambda d:d.update(packageId='M17-P10'))
    def test_wrong_registry_denied(self): self.check_row(lambda d:d.update(registrySha256='a'*64))
    def test_wrong_design_denied(self): self.check_row(lambda d:d.update(designSpecSha256='a'*64))
    def test_activation_denied(self): self.check_row(lambda d:d.update(activation='ACTIVE'))
    def test_approval_denied(self): self.check_row(lambda d:d.update(clinicalApproval='APPROVED'))
    def test_clinical_script_denied(self): self.check_row(lambda d:d.update(script='arbitrary'))
    def test_unknown_stage_denied(self): self.check_row(lambda d:d['stages'][0].update(stage='OTHER'))
    def test_wrong_stage_id_denied(self): self.check_row(lambda d:d['stages'][0].update(id='M17-P10-S01'))
    def test_duplicate_field_denied(self): self.check_row(lambda d:d['stages'][0]['fields'].append(copy.deepcopy(d['stages'][0]['fields'][0])))
    def test_unknown_field_type_denied(self): self.check_row(lambda d:d['stages'][0]['fields'][0].update(type='executable'))
    def test_unapproved_default_denied(self): self.check_row(lambda d:d['stages'][0]['fields'][0].update(default='normal'))
    def test_bad_owner_denied(self): self.check_row(lambda d:d['stages'][0]['fields'][0].update(ownerModules=['M99']))
    def test_missing_owner_denied(self): self.check_row(lambda d:d['stages'][0]['fields'][0].update(ownerModules=[]))
    def test_fake_unbound_owner_denied(self): self.check_row(lambda d:d['stages'][0]['fields'][0].update(type='unbound',ownerModules=['M17']))
    def test_missing_french_denied(self): self.check_row(lambda d:d['stages'][0]['fields'][0].update(labelFr=''))
    def test_hidden_label_control_denied(self): self.check_row(lambda d:d['stages'][0]['fields'][0].update(labelFr='\u202eTest'))
    def test_changed_field_identity_denied(self): self.check_row(lambda d:d['stages'][0]['fields'][0].update(stableKey='M17.fake'))
    def test_duplicate_json_key_denied(self):
        with self.assertRaises(ValueError): strict_json('{"activation":"DENIED","activation":"ACTIVE"}')
    def test_no_new_package_in_legacy_migration(self):
        sql=(ROOT/'services/specialty-core/db/migration/V104__m17_legacy_definition_revision.sql').read_text()
        self.assertNotIn('OPHTHALMOLOGY',sql)
        self.assertIn('CHECK(definition_revision=1)',sql)

if __name__=='__main__': unittest.main(verbosity=2)
