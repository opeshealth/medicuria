# The triage contract names the same paths, rights and answers as the Java handlers, and nothing private.
# Needs no database, browser or running service.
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
  self.assertEqual(wire,java);self.assertEqual(len(wire),52)
 def test_privacy_and_boundaries(self):
  d=yaml.safe_load((ROOT/'contracts/openapi/medicuria-m03-triage-restricted-v1.yaml').read_text())
  for key in ('TriageCommand','TriageIntake','TriageWorklist','ObservationEvidence'):
   self.assertFalse(d['components']['schemas'][key]['additionalProperties'])
   for forbidden in ('actorId','tenantId','facilityId','recordedBy','patientDetails'):
    self.assertNotIn(forbidden,d['components']['schemas'][key]['properties'])
  self.assertEqual(d['components']['schemas']['TriageWorklist']['properties']['caseIds']['maxItems'],50)
 def test_worklist_and_intake_answers_match_the_handlers(self):
  d=yaml.safe_load((ROOT/'contracts/openapi/medicuria-m03-triage-restricted-v1.yaml').read_text())
  triage=ROOT/'services/clinical-core/src/main/java/org/medicuria/triage'
  # The worklist answers {"cases":[summary,...]}, never the command receipt.
  worklist=(triage/'TriageWorklistHttpHandler.java').read_text()
  self.assertIn('ClinicalResponse.send(x,200,"{\\"cases\\":["',worklist)
  ok=d['paths']['/api/v1/triage/patients/{patientId}/views/{view}']['post']['responses']['200']
  schema=ok['content']['application/json']['schema']
  self.assertEqual(schema['required'],['cases']);self.assertFalse(schema['additionalProperties']);self.assertEqual(list(schema['properties']),['cases'])
  self.assertEqual(schema['properties']['cases']['items'],{'$ref':'#/components/schemas/TriageCaseSummary'})
  self.assertEqual(schema['properties']['cases']['maxItems'],50)
  self.assertEqual(ok['headers']['Cache-Control']['schema']['enum'],['no-store, private'])
  for field in d['components']['schemas']['TriageCaseSummary']['properties']:self.assertIn('\\"%s\\":'%field,worklist)
  # First arrival answers 201, or 200 for a replay of the same command, with the same receipt; it has no stale-revision answer.
  intake=(triage/'TriageIntakeHttpHandler.java').read_text()
  self.assertIn('result.replay()?200:201',intake);self.assertNotIn('412',intake)
  answers=d['paths']['/api/v1/triage/patients/{patientId}/cases/{caseId}/intake']['post']['responses']
  self.assertEqual(list(answers),['200','201','400','401','404','409','422','503'])
  for code in ('200','201'):self.assertEqual(answers[code]['content']['application/json']['schema'],{'$ref':'#/components/schemas/TriageReceipt'})
  for field in d['components']['schemas']['TriageReceipt']['properties']:self.assertIn('\\"%s\\":'%field,intake)
  commands=(triage/'TriageCommandHttpHandler.java').read_text()
  self.assertIn('ex.staleRevision()?412:409',commands)
  self.assertIn('412',d['paths']['/api/v1/triage/patients/{patientId}/cases/{caseId}/commands']['post']['responses'])
if __name__=='__main__':unittest.main()
