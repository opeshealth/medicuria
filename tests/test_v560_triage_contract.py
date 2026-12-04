from pathlib import Path
import unittest,re,yaml,json
ROOT=Path(__file__).resolve().parents[1]
class V560Contract(unittest.TestCase):
 def test_paths_and_permissions(self):
  d=yaml.safe_load((ROOT/'contracts/openapi/medicuria-m03-triage-restricted-v1.yaml').read_text())
  # V56 write surface (3 POST paths) plus the V57 read surface (2 GET paths, see test_triage_v570_read_contract).
  self.assertEqual(len(d['paths']),5)
  for path,verbs in d['paths'].items():
   expected=['post'] if path.endswith(('/commands','/intake')) or '/views/' in path else ['get']
   self.assertEqual(list(verbs),expected,path)
   self.assertEqual(verbs[expected[0]]['security'],[{'bearerAuth':[]}])
  self.assertEqual(d['components']['schemas']['TriageIntake']['properties']['expectedRevision']['enum'],[0])
 def test_catalog_parity(self):
  d=yaml.safe_load((ROOT/'contracts/openapi/medicuria-m03-triage-restricted-v1.yaml').read_text())
  wire=set(d['components']['schemas']['TriageCommand']['properties']['action']['enum'])
  source=(ROOT/'services/clinical-core/src/main/java/org/medicuria/triage/TriageAuthenticatedCommandGateway.java').read_text()
  block=source.split('UnaryOperator<TriageCase> action=switch(input.action()) {')[1].split('   default ->')[0]
  java=set(re.findall(r'case "([A-Z_]+)"',block))
  # Commands handled before the switch (PAYMENT_CHECK reads the M03 payment clearance and changes no case).
  java|=set(re.findall(r'input\.action\(\)\.equals\("([A-Z_]+)"\)',source.split('UnaryOperator<TriageCase> action=switch')[0]))
  self.assertEqual(wire,java);self.assertEqual(len(wire),51)
 def test_privacy_and_boundaries(self):
  d=yaml.safe_load((ROOT/'contracts/openapi/medicuria-m03-triage-restricted-v1.yaml').read_text())
  for key in ('TriageCommand','TriageIntake','TriageWorklist','ObservationEvidence'):
   self.assertFalse(d['components']['schemas'][key]['additionalProperties'])
   for forbidden in ('actorId','tenantId','facilityId','recordedBy','patientDetails'):
    self.assertNotIn(forbidden,d['components']['schemas'][key]['properties'])
  self.assertEqual(d['components']['schemas']['TriageWorklist']['properties']['caseIds']['maxItems'],50)
if __name__=='__main__':unittest.main()
