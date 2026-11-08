"""Duplicate migration version check (tools/check_duplicate_migration_versions.py)."""
import sys, tempfile, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
import check_duplicate_migration_versions as chk

PAIR = frozenset({'V030__a.sql', 'V030__b.sql'})
KEY = ('svc-core', 'V030')


class Check(unittest.TestCase):
    def make(self, files, sub='migration'):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        base = Path(d.name) / 'services' / 'svc-core' / 'db' / sub
        base.mkdir(parents=True)
        for n in files:
            (base / n).write_text('-- x\n', encoding='utf-8')
        return Path(d.name)

    def test_clean_passes(self):
        self.assertEqual(chk.evaluate(self.make(['V001__a.sql', 'V002__b.sql']), {})[0], [])

    def test_unlisted_duplicate_fails(self):
        errs, _ = chk.evaluate(self.make(['V001__a.sql', 'V001__b.sql']), {})
        self.assertEqual(len(errs), 1)
        self.assertIn('V001', errs[0])

    def test_runtime_authority_duplicate_fails(self):
        root = self.make(['R001__a.sql', 'R001__b.sql'], sub='runtime-authority')
        self.assertEqual(len(chk.evaluate(root, {})[0]), 1)

    def test_allow_listed_pair_passes(self):
        self.assertEqual(chk.evaluate(self.make(sorted(PAIR)), {KEY: PAIR})[0], [])

    def test_allow_list_stale_when_duplicate_removed(self):
        errs, _ = chk.evaluate(self.make(['V030__a.sql', 'V031__b.sql']), {KEY: PAIR})
        self.assertEqual(len(errs), 1)
        self.assertIn('STALE', errs[0])

    def test_allow_list_does_not_cover_third_file_or_other_duplicate(self):
        root = self.make(sorted(PAIR) + ['V030__c.sql', 'V031__x.sql', 'V031__y.sql'])
        self.assertEqual(len(chk.evaluate(root, {KEY: PAIR})[0]), 2)

    def test_gaps_informational_only(self):
        errs, gaps = chk.evaluate(self.make(['V001__a.sql', 'V026__b.sql', 'V045__c.sql']), {})
        self.assertEqual(errs, [])
        self.assertEqual(len(gaps), 2)

    def test_real_repo_passes_with_documented_allow_list(self):
        self.assertEqual(chk.evaluate(ROOT)[0], [])
        self.assertEqual(list(chk.KNOWN_DUPLICATES), [('operations-core', 'V030')])


if __name__ == '__main__':
    unittest.main()
