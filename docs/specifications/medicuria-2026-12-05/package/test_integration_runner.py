"""Offline tests of the runner's evidence and refusal behavior; no database execution."""
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import run_integration_gate as g
class RunnerChecks(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name);self.reports=self.root/'reports';self.reports.mkdir()
 def tearDown(self):self.temp.cleanup()
 def xml(self,name='Case',tests=1,failures=0,errors=0,skipped=0,cases='<testcase name="test"/>',file='TEST-Case.xml'):
  p=self.reports/file;p.write_text(f'<testsuite name="test.{name}" tests="{tests}" failures="{failures}" errors="{errors}" skipped="{skipped}">{cases}</testsuite>');return p
 def test_report_success(self):
  self.xml();self.assertEqual(g.reports_for(self.reports,['Case'])['Case']['tests'],1)
 def test_missing_report(self):
  with self.assertRaises(g.GateFailure):g.reports_for(self.reports,['Case'])
 def test_zero_tests(self):
  self.xml(tests=0,cases='');self.assertRaises(g.GateFailure,g.reports_for,self.reports,['Case'])
 def test_skip(self):
  self.xml(skipped=1,cases='<testcase name="x"><skipped/></testcase>');self.assertRaises(g.GateFailure,g.reports_for,self.reports,['Case'])
 def test_failure(self):
  self.xml(failures=1);self.assertRaises(g.GateFailure,g.reports_for,self.reports,['Case'])
 def test_error(self):
  self.xml(errors=1);self.assertRaises(g.GateFailure,g.reports_for,self.reports,['Case'])
 def test_hidden_skip(self):
  self.xml(cases='<testcase name="x"><skipped/></testcase>');self.assertRaises(g.GateFailure,g.reports_for,self.reports,['Case'])
 def test_counter_mismatch(self):
  self.xml(tests=2);self.assertRaises(g.GateFailure,g.reports_for,self.reports,['Case'])
 def test_duplicate_class(self):
  self.xml();self.xml(file='TEST-Duplicate.xml');self.assertRaises(g.GateFailure,g.reports_for,self.reports,['Case'])
 def test_wrong_class(self):
  self.xml(name='Wrong');self.assertRaises(g.GateFailure,g.reports_for,self.reports,['Case'])
 def test_reject_output_inside_checkout(self):
  self.assertRaises(g.GateFailure,g.safe_output,self.root/'repo'/'out',self.root/'repo')
 def test_reject_existing_output(self):
  self.assertRaises(FileExistsError,g.safe_output,self.reports,self.root/'repo')
 def test_new_output(self):
  self.assertTrue(g.safe_output(self.root/'out',self.root/'repo').is_dir())
 def test_no_inherited_credentials(self):
  with patch.dict(os.environ,{'MEDICURIA_M17_PG_TEST':'1','MEDICURIA_M17_TEST_JDBC_URL':'production','PGHOST':'production','POSTGRES_PASSWORD':'secret','JAVA_TOOL_OPTIONS':'bad','MAVEN_ARGS':'bad','PATH':'/bin'},clear=True):self.assertEqual(g.clean_env(),{'PATH':'/bin'})
 def test_redaction(self):
  self.assertNotIn('test-secret',g.redact('test-secret',['test-secret']))
 def test_unavailable_target_refuses(self):
  with patch.object(g.shutil,'which',return_value=None):self.assertFalse(g.inspect_environment('postgres:18.6')['ready'])
 def test_local_python_report_refuses_skips(self):
  self.assertEqual(g.require_local_report('Ran 3 tests in 0.1s\n\nOK','python'),3)
  self.assertRaises(g.GateFailure,g.require_local_report,'Ran 3 tests in 0.1s\nOK (skipped=1)','python')
 def test_local_node_report_refuses_skips(self):
  text='# tests 2\n# pass 2\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0'
  self.assertEqual(g.require_local_report(text,'node'),2)
  self.assertRaises(g.GateFailure,g.require_local_report,text.replace('# skipped 0','# skipped 1'),'node')
  self.assertRaises(g.GateFailure,g.require_local_report,'# tests 0','node')
 def test_lane_inventory(self):
  self.assertEqual(len(g.LANES),5);self.assertEqual(sum(x[4] for x in g.LANES),1);self.assertEqual(len({c for lane in g.LANES for c in lane[2]}),7)
if __name__=='__main__':unittest.main(verbosity=2)
