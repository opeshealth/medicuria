"""Read only named authorization fields from the installed synthetic issuer and clinical roster."""
from collections import defaultdict
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import subprocess
from uuid import UUID

here = Path(__file__).resolve().parent
issuer = 'medicuria-synthetic-oidc-issuer-1'
clinical = 'medicuria-synthetic-clinical-core-1'
sourceAccounts = json.loads((here.parent/'evidence/account-permissions.json').read_text(encoding='utf8'))
cards = sourceAccounts['demoAccountRows']
token = re.compile(r'[a-z][a-z0-9_.:-]{0,90}', re.I)

def docker(*args):
    result = subprocess.run(['docker', *args], capture_output=True, timeout=40)
    if result.returncode: raise RuntimeError('Could not read the requested installed authorization metadata')
    return result.stdout.decode().splitlines()

def permissions(field):
    result = field.split(',') if field else []
    if any(not token.fullmatch(s) or len(s) >= 32 and re.fullmatch('[0-9a-f]+',s) for s in result):
        raise ValueError('Unexpected capability grammar')
    return sorted(set(result))

def source(container):
    fields = docker('inspect','--format','{{.Id}} {{.Image}} {{.State.StartedAt}}',container)[0].split()
    return dict(zip(('container','image','started'), fields,strict=True))

started = datetime.now(timezone.utc).isoformat()
# Subject identifiers join the two local authorization sources in memory. The report contains only published demo card IDs.
persona = {}
for line in docker('exec', issuer, 'awk','-F','|','NF==7 { print $1 "|" $3 "|" $7 }','/run/medicuria/personas.txt'):
    key, subject, entitlement = line.split('|')
    UUID(subject)
    audiences = {}
    for pair in entitlement.split(';'):
        name, values = pair.split('=',1)
        if not token.fullmatch(name):raise ValueError('Unexpected audience name')
        audiences[name.removeprefix('medicuria-synthetic-')]=permissions(values)
    persona[key] = (subject, audiences)
groups = defaultdict(dict)
for line in docker('exec', clinical, 'awk','-F','=',
                   r'/^grant\.[0-9]+\.(actor|capabilities|facilityActive|shiftActive|revoked)=/ {print $1 "=" $2}',
                   '/run/medicuria/roster.txt'):
    prop,value=line.split('=',1);_,idx,key=prop.split('.');groups[idx][key]=value
roster=defaultdict(list)
for rule in groups.values():
    subject=rule.pop('actor');UUID(subject)
    for flag in ('shiftActive','facilityActive','revoked'):
        if rule[flag] not in ('true','false'):raise ValueError('Unknown roster flag')
    roster[subject].append({'capabilities':permissions(rule['capabilities']),**{k:rule[k]=='true' for k in ('facilityActive','shiftActive','revoked')}})
family=defaultdict(list)
for card in cards:
    if card['persona'] in persona:family[persona[card['persona']][0]].append(card['id'])
universe=defaultdict(set);rows=[]
for card in cards:
    name=card['persona'];entry=persona.get(name)
    row={'card':card['id'],'persona':name,'configured':entry is not None}
    if entry:
        subject,audiences=entry
        for audience,caps in audiences.items():universe[audience].update(caps)
        row.update(audiences=audiences,clinicalRoster=roster.get(subject,[]),sameSyntheticIdentity=sorted(family[subject]))
    rows.append(row)
doc={'started':started,'finished':datetime.now(timezone.utc).isoformat(),'sources':{'issuer':source(issuer),'clinical':source(clinical)},
     'method':'Projected the mounted synthetic issuer persona-to-audience grants and the clinical roster capabilities, active-facility, active-shift and revoked flags. Joined synthetic identities in memory. No session token, patient identifier, patient list or staff subject identifier is retained.',
     'interpretation':'An absent audience has no exchange grant in this mounted issuer definition. An unlisted capability is absent from the named configured grant. Service policy, resource scope, local grants and current workflow state still determine individual actions.',
     'issuerFile':'/run/medicuria/personas.txt','clinicalFile':'/run/medicuria/roster.txt','rows':rows,
     'catalogueByAudience':{k:sorted(v) for k,v in sorted(universe.items())},'clinicalCapabilityCatalogue':sorted({c for r in rows for g in r.get('clinicalRoster',[]) for c in g['capabilities']}),
     'sharedSyntheticIdentities':sorted((sorted(group) for group in family.values() if len(group)>1),key=lambda g:g[0])}
assert len({x['card'] for x in rows})==len(rows)==186
policyPath='deploy/synthetic/e2e/persona-table.cjs'
head=json.loads((here/'service-cases.json').read_text(encoding='utf8'))['sourceHead']
policy=subprocess.check_output(['git','show',head+':'+policyPath],cwd=here.parents[4])
section=policy.decode().split('const MAKER_CHECKER = [',1)[1].split('];',1)[0]
pairs=re.findall(r'\["([a-z0-9_:.-]+)",\s*"([a-z0-9_:.-]+)"\]',section)
assert len(pairs)==len(set(pairs)) and len(pairs)>40
results=[]
identityByCard={c['id']:persona[c['persona']][0] for c in cards if c['persona'] in persona}
for maker,checker in pairs:
    makerCards=set();checkerCards=set();sameGrant=[]
    for row in rows:
        if not row['configured']:continue
        sources=dict(row['audiences'])
        for j,g in enumerate(row['clinicalRoster']):
            if g['shiftActive'] and g['facilityActive'] and not g['revoked']:sources['clinical roster '+str(j+1)]=g['capabilities']
        for source,caps in sources.items():
            if maker in caps:makerCards.add(row['card'])
            if checker in caps:checkerCards.add(row['card'])
            if maker in caps and checker in caps:sameGrant.append({'card':row['card'],'source':source})
    distinct=any(identityByCard[a]!=identityByCard[b] for a in makerCards for b in checkerCards)
    results.append({'maker':maker,'checker':checker,'makerCards':sorted(makerCards),'checkerCards':sorted(checkerCards),'distinctSyntheticIdentitiesAvailable':distinct,'sameGrant':sameGrant})
doc['separationOfDuties']={'source':policyPath,'sourceHead':head,'sourceSHA256':hashlib.sha256(policy).hexdigest(),'pairs':results}
cardPersonas={row['persona'] for row in cards}
doc['seedPersonasWithoutPublishedCard']=[]
for key in sorted(set(sourceAccounts['seedFixtureRows'])-cardPersonas):
    entry=persona.get(key)
    x={'persona':key,'configured':entry is not None}
    if entry:
        subject,audiences=entry
        x.update(audiences=audiences,clinicalRoster=roster.get(subject,[]),publishedCardsSharingIdentity=sorted(family.get(subject,[])))
    doc['seedPersonasWithoutPublishedCard'].append(x)
doc['installedPersonaKeys']=len(persona)
doc['installedKeysOutsideBothSourceRegisters']=len(set(persona)-cardPersonas-set(sourceAccounts['seedFixtureRows']))
dest=here/'workflow-round-entitlements.json';dest.write_text(json.dumps(doc,indent=2)+'\n',encoding='utf8')
print('Published cards',len(rows),'matched',sum(x['configured'] for x in rows),'with clinical roster',sum(bool(x.get('clinicalRoster')) for x in rows),'service audiences',len(universe),'shared identities',len(doc['sharedSyntheticIdentities']))
