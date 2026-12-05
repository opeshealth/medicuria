"""Offline generator contract tests; not clinical or integrated service tests."""
import copy
import importlib.util
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("m17_registry", ROOT / "tools/m17_registry.py")
registry = importlib.util.module_from_spec(spec)
spec.loader.exec_module(registry)

class RegistryContract(unittest.TestCase):
    def setUp(self):
        self.catalog = registry.strict_json((ROOT/registry.CATALOG).read_text(encoding="utf-8"))
    def reject(self, edit):
        c = copy.deepcopy(self.catalog)
        edit(c)
        with self.assertRaises(ValueError):
            registry.validate(c)
    def test_legacy_codes_unchanged(self):
        self.assertEqual(registry.validate(self.catalog), registry.LEGACY)
    def test_generated_sources_exact(self):
        for p, s in registry.rendered(self.catalog).items():
            self.assertEqual((ROOT/p).read_bytes(), s.encode())
    def test_candidates_excluded_from_runtime(self):
        for content in registry.rendered(self.catalog).values():
            for p in self.catalog["packages"][8:]:
                self.assertNotIn('"'+p['code']+'"', content)
    def test_candidate_edit_does_not_change_compiled_sources(self):
        c = copy.deepcopy(self.catalog)
        c['packages'][8]['nameFr'] += ' (brouillon)'
        self.assertEqual(registry.rendered(c), registry.rendered(self.catalog))
    def test_candidate_promotion_denied(self):
        self.reject(lambda c:c['packages'][8].update(definitionStatus='INSTALLED_LEGACY'))
    def test_legacy_removal_denied(self):
        self.reject(lambda c:c['packages'][0].update(definitionStatus='RESERVED_NOT_INSTALLED'))
    def test_legacy_rename_denied(self):
        self.reject(lambda c:c['packages'][0].update(code='OTHER'))
    def test_duplicate_code_denied(self):
        self.reject(lambda c:c['packages'][9].update(code=c['packages'][8]['code']))
    def test_unrecognized_property_denied(self):
        self.reject(lambda c:c['packages'][8].update(active=True))
    def test_unsafe_code_denied(self):
        self.reject(lambda c:c['packages'][8].update(code='x/../PATH'))
    def test_overlong_code_denied(self):
        self.reject(lambda c:c['packages'][8].update(code='A'*25))
    def test_stage_id_rebinding_denied(self):
        self.reject(lambda c:c['packages'][8]['stageIds'].__setitem__(0,'M17-P01-S01'))
    def test_missing_translation_denied(self):
        self.reject(lambda c:c['packages'][8].update(nameFr=''))
    def test_unknown_revision_denied(self):
        self.reject(lambda c:c.update(revision=2))
    def test_commissioning_claim_denied(self):
        self.reject(lambda c:c.update(status='APPROVED'))
    def test_duplicate_json_key_denied(self):
        with self.assertRaises(ValueError):
            registry.strict_json('{"revision":1,"revision":2}')
    def test_nonfinite_json_denied(self):
        with self.assertRaises(ValueError):
            registry.strict_json('{"revision":NaN}')
    def test_wrong_package_count_denied(self):
        self.reject(lambda c:c['packages'].pop())
    def test_determinism(self):
        self.assertEqual(registry.rendered(self.catalog),registry.rendered(copy.deepcopy(self.catalog)))

if __name__ == '__main__':
    unittest.main(verbosity=2)
