"""Passive, value-suppressing scan of Git main history, working sources and bounded demo logs."""
from collections import Counter, defaultdict
from pathlib import Path
import datetime as dt
import json
import os
import re
import subprocess as sp
import zipfile

root=Path.cwd()
output=Path(__file__).resolve().parents[1]/'evidence/disclosure-scan.json'
head='e9b8f77d232422c19a4dc654d64fb8c0aacca9f2'
rules={
    'encoded-private-key-block':rb'-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----\s+[A-Za-z0-9+/=\r\n]{64,}',
    'github-token-shaped':rb'\b(?:gh[pousr]_[A-Za-z0-9]{35,}|github_pat_[A-Za-z0-9_]{70,})\b',
    'cloud-access-id-shaped':rb'\b(?:AKIA|ASIA)[A-Z0-9]{16}\b',
    'api-key-shaped':rb'\bsk-(?:proj-|svcacct-)?[a-zA-Z0-9_-]{34,}\b',
}
compiled={k:re.compile(v) for k,v in rules.items()}
def hits(data, patterns):
    return [name for name,pat in patterns.items() if pat.search(data)]
def git(*args):
    return sp.check_output(['git',*args])
maxbytes=2*1024*1024
result={'started':dt.datetime.now(dt.timezone.utc).isoformat(),'head':head,'maximumFileBytes':maxbytes,'sourceSignatureClasses':list(rules),'gitHistoryScope':'all reachable objects from the pinned main commit, one representative path per object','workingExclusions':['.git','node_modules','target','.next','build','.gradle','__pycache__','.pytest_cache','audit output'],'counts':{},'matches':{},'archiveInventory':[]}
objects=git('rev-list','--objects',head).splitlines()
paths={}
for line in objects:
    oid,_,name=line.partition(b' ')
    if name: paths[oid]=name.decode(errors='replace')
meta=sp.run(['git','cat-file','--batch-check=%(objectname) %(objecttype) %(objectsize)'],input=b'\n'.join(paths)+b'\n',stdout=sp.PIPE,check=True)
candidate=[];total=0;over=0
for line in meta.stdout.splitlines():
    oid,kind,size=line.split()
    if kind!=b'blob': continue
    total+=1
    if int(size)>maxbytes: over+=1;continue
    candidate.append(oid)
process=sp.Popen(['git','cat-file','--batch'],stdin=sp.PIPE,stdout=sp.PIPE)
hist=defaultdict(list);ntext=0
for i in range(0,len(candidate),24):
    chunk=candidate[i:i+24]
    process.stdin.write(b'\n'.join(chunk)+b'\n');process.stdin.flush()
    for oid in chunk:
        header=process.stdout.readline().split(); length=int(header[2])
        data=process.stdout.read(length); process.stdout.read(1)
        if b'\0' in data[:4096]: continue
        ntext+=1
        for rule in hits(data,compiled):
            hist[rule].append({'path':paths[oid],'blob':oid.decode()})
process.stdin.close();process.wait()
result['counts']['mainHistory']={'reachableBlobs':total,'overSize':over,'textLikeScanned':ntext}
result['matches']['mainHistory']=hist
working=defaultdict(list);ntext=0;ignored=0;archive_seen=0
for directory,sub,files in os.walk(root):
    sub[:]=[s for s in sub if s not in result['workingExclusions'] and not s.startswith('platform-audit-2026-12-09')]
    for name in files:
        file=Path(directory)/name
        try:
            if file.suffix.lower()=='.zip':
                archive_seen+=1
                try:
                    with zipfile.ZipFile(file) as z:
                        result['archiveInventory'].append({'path':file.relative_to(root).as_posix(),'members':len(z.infolist()),'encryptedMembers':sum(bool(i.flag_bits&1) for i in z.infolist())})
                except zipfile.BadZipFile: pass
            if file.stat().st_size>maxbytes: ignored+=1;continue
            data=file.read_bytes()
        except OSError: continue
        if b'\0' in data[:4096]: continue
        ntext+=1
        for rule in hits(data,compiled):working[rule].append(file.relative_to(root).as_posix())
result['counts']['workingFolder']={'textLikeScanned':ntext,'overSize':ignored,'zipDirectoriesRead':archive_seen}
result['matches']['workingFolder']=working
logrules={**compiled,'bearer-shaped':re.compile(rb'\bBearer\s+[A-Za-z0-9._=-]{24,}',re.I),'compact-jwt-shaped':re.compile(rb'\beyJ[A-Za-z0-9_-]{12,}\.eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{16,}'),'oauth-code-in-url':re.compile(rb'[?&]code=[A-Za-z0-9_%.~-]{10,}'),'synthetic-load-name-marker':re.compile(rb'Zzload Patient',re.I)}
cmd=['docker','ps','--filter','label=com.docker.compose.project=medicuria-synthetic','--format','{{.Names}}']
names=sp.check_output(cmd,text=True).splitlines()
logs=[]
for name in names:
    p=sp.run(['docker','logs','--tail','300',name],stdout=sp.PIPE,stderr=sp.STDOUT)
    lines=p.stdout.splitlines()
    matches=Counter(key for line in lines for key in hits(line,logrules)) if p.returncode==0 else {}
    logs.append({'service':name,'exit':p.returncode,'lines':len(lines),'matchingLineCounts':matches})
result['logSampling']={'tailLimitPerContainer':300,'results':logs}
result['finished']=dt.datetime.now(dt.timezone.utc).isoformat()
output.write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8')
print('Complete', result['counts'], {k:{r:len(v) for r,v in m.items()} for k,m in result['matches'].items()}, 'log services', len(logs))
