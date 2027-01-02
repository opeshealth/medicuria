# The contract of the patient record service has the same routes as its Java handler, takes no identity from the caller, and can be
# generated again.
# Needs no database, browser or running service.
from pathlib import Path
import json,re,unittest
ROOT=Path(__file__).resolve().parent.parent
SPEC=json.loads((ROOT/'contracts/openapi/medicuria-m040506-restricted-v1.json').read_text())
JAVA=(ROOT/'services/clinical-core/src/main/java/org/medicuria/longitudinal/LongitudinalHttpHandler.java').read_text()
class TestM040506Contract(unittest.TestCase):
 def test_route_parity(self):
  p=SPEC['paths'];self.assertEqual(len(p),8)
  for suffix in ('commands','summary','audit','notes/{noteId}','observations','observation-lists','note-index','observations/{observationId}/lineage'):
   self.assertTrue(any(k.endswith('/'+suffix) for k in p))
   self.assertIn(suffix.split('/')[0],JAVA)
 def test_command_has_no_actor_provenance_or_client_scope(self):
  body=next(v['post']['requestBody']['content']['application/json']['schema'] for k,v in SPEC['paths'].items() if k.endswith('/commands'))
  self.assertEqual(set(body['required']),{'commandId','expectedRevision','operation','inputs'})
  self.assertFalse(body['additionalProperties']);self.assertEqual(body['properties']['inputs']['maxProperties'],32)
  self.assertFalse({'actorId','tenantId','facilityId','evidence','role','timestamp'}.intersection(body['properties']))
 def test_security_every_operation(self):
  for path,methods in SPEC['paths'].items():
   for name,route in methods.items():
    self.assertEqual(route['security'],[{'bearerAuth':[]}]);self.assertIn('404',route['responses']);self.assertIn('503',route['responses'])
    ids=[p['name'] for p in route['parameters'] if p['in']=='path'];self.assertEqual(ids[:2],['patientId','encounterId'])
 def test_bounded_reads(self):
  for suffix in ('audit','observations'):
   p=next(v['get'] for k,v in SPEC['paths'].items() if k.endswith('/'+suffix))
   limit=next(x for x in p['parameters'] if x['name']=='limit')
   self.assertEqual(limit['schema']['maximum'],100)
 def test_no_online_production_guarantee(self):
  self.assertIn('no live OIDC',SPEC['info']['description'])
class TestObservationCursorAndGenerator(unittest.TestCase):
 def _obs(self):
  return next(v['get'] for k,v in SPEC['paths'].items() if k.endswith('/observations'))
 def test_observation_list_is_cursor_paged(self):
  g=self._obs();after=next(x for x in g['parameters'] if x['name']=='afterId')
  self.assertEqual(after['in'],'query');self.assertEqual(after['schema']['format'],'uuid');self.assertFalse(after.get('required'))
  schema=g['responses']['200']['content']['application/json']['schema']
  self.assertEqual(set(schema['required']),{'observations','nextCursor'});self.assertFalse(schema['additionalProperties'])
  self.assertEqual(schema['properties']['nextCursor'],{'type':['string','null'],'format':'uuid'});self.assertEqual(schema['properties']['observations']['maxItems'],100)
  self.assertIn('afterId',JAVA);self.assertIn('nextCursor',JAVA)
 def test_generator_reproduces_the_committed_contract(self):
  import subprocess,sys,tempfile,shutil
  with tempfile.TemporaryDirectory() as tmp:
   tools=Path(tmp)/'tools';tools.mkdir();(Path(tmp)/'contracts/openapi').mkdir(parents=True)
   shutil.copy(ROOT/'tools/write_longitudinal_contract.py',tools/'write_longitudinal_contract.py')
   subprocess.run([sys.executable,'-I',str(tools/'write_longitudinal_contract.py')],check=True,capture_output=True)
   generated=json.loads((Path(tmp)/'contracts/openapi/medicuria-m040506-restricted-v1.json').read_text(encoding='utf-8'))
  committed=json.loads((ROOT/'contracts/openapi/medicuria-m040506-restricted-v1.json').read_text(encoding='utf-8'))
  self.assertEqual(generated,committed)
if __name__=='__main__':unittest.main()
