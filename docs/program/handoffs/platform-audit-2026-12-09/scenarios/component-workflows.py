"""Run pinned browser workflow fixtures and preserve their assertion outcomes without patient data."""
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile
import tempfile

here=Path(__file__).resolve().parent
root=here.parents[4]
head=json.loads((here/'service-cases.json').read_text(encoding='utf8'))['sourceHead']
base=Path(tempfile.gettempdir())/'medicuria-scenario-components-1209'/head
base.mkdir(parents=True,exist_ok=True)
archive=base/'source.tar'
source=base/'source'
if not (source/'tests').is_dir():
    subprocess.run(['git','-c','core.autocrlf=false','archive','--format=tar','-o',str(archive),head,'apps/web','packages','tests','registers','package.json'],cwd=root,check=True)
    with tarfile.open(archive) as a:a.extractall(source,filter='data')
for target,local in [(source/'node_modules',root/'node_modules'),(source/'apps/web/node_modules',root/'apps/web/node_modules')]:
    if not target.exists() and local.is_dir():
        subprocess.run(['powershell','-NoProfile','-Command','New-Item -ItemType Junction -Path $env:FIXTURE_LINK -Target $env:FIXTURE_PACKAGES | Out-Null'],
                       cwd=root,env={**os.environ,'FIXTURE_LINK':str(target),'FIXTURE_PACKAGES':str(local)},check=True)
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
tests={
'm06_context_isolation':'M06','m18_portal_draft_guard':'M18','m05_note_editor_persistence':'M05',
'operations_record_write_persistence':'M21 M22 M23 M25 M27 M29 M31 M37','m13_queue_context':'M13',
'm17_specialty_safety':'M17','m32_privacy_session_recovery':'M32','m04_encounter_overview_context':'M04',
'm12_report_context':'M12','lab_expected_result_worklist':'M11','m17_typed_fields':'M17','m13_pharmacy_workspace':'M13',
'm25_m27_presentation':'M25 M27','shared_picker_scope':'SHARED','portal_triage_locale':'M03 M18',
'shared_ux_states':'SHARED','gs06_preferences_hydration':'SHARED','m05_handoff_navigation':'M05 M06',
'consultation_chart_result_visibility':'M03 M05','operations_workbench_editability':'M21 M22 M23 M25 M27 M29 M31 M37',
'shared_shell_tablet_accessibility':'SHARED'}
out=here/'component-workflows.json'
d=json.loads(out.read_text(encoding='utf8')) if out.exists() else {'head':head,'environment':'Windows Chrome, pinned React source, mocked owner HTTP, local installed dependencies','started':now(),'rows':[]}
def save():out.write_text(json.dumps(d,indent=2)+'\n',encoding='utf8')
env={**os.environ,'PLAYWRIGHT_CORE_PATH':str(Path(tempfile.gettempdir())/'medicuria-scenario-driver/node_modules/playwright-core'),'CHROME_PATH':r'C:\Program Files\Google\Chrome\Application\chrome.exe'}
for case,modules in tests.items():
    if any(r['case']==case and r.get('outcome')=='pass' for r in d['rows']):continue
    test=Path('tests')/(case+'.browser.mjs')
    contents=(source/test).read_bytes()
    assert not any(token in contents for token in (b'node:child_process',b'execFileSync(',b'medicuria.hospital:13443',b'spawn('))
    row={'case':case,'modules':modules.split(),'file':test.as_posix(),'sha256':hashlib.sha256(contents).hexdigest(),'started':now()}
    d['rows']=[r for r in d['rows'] if r['case']!=case]+[row];save()
    try:
        p=subprocess.run(['node',str(test)],cwd=source,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=150)
        message=(p.stdout+p.stderr).decode(errors='replace')
        row.update(exit=p.returncode,outcome='pass' if p.returncode==0 else 'blocked')
        if p.returncode:
            flags=['MODULE_NOT_FOUND','ERR_MODULE_NOT_FOUND','Module not found','TimeoutError','AssertionError','webpack','ECONNREFUSED','Cannot read properties','ENOENT','Timeout']
            row['diagnostics']=[x for x in flags if x in message]
            if 'AssertionError' in row['diagnostics']:row['outcome']='failed'
            sites=[int(x) for x in re.findall(re.escape(test.name)+r':(\d+)',message)]
            row['testSourceLines']=sorted(set(sites))
        else:
            row['assertionCounts']=[int(x) for x in re.findall(r'"(?:assertions|groups)"\s*:\s*(\d+)',message)]
    except subprocess.TimeoutExpired:
        row.update(outcome='blocked',diagnostics=['runner deadline'])
    row['finished']=now();save()
d['finished']=now();save()
