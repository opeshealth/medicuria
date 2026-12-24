# The numbering of migrations: a number used twice or a gap fails, unless the gap is declared.
# Needs no database, browser or running service.
import importlib.util, shutil, tempfile, unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('inventory',ROOT/'tools/migration_inventory_gate.py')
gate=importlib.util.module_from_spec(spec);spec.loader.exec_module(gate)
class InventoryTests(unittest.TestCase):
 def test_real_inventory(self):
  report=gate.audit(ROOT/'services/clinical-core/db/migration')
  self.assertGreaterEqual(report['count'],14)
 def test_duplicate_version(self):
  with tempfile.TemporaryDirectory() as tmp:
   d=Path(tmp);(d/'V001__one.sql').write_text('SELECT 1;');(d/'V1__other.sql').write_text('SELECT 2;')
   with self.assertRaisesRegex(ValueError,'duplicate'):gate.audit(d)
 def test_gap(self):
  with tempfile.TemporaryDirectory() as tmp:
   d=Path(tmp);(d/'V001__one.sql').write_text('SELECT 1;');(d/'V003__three.sql').write_text('SELECT 3;')
   with self.assertRaisesRegex(ValueError,'gap'):gate.audit(d)
 def test_declared_reservation_allows_only_that_gap(self):
  with tempfile.TemporaryDirectory() as tmp:
   d=Path(tmp);(d/'reserved-version-gaps.json').write_text('{"reserved":[[2,2]]}')
   (d/'V001__one.sql').write_text('SELECT 1;');(d/'V003__three.sql').write_text('SELECT 3;')
   self.assertEqual(gate.audit(d)['count'],2)
   (d/'V005__five.sql').write_text('SELECT 5;')
   with self.assertRaisesRegex(ValueError,r'gap: \[4\]'):gate.audit(d)
 def test_invalid_reservation_fails_closed(self):
  with tempfile.TemporaryDirectory() as tmp:
   d=Path(tmp);(d/'reserved-version-gaps.json').write_text('{"reserved":[[3,1]]}')
   (d/'V001__one.sql').write_text('SELECT 1;')
   with self.assertRaisesRegex(ValueError,'invalid version reservations'):gate.audit(d)
 def test_deleting_a_real_migration_is_a_gap_despite_reservations(self):
  with tempfile.TemporaryDirectory() as tmp:
   d=Path(tmp)/'migration';shutil.copytree(ROOT/'services/clinical-core/db/migration',d)
   next(d.glob('V036__*.sql')).unlink()
   with self.assertRaisesRegex(ValueError,r'gap: \[36\]'):gate.audit(d)
 def test_empty_and_malformed(self):
  with tempfile.TemporaryDirectory() as tmp:
   d=Path(tmp);(d/'V001__one.sql').write_text('  ')
   with self.assertRaisesRegex(ValueError,'empty'):gate.audit(d)
   (d/'V001__one.sql').write_text('SELECT 1;');(d/'V002_bad.sql').write_text('SELECT 2;')
   with self.assertRaisesRegex(ValueError,'invalid'):gate.audit(d)
if __name__=='__main__':unittest.main()
