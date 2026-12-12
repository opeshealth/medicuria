"""Cross-check application workflow projections and normal state transitions on the pinned source without network dependencies."""
import subprocess,json,os,tempfile,datetime,hashlib,re,sys,tarfile
from pathlib import Path
p=Path(__file__).resolve().parent;head=json.loads((p/'service-cases.json').read_text('utf8'))['sourceHead']
root=Path(tempfile.gettempdir())/'medicuria-scenario-components-1209'/head/'source'
def now():return datetime.datetime.now(datetime.UTC).isoformat()
work={'M01':'m01_attribute_editor_persistence','M02':'facility_zone_screens','M03':'consultation_arrivals consultation_check_in','M04':'m04_bed_projection_status m04_encounter_workspace_navigation','M05':'doctor_single_patient_workflow m05_to_m06_handoff','M06':'m06_vitals_trend','M07':'m07_allergies_web','M08':'m08_medication_web','M09':'m09_medication_web','M10':'m10_task_direction','M11':'consultation_lab_test_names','M12':'m12_report_context','M13':'m13_pharmacy_workspace','M14':'m14_ui_logic','M15':'m15_blood_web','M16':'m16_referrals_web','M17':'m17_typed_form','M18':'m18_portal_time_zone','M19':'m19_stored_print','M20':'m20_insurance_web','M21':'m21_governance_screens_web','M22':'m22_stock_class_parity','M23':'m23_no_duplicate_transitions','M24':'m24_hr_frontend','M25':'m25_dispatch_board_frontend','M26':'m26_print_binding','M27':'m27_issue338_contract','M28':'m28_statistician_sheet','M29':'m29_facility_settings','M30':'m30_content_frontend','M31':'m31_document_print','M32':'m32_privacy_frontend','M33':'app_shell_web','M34':'m34_audit_frontend','M35':'m35_integration_frontend','M36':'m36_device_frontend','M37':'m37_notifications_frontend','M38':'m38_offline_frontend','M39':'m39_fleet_frontend','M40':'m40_reliability_frontend'}
# Keep this lane limited to existing single-process assertions. Database and system tests have separate receipts.
dest=p/'workflow-round-local-checks.json';doc={'sourceHead':head,'started':now(),'environment':'Pinned application code and repository tests in local Node. Mixture of in-process logic, fixture adapters and source-contract assertions.','rows':[]}
if '--complete-source' in sys.argv:
 previous=json.loads(dest.read_text(encoding='utf8')) if dest.exists() else {}
 doc['previous']=previous.get('rows',[])
 work.update(M01='m01_patient_search_web',M12='m12_imaging_web',M31='m31_stored_document_view',M33='m33_statistics_role_profiles',M35='m35_integrations_web',M36='m36_proxy_policy',M37='m37_notifications_web')
 targets=['services','contracts','deploy/synthetic','tools','apps','packages','registers','openapi','.github','wiring guide']
 listed=set(subprocess.check_output(['git','ls-tree','--name-only',head],text=True,cwd=p.parents[4]).splitlines());targets=[t for t in targets if t.split('/')[0] in listed]
 archive=root.parent/'workflow-extra-source.tar'
 subprocess.run(['git','-c','core.autocrlf=false','archive','--format=tar','-o',str(archive),head,*targets],cwd=p.parents[4],check=True)
 with tarfile.open(archive) as tar:
  for m in tar:
   target=root/m.name
   if not m.isfile() or target.exists():continue
   if not target.resolve().is_relative_to(root.resolve()):raise ValueError('Outside private source tree')
   target.parent.mkdir(exist_ok=True,parents=True);target.write_bytes(tar.extractfile(m).read())
for module,files in work.items():
 for base in files.split():
  f=root/'tests'/(base+'.test.mjs')
  if not f.is_file():continue
  raw=f.read_bytes()
  if any(s in raw for s in [b'node:child_process',b'medicuria.hospital:13443',b'listen(',b'createServer(',b'process.env.PG',b'execFileSync(']):continue
  row={'module':module,'file':'tests/'+f.name,'digest':hashlib.sha256(raw).hexdigest(),'started':now()}
  try:
   child=subprocess.run(['node','--test','--test-concurrency=1','--test-reporter=tap',str(f)],cwd=root,capture_output=True,timeout=30)
   log=child.stdout.decode(errors='replace');row['exit']=child.returncode;row['missingFiles']=[str(Path(v).relative_to(root)).replace(chr(92),'/') for v in re.findall(r"ENOENT: no such file or directory, open '(.*?)'",log) if Path(v).is_relative_to(root)]
   row['checks']=[{'case':m[3][:220],'result':'skipped' if '# SKIP' in m[3] else 'failed' if m[1] else 'passed'} for m in re.finditer(r'^(not )?ok (\d+) - ([^\r\n]+)',log,re.M) if not m[3].endswith('.test.mjs')]
   row['diagnostics']=[w for w in ['ERR_MODULE_NOT_FOUND','MODULE_NOT_FOUND','AssertionError','ENOENT','SyntaxError','ERR_UNKNOWN_FILE_EXTENSION'] if w in log]
  except subprocess.TimeoutExpired:row['diagnostics']=['runner deadline']
  row['finished']=now();doc['rows'].append(row);dest.write_text(json.dumps(doc,indent=2)+'\n',encoding='utf8')
doc['finished']=now();dest.write_text(json.dumps(doc,indent=2)+'\n',encoding='utf8')
