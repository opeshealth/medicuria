"""Read synthetic authorization metadata and trace previously unattributed grants to pinned source."""
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
import hashlib
import json
import re
import subprocess
from uuid import UUID

HERE = Path(__file__).resolve().parent
BASE = HERE.parent / "platform-audit-2026-12-09"
ROOT = HERE.parents[3]
HEAD = "c30e2303787093fae333226dcc6da02bb526785b"
SOURCE = "deploy/synthetic/init/secrets.sh"
PARENT = "40578ea28c13c79733a1d6f1c42a702e63f3e80f"
REMOVAL = "a211e72fa640eecd1d5a1ddb91f4251f494da40d"
def git(path,ref=HEAD):
    return subprocess.check_output(["git","show",ref+":"+path],cwd=ROOT).decode("utf8")
def docker(*args):
    return subprocess.check_output(["docker",*args],timeout=40).decode().splitlines()
def read_json(path):
    return json.loads(path.read_bytes())
def utc():
    return datetime.now(timezone.utc).isoformat()
def terms(raw):
    items = raw.split(",") if raw else []
    assert all(re.fullmatch(r"[a-z][a-z0-9_:.-]{0,90}",x) for x in items)
    return set(items)
def current():
    issuer="medicuria-synthetic-oidc-issuer-1"
    clinical="medicuria-synthetic-clinical-core-1"
    identity={}
    for line in docker("exec",issuer,"awk","-F","|",'NF==7 {print $1 "|" $3 "|" $7}',"/run/medicuria/personas.txt"):
        actor,subject,scope=line.split("|");UUID(subject)
        auth=set()
        for field in scope.split(";"):
            audience,grants=field.split("=",1)
            assert re.fullmatch(r"medicuria-synthetic-[a-z0-9-]+",audience)
            auth.update((audience.removeprefix("medicuria-synthetic-"),x) for x in terms(grants))
        assert actor not in identity
        identity[actor]=(subject,auth)
    props=defaultdict(dict)
    for line in docker("exec",clinical,"awk","-F","=",r'/^grant\.[0-9]+\.(actor|capabilities|facilityActive|shiftActive|revoked)=/ {print $1 "=" $2}',"/run/medicuria/roster.txt"):
        field,val=line.split("=",1);_,n,k=field.split(".");props[n][k]=val
    roster=defaultdict(set)
    for row in props.values():
        if (row["facilityActive"],row["shiftActive"],row["revoked"])==("true","true","false"):
            roster[row["actor"]].update(("clinical",x) for x in terms(row["capabilities"]))
    return {key:grants|roster[sub] for key,(sub,grants) in identity.items()}, {
        name:docker("inspect","--format","{{.Image}} {{.State.StartedAt}}",name)[0] for name in (issuer,clinical)}
def source_rules(ref):
    lines=git(SOURCE,ref).splitlines()
    variables={}; actors=defaultdict(list); grants=defaultdict(dict)
    for n,line in enumerate(lines,1):
        m=re.fullmatch(r'([A-Z][A-Z_0-9]*)="?([a-z][a-z0-9_:.,-]+)"?',line)
        if m:variables["$"+m[1]]=(m[2],n)
    for n,line in enumerate(lines,1):
        cols=line.split("|")
        if len(cols)==7 and re.fullmatch(r"[a-z][a-z0-9_-]*",cols[0]) and cols[1].startswith("SYNTHETIC"):
            name=cols[0]; actors[cols[2]].append((name,n))
            for field in cols[-1].split(";"):
                if "=" not in field:continue
                a,cap=field.split("=",1)
                aud,aLine=variables.get(a,(a,n));raw,cLine=variables.get(cap,(cap,n))
                if not re.fullmatch(r"medicuria-synthetic-[a-z-]+",aud) or not raw or not re.fullmatch("[a-z0-9:_,.-]+",raw):continue
                for c in terms(raw):grants[name][(aud.removeprefix("medicuria-synthetic-"),c)]=("issuer role and named grant list",sorted({n,aLine,cLine}))
        if line.startswith('sed -i ') and 'issuer/personas.txt' in line:
            for who,aud,c in re.findall(r'/\^([a-z0-9]+)\|/ s\|\\\$\|;medicuria-synthetic-([a-z]+)=([a-z0-9_:,]+)\|',line):
                for term in terms(c):grants[who][aud,term]=("explicit per-persona addition",[n])
    i=next(i for i,l in enumerate(lines) if l.startswith("while IFS='|' read -r who scope caps"))
    template=next((j+1,l) for j,l in enumerate(lines[i:],i) if "grant.%s.capabilities=%s," in l)
    extra=terms(re.search(r'grant\.%s\.capabilities=%s,([a-z:,_.-]+)\\n',template[1])[1])
    start=lines.index("done <<EOF3",i)+1;end=lines.index("EOF3",start)
    for j in range(start,end):
        subject,_,caps=lines[j].split("|")
        for name,actor_line in actors[subject]:
            for cap in terms(caps)|extra:grants[name]["clinical",cap]=("active clinical roster generator",sorted({actor_line,template[0],j+1}))
    # The optional organization editor roster is populated from that specific issuer row.
    key=next(j+1 for j,l in enumerate(lines) if l.startswith("ORGEDITOR=$(grep '^orgeditor|'"))
    guard=next(j+1 for j,l in enumerate(lines) if j+1>key and l.strip()=='if [ -n "$ORGEDITOR" ]; then')
    actor=next(j+1 for j,l in enumerate(lines) if l=='grant.90.actor=$ORGEDITOR')
    capline=next((j+1,l.split("=",1)[1]) for j,l in enumerate(lines) if l.startswith("grant.90.capabilities="))
    assert guard<actor<capline[0] and all("grant.90."+flag in lines for flag in ("shiftActive=true","facilityActive=true","revoked=false"))
    for c in terms(capline[1]):grants["orgeditor"]["clinical",c]=("named conditional clinical roster",sorted({key,guard,actor,capline[0]}))
    return {name:{pair:(kind,SOURCE,nums) for pair,(kind,nums) in values.items()} for name,values in grants.items()}
def catalogue(ref):
    result=defaultdict(dict)
    for path in ("deploy/synthetic/init/personas.catalog","deploy/synthetic/init/pilot-roles.catalog"):
        for n,line in enumerate(git(path,ref).splitlines(),1):
            if not line or line.startswith("#"):continue
            if path.endswith("/personas.catalog"):
                _,name,_,aud,caps=line.split("|")
            else:
                name,aud,scope,caps=line.split("|")
            if aud=="existing":continue
            for c in terms(caps):result[name][aud,c]=("named grant catalogue",path,[n])
    return result
def lookup(ref):
    rules=defaultdict(dict,source_rules(ref))
    for name,entries in catalogue(ref).items():rules[name].update(entries)
    return rules
def historic(row):
    grants={(a,c) for a,caps in row["audiences"].items() for c in caps}
    for rule in row["clinicalRoster"]:
        if rule["facilityActive"] and rule["shiftActive"] and not rule["revoked"]:
            grants.update(("clinical",c) for c in rule["capabilities"])
    return grants
started=utc()
live,images=current()
rules=lookup(HEAD)
before=lookup(PARENT)
after=lookup(REMOVAL)
old=read_json(BASE/"scenarios/workflow-round-entitlements.json")["rows"]
prior={row["card"]:row for row in read_json(BASE/"evidence/rbac-comparison.json")["rows"]}
rows=[];counts=Counter();changes=[]
for account in old:
    name=account["persona"]; card=account["card"]
    installed=live[name]; baseline=historic(account)
    if baseline!=installed:changes.append({"card":card,"added":sorted(installed-baseline),"removed":sorted(baseline-installed)})
    unresolved=prior[card]["sourceComparison"]["unattributed"]
    items=[]
    for aud,c in unresolved:
        match=rules[name].get((aud,c))
        entry={"audience":aud,"capability":c,"currentlyConfigured":(aud,c) in installed}
        if match:
            kind,path,nums=match
            entry.update(attribution=kind,sourceCommit=HEAD,sourceFile=path,sourceLines=nums)
        elif (earlier:=before[name].get((aud,c))) and (aud,c) not in after[name]:
            _,path,nums=earlier
            entry.update(attribution="removed from Git role, still configured",previousDefinitionCommit=PARENT,previousDefinitionFile=path,previousDefinitionLines=nums,removalCommit=REMOVAL)
        else:
            entry["attribution"]="unresolved"
        counts[entry["attribution"]]+=1;items.append(entry)
    by_audience=defaultdict(list)
    for audience,cap in sorted(installed):
        by_audience[audience].append(cap)
    rows.append({"card":card,"persona":name,"installedCount":len(installed),"configuredByAudience":dict(by_audience),"priorOpenGrants":items})
assert len(rows)==186 and sum(counts.values())==326
doc={"startedUTC":started,"finishedUTC":utc(),"sourceCommit":HEAD,"syntheticImages":images,"cardsChecked":len(rows),
     "installedCombinations":sum(x["installedCount"] for x in rows),"changesAgainstEarlierSnapshot":changes,
     "sourceAttribution":dict(counts),"rows":rows}
(HERE/"grant-trace.json").write_text(json.dumps(doc,indent=2)+"\n",encoding="utf8")
print(len(rows),doc["installedCombinations"],"changed",len(changes),dict(counts))
for row in rows:
    gaps=[x['capability'] for x in row['priorOpenGrants'] if x['attribution']=="unresolved"]
    if gaps:print(row['card'],','.join(gaps))
