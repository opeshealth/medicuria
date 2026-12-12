"""Count other possible disclosure surfaces without collecting credentials or row content."""
from collections import Counter,defaultdict
from pathlib import Path
import json
import os
import re
import subprocess
root=Path.cwd();base=Path(__file__).resolve().parents[1]
head='e9b8f77d232422c19a4dc654d64fb8c0aacca9f2'
source=json.loads((base/'evidence/disclosure-scan.json').read_text())
skip=set(source['workingExclusions'])
patterns={
 'database-uri-with-literal-userinfo':re.compile(rb'(?i)\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis)://[a-z0-9_.-]{1,100}:[a-z0-9_.!%+-]{3,150}@'),
 'slack-signature':re.compile(rb'\bxox[bpars]-[A-Za-z0-9-]{25,}\b'),
 'google-api-signature':re.compile(rb'\bAIza[A-Za-z0-9_-]{35}\b'),
 'stripe-live-signature':re.compile(rb'\b(?:sk|rk)_live_[0-9a-zA-Z]{20,}\b'),
 'gitlab-signature':re.compile(rb'\bglpat-[0-9a-zA-Z_-]{20,}\b'),
 'credential-file-extension':None,
 'non-template-environment-file':None}
def classify(path,data):
    found=[]
    if path.lower().endswith(('.p12','.pfx','.keystore','.jks','.kdbx')):found.append('credential-file-extension')
    name=Path(path).name.lower()
    if (name=='.env' or name.startswith('.env.')) and not any(w in name for w in ('sample','example','template','fixture','test')):found.append('non-template-environment-file')
    if data is not None:
        found.extend(k for k,r in patterns.items() if r and r.search(data))
    return found
def bucket(name):
    if re.search(r'(?:^|/)(?:tests?|fixtures|src/it|\.github/workflows)(?:/|$)|[.]test[.]',name):return 'test-or-CI'
    if name.startswith('deploy/synthetic/'):return 'synthetic-deployment'
    if name.startswith(('docs/','registers/')):return 'documentation-or-register'
    return 'other-first-party'
def row(found,scope,path):
    for kind in found:
        match[scope][kind].append({'path':path,'pathClassification':bucket(path)})
match={k:defaultdict(list) for k in ('working','gitMain')}
counts=Counter()
for d,sub,files in os.walk(root):
    sub[:]=[x for x in sub if x not in skip and not x.startswith('platform-audit-2026-12-09')]
    for name in files:
        f=Path(d)/name
        if f.is_symlink() or not f.is_file():continue
        path=f.relative_to(root).as_posix()
        try:data=f.read_bytes() if f.stat().st_size<=2097152 else None
        except OSError:continue
        if data is not None and b'\0' in data[:4096]:data=None
        counts['working-text']+=data is not None
        row(classify(path,data),'working',path)
tree=subprocess.check_output(['git','ls-tree','-rzl',head]).split(b'\0')
proc=subprocess.Popen(['git','cat-file','--batch'],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
for line in filter(None,tree):
    meta,raw=line.split(b'\t',1);_,typ,oid,size=meta.split()
    if typ!=b'blob':continue
    path=raw.decode('utf8',errors='replace');data=None
    if int(size)<=2097152:
        proc.stdin.write(oid+b'\n');proc.stdin.flush();header=proc.stdout.readline().split()
        data=proc.stdout.read(int(header[-1]));proc.stdout.read(1)
        if b'\0' in data[:4096]:data=None
    counts['gitMain-text']+=data is not None
    row(classify(path,data),'gitMain',path)
proc.stdin.close();proc.wait()
(base/'evidence/disclosure-surfaces.json').write_text(json.dumps({'head':head,'scope':'current main and local tree, up to 2 MiB for content, path-only classifications for binary or oversized files','patterns':list(patterns),'eligibleTextFiles':counts,'matches':match},indent=2)+'\n')
