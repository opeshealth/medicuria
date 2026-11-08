"""Migration-version rule of tools/audit_postgres_migrations.py: reserved per-module ranges (gaps) are allowed; duplicates, descending order and a start other than V001 are not."""
import sys, tempfile, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
import audit_postgres_migrations as audit_tool

FLAG = 'missing_or_duplicate_migration_version'


def flagged(names):
    with tempfile.TemporaryDirectory() as d:
        for n in names:
            (Path(d) / n).write_text('-- x\n', encoding='utf-8')
        return FLAG in audit_tool.audit(Path(d))['issues']


class Ranges(unittest.TestCase):
    def test_contiguous_ok(self):
        self.assertFalse(flagged(['V001__a.sql', 'V002__b.sql']))

    def test_reserved_range_gaps_allowed(self):
        self.assertFalse(flagged(['V001__a.sql', 'V026__b.sql', 'V045__c.sql', 'V046__d.sql']))

    def test_duplicate_refused(self):
        self.assertTrue(flagged(['V001__a.sql', 'V002__b.sql', 'V002__c.sql']))

    def test_must_start_at_v001(self):
        self.assertTrue(flagged(['V002__a.sql', 'V003__b.sql']))

    def test_empty_refused(self):
        self.assertTrue(flagged([]))

    def test_real_clinical_core_directory_passes_version_rule(self):
        self.assertNotIn(FLAG, audit_tool.audit(ROOT / 'services/clinical-core/db/migration')['issues'])


if __name__ == '__main__':
    unittest.main()
