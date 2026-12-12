"""Explain the clean-restore result. Restore archived data only into a fresh, network-isolated temporary database."""
from pathlib import Path
import datetime as dt
import hashlib
import json
import os
import re
import secrets
import subprocess as sp
import time
import uuid

archive=Path('D:/medicuria-backups')
manifest=archive/'medicuria-20261207T213521Z.sha256'
out=Path(__file__).resolve().parents[1]/'evidence/restore-diagnostic.json'
result={'started':dt.datetime.now(dt.timezone.utc).isoformat(),'manifest':manifest.name,'rows':[]}
def run(*args, **kwargs):
    return sp.run(args,stdout=sp.PIPE,stderr=sp.PIPE,timeout=75,**kwargs)
cid=None
try:
    records=[(digest,name.removeprefix('*')) for digest,name in (line.split(maxsplit=1) for line in manifest.read_text().splitlines() if line.strip())]
    for checksum,name in records:
        if not re.fullmatch(r'[A-Za-z0-9_.-]+\.dump',name) or hashlib.sha256((archive/name).read_bytes()).hexdigest()!=checksum: raise ValueError('manifest mismatch')
    # Names of service roles are prerequisites for policy DDL. Retrieve names only, never credentials.
    pg='medicuria-synthetic-pg-b-1'
    cmd=run('docker','exec','-e','PGOPTIONS=-c default_transaction_read_only=on',pg,'psql','-XAtq','-U','postgres','-d','postgres','-c',"SELECT rolname FROM pg_roles WHERE rolname !~ '^pg_' AND rolname <> 'postgres' ORDER BY rolname")
    if cmd.returncode: raise RuntimeError('role name inventory unavailable')
    names=[s for s in cmd.stdout.decode().splitlines() if re.fullmatch('[a-z][a-z0-9_]{0,62}',s)]
    db=run('docker','run','--rm','-d','--network','none','--cpus','1','--memory','650m','--tmpfs','/var/lib/postgresql:rw,size=440m','--name','medicuria-audit-dr-'+uuid.uuid4().hex[:10],'-e','POSTGRES_PASSWORD','postgres:18.6',env=dict(os.environ,POSTGRES_PASSWORD=secrets.token_hex(28)))
    if db.returncode: raise RuntimeError('disposable server start failed')
    cid=db.stdout.decode().strip()
    if not re.fullmatch(r'[a-f0-9]{64}',cid): raise ValueError('container ID')
    def sql(db,s):
        return run('docker','exec','-i',cid,'psql','-XAtq','-v','ON_ERROR_STOP=1','-U','postgres','-d',db,input=s.encode())
    for i in range(55):
        if not run('docker','exec',cid,'pg_isready','-h','127.0.0.1','-U','postgres').returncode: break
        time.sleep(1)
    result['placeholderRoleCount']=len(names)
    # First capture first-error categories without role inputs on three independently named databases.
    for _,name in records:
        if not any(name.endswith('-'+s+'_synthetic_test.dump') for s in ('audit','clinical','operations')):continue
        if sql('postgres','CREATE DATABASE baseline').returncode: raise RuntimeError('create baseline')
        with (archive/name).open('rb') as inp:
            q=run('docker','exec','-i',cid,'pg_restore','-e','--no-owner','--no-acl','-U','postgres','-d','baseline',stdin=inp)
        result.setdefault('firstErrorsWithoutRoles',[]).append({'file':name,'exit':q.returncode,'missingRole':bool(re.search(rb'role ".+?" does not exist',q.stderr))})
        if sql('postgres','DROP DATABASE baseline').returncode:raise RuntimeError('remove private baseline')
    if sql('postgres','\n'.join('CREATE ROLE "'+n+'" NOLOGIN;' for n in names)).returncode:raise RuntimeError('placeholder role creation failed')
    for _,name in records:
        dump=archive/name
        if sql('postgres','CREATE DATABASE recovered').returncode: raise RuntimeError('create fresh private database')
        with dump.open('rb') as inp:
            toc=run('docker','exec','-i',cid,'pg_restore','-l',stdin=inp)
        if toc.returncode: raise RuntimeError('archive directory unreadable')
        expected=sum(bool(re.match(rb'^\d+;\s+\d+\s+\d+\s+TABLE\s+(?!DATA\s|ATTACH\s)',l)) for l in toc.stdout.splitlines())
        with dump.open('rb') as inp:
            pgrestore=run('docker','exec','-i',cid,'pg_restore','--no-owner','--no-acl','-U','postgres','-d','recovered',stdin=inp)
        count=sql('recovered',"SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema')")
        row={'file':name,'restoreExit':pgrestore.returncode,'archiveTableDefinitions':expected,'tablesAfterRestore':int(count.stdout) if count.returncode==0 else None,'remainingErrors':pgrestore.stderr.count(b'error:')}
        result['rows'].append(row)
        if sql('postgres','DROP DATABASE recovered').returncode:raise RuntimeError('remove private database')
except Exception as err:
    result['error']=type(err).__name__+': '+str(err)[:140]
finally:
    if cid and re.fullmatch('[a-f0-9]{64}',cid):result['removedIsolatedDatabase']=run('docker','rm','-f','-v',cid).returncode==0
    result['finished']=dt.datetime.now(dt.timezone.utc).isoformat()
    out.write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8')
    print('Sources inspected',len(result['rows']),'successes',sum(r['restoreExit']==0 and r['archiveTableDefinitions']==r['tablesAfterRestore'] for r in result['rows']),result.get('error',''))
