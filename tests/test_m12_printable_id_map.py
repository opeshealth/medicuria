"""DOC-M12-nn vs HT-RAD-nnn printable identifier mapping (M12). The two schemes are reconciled by a TABLE only: this test proves the table is complete, accurate against
both catalogs, and that no identifier was renamed."""
import json, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
MAP = json.loads((ROOT / 'registers/m12-printable-id-map-v1.json').read_text(encoding='utf-8'))
DOC = json.loads((ROOT / 'registers/hospital-document-template-catalog-v1.json').read_text(encoding='utf-8'))
HT = json.loads((ROOT / 'apps/web/app/ui/printables/catalog-rad.json').read_text(encoding='utf-8'))
DOC_M12 = {t['id']: t['title'] for t in DOC['templates'] if t['module'] == 'M12'}
HT_RAD = {t['id']: t['en'] for t in HT}
# Frozen identifier sets: if either catalog renames or drops an id, this test fails and the mapping must be reviewed.
EXPECTED_DOC = {'P05', 'DOC-M12-01', 'DOC-M12-03', 'DOC-M12-04', 'DOC-M12-05', 'DOC-M12-06', 'DOC-M12-07', 'DOC-M12-08'}
EXPECTED_HT = {'P05'} | {'HT-RAD-%03d' % n for n in range(2, 15)}


class PrintableIdMap(unittest.TestCase):
    def test_catalog_ids_are_unchanged_nothing_was_renamed(self):
        self.assertEqual(set(DOC_M12), EXPECTED_DOC)
        self.assertEqual(set(HT_RAD), EXPECTED_HT)
        self.assertIs(MAP['renamePerformed'], False)
        self.assertIsNone(MAP['canonicalScheme'], 'the canonical scheme is the independent reviewer\'s decision')
        self.assertEqual(MAP['reviewDecision'], 'PENDING_INDEPENDENT_REVIEW')

    def test_every_id_of_both_catalogs_is_mapped_exactly_once(self):
        docs = [r['docId'] for r in MAP['rows'] if r['docId']]
        hts = [r['htId'] for r in MAP['rows'] if r['htId']]
        self.assertEqual(sorted(docs), sorted(EXPECTED_DOC))
        self.assertEqual(sorted(hts), sorted(EXPECTED_HT))
        self.assertEqual(len(docs), len(set(docs)))
        self.assertEqual(len(hts), len(set(hts)))

    def test_recorded_titles_equal_the_catalog_titles(self):
        for r in MAP['rows']:
            if r['docId']:
                self.assertEqual(r['docTitle'], DOC_M12[r['docId']], r['docId'])
            else:
                self.assertIsNone(r['docTitle'])
            if r['htId']:
                self.assertEqual(r['htTitle'], HT_RAD[r['htId']], r['htId'])
            else:
                self.assertIsNone(r['htTitle'])

    def test_relations_are_consistent_with_the_rows(self):
        for r in MAP['rows']:
            self.assertIn(r['relation'], MAP['relations'])
            if r['relation'] == 'EXACT_TITLE':
                self.assertEqual(r['docTitle'].lower(), r['htTitle'].lower())
            if r['relation'] in ('EXACT_TITLE', 'SIMILAR_TITLE', 'PARTIAL_COVERAGE'):
                self.assertTrue(r['docId'] and r['htId'])
            if r['relation'] == 'UNMATCHED_DOC':
                self.assertTrue(r['docId'] and not r['htId'])
            if r['relation'] == 'UNMATCHED_HT':
                self.assertTrue(r['htId'] and not r['docId'])
            if r['relation'] == 'CANONICAL_PRINT_CODE':
                self.assertEqual((r['docId'], r['htId']), ('P05', 'P05'))
            self.assertTrue(r['note'].strip())
        by = {r['docId']: r for r in MAP['rows'] if r['docId']}
        self.assertEqual(by['DOC-M12-01']['htId'], 'HT-RAD-002')
        self.assertEqual(by['DOC-M12-06']['relation'], 'UNMATCHED_DOC')

    def test_no_approval_is_claimed_and_every_template_stays_blank_and_unapproved(self):
        self.assertIn('no content is approved', MAP['purpose'])
        self.assertTrue(all(t['status'] == 'BLANK_SPECIMEN_UNAPPROVED' for t in HT))
        self.assertTrue(all(t['release']['mode'] == 'SAMPLE_ONLY' and t['release']['clinical'] == 'DENIED' for t in DOC['templates'] if t['module'] == 'M12'))


if __name__ == '__main__':
    unittest.main()
