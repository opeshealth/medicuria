"""Run the checked-in encrypted recovery exercise using only its local synthetic providers."""
from pathlib import Path
import datetime as dt
import json
import re
import subprocess as sp

head='e9b8f77d232422c19a4dc654d64fb8c0aacca9f2'
result={'head':head,'providers':'local-test in an ephemeral POSIX filesystem','started':dt.datetime.now(dt.timezone.utc).isoformat()}
def run(*args,**kw):
    return sp.run(args,capture_output=True,timeout=kw.pop('timeout',100),**kw)

cid=None
try:
    p=run('docker','run','--rm','--network','none','--memory','500m','--cpus','1','-d',
          '-v','/var/run/docker.sock:/var/run/docker.sock','--entrypoint','sleep',
          'medicuria-archive/m40-local-rehearsal:ff744def','infinity')
    value=p.stdout.decode().strip()
    if p.returncode or not re.fullmatch('[a-f0-9]{64}',value):
        raise RuntimeError('private POSIX harness creation failed')
    cid=value
    archive=sp.check_output(['git','archive','--prefix=audit/',head,'tools'])
    if run('docker','cp','-',cid+':/tmp',input=archive).returncode:
        raise RuntimeError('pinned source copy failed')
    if run('docker','exec',cid,'mkdir','-m','700','/tmp/audit-store').returncode:
        raise RuntimeError('local provider directory unavailable')
    p=run('docker','exec','-w','/tmp/audit','-e','MEDICURIA_M40_KMS_PROVIDER=local-test','-e',
          'MEDICURIA_M40_OBJECT_STORE=local-test','-e','MEDICURIA_M40_LOCAL_TEST_ROOT=/tmp/audit-store',
          cid,'python3','-m','tools.m40_pitr_drill','--allow-local-test-providers','--rows','5000',
          '--evidence','/tmp/drill.json',timeout=950)
    result['exit']=p.returncode
    result['receipt']=json.loads(run('docker','exec',cid,'cat','/tmp/drill.json').stdout)
except Exception as e:
    result['error']=type(e).__name__+': '+str(e)[:130]
finally:
    if cid:
        result['harnessRemoved']=run('docker','rm','-fv',cid).returncode==0
    result['finished']=dt.datetime.now(dt.timezone.utc).isoformat()
    (Path(__file__).resolve().parents[1]/'evidence/encrypted-pitr.json').write_text(json.dumps(result,indent=2)+'\n')
