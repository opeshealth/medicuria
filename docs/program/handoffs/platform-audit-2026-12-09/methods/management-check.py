"""Exercise the separate deployment manager in a temporary checkout with no cluster credentials."""
import datetime as dt
import json
import os
from pathlib import Path
import subprocess as sp
import re
import sys
import tarfile
import tempfile

head='e9b8f77d232422c19a4dc654d64fb8c0aacca9f2'
root=Path.cwd()
retry='--retest' in sys.argv
tmp=(max((v for v in Path(tempfile.gettempdir()).glob('medicuria-audit-manager-*') if (v/'tools/deployment-manager/bin/medicuriactl.exe').exists()),key=lambda v:v.stat().st_ctime) if retry else Path(tempfile.mkdtemp(prefix='medicuria-audit-manager-')))
out={'head':head,'started':dt.datetime.now(dt.timezone.utc).isoformat(),'goTests':[]}
def run(args,**kwargs):
    return sp.run(args,cwd=kwargs.pop('cwd',tmp),capture_output=True,timeout=kwargs.pop('timeout',450),**kwargs)
try:
    archive=tmp/'source.tar'
    if not retry:
        with archive.open('wb') as f:
            sp.run(['git','archive',head,'apps/deployment-manager','packages/ux-core','tools/deployment-manager','deploy','registers','contracts','docs/authority','docs/specifications/medicuria-2026-12-05/baseline-v2.2'],stdout=f,check=True)
        with tarfile.open(archive) as tar:
            tar.extractall(tmp,filter='data')
        link=run(['cmd','/d','/c','mklink','/J','node_modules',str(root/'node_modules')])
        if link.returncode:
            raise RuntimeError('could not attach local package dependencies')
    else:
        with archive.open('wb') as f:
            sp.run(['git','archive',head,'docs/specifications/medicuria-2026-12-05/package','wiring guide','AGENTS.md','CLAUDE_CONTINUE.md','docs/quality','services','apps/web/package.json','packages/offline-device-sdk','tools/pg_required'],stdout=f,check=True)
        with tarfile.open(archive) as tar:
            tar.extractall(tmp,filter='data')
    binary=tmp/'tools/deployment-manager/bin'
    binary.mkdir(exist_ok=True)
    image='golang:1.27.4-bookworm'
    go=['docker','run','--rm','--network','none','--cpus','1.5','--memory','850m','-e','GOMAXPROCS=2','-e','GOPROXY=off','-e','GOSUMDB=off','-e','GOTOOLCHAIN=local','-e','GOMODCACHE=/mod','-v',str(Path.home()/'go/pkg/mod')+':/mod:ro','-v',str(tmp)+':/workspace','-w','/workspace/tools/deployment-manager']
    p=run(go+[image,'go','test','-json','./...'])
    out['goTestExit']=p.returncode
    for line in p.stdout.splitlines():
        try:r=json.loads(line)
        except ValueError:continue
        if r.get('Test') and r['Action'] in ('pass','fail','skip'):
            out['goTests'].append({k:r[k] for k in ('Package','Test','Action')})
    p=run(go+['-e','GOOS=windows','-e','GOARCH=amd64','-e','CGO_ENABLED=0',image,'go','build','-o','bin/medicuriactl.exe','./cmd/medicuriactl']) if not retry else sp.CompletedProcess([],0)
    out['windowsBuildExit']=p.returncode
    if p.returncode:
        out['buildDiagnostic']=p.stderr.decode(errors='replace').splitlines()[-2:]
    assets=run(['node','apps/deployment-manager/build.cjs']) if not retry else sp.CompletedProcess([],0)
    out['uiBuildExit']=assets.returncode
    if assets.returncode:
        out['uiDiagnostic']=[q[:200] for q in (assets.stdout+assets.stderr).decode(errors='replace').splitlines() if 'error' in q.lower()][:4]
    if p.returncode==0 and assets.returncode==0:
        env=dict(os.environ,SEDM_PLAYWRIGHT_CORE=str(Path.home()/'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core'),KUBECONFIG=str(tmp/'no-cluster'),SEDM_EXECUTABLE=str(binary/'medicuriactl.exe'))
        b=run(['node','apps/deployment-manager/tests/go-server.browser.mjs'],env=env,timeout=350)
        out['browserExit']=b.returncode
        for line in b.stdout.splitlines():
            try:r=json.loads(line)
            except ValueError:continue
            out['browser']={k:r[k] for k in ['suite','passedScenarioAssertions','completedAssertions','inventoryStatus','clusterUnavailableVerified','hostChangesAuthorized','durableDraftReloadVerified','operationRecoveryAfterProcessRestart','productionInfrastructureVerified'] if k in r}
        if b.returncode:
            err=b.stderr.decode(errors='replace')
            out['browserFailureLines']=re.findall(r'go-server\.browser\.mjs:(\d+):\d+',err)[:5]
            out['browserAssertionType']=[x for x in ['AssertionError','TimeoutError','ECONNREFUSED','ENOENT'] if x in err]
except Exception as e:
    out['error']=type(e).__name__+': '+str(e)[:130]
finally:
    out['finished']=dt.datetime.now(dt.timezone.utc).isoformat()
    target='management-retest.json' if retry else 'management.json'
    (Path(__file__).resolve().parents[1]/'evidence'/target).write_text(json.dumps(out,indent=2)+'\n')
