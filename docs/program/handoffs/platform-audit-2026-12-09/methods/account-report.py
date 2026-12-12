"""Summarize source policy and observed synthetic homes without reading sign-in secrets or individual records."""
import collections
import json
from pathlib import Path
import re

base=Path(__file__).resolve().parents[1]
foundation=json.loads((base.parent/'platform-audit-plan-2026-12-09/coverage.json').read_text(encoding='utf-8'))
obs={r['card']:r for r in json.loads((base/'evidence/demo-role-homes.json').read_text())['rows']}
def rows(file,n):
    return [(i,s.split('|')) for i,s in enumerate(Path(file).read_text(encoding='utf-8').splitlines(),1) if not s.startswith('#') and len(s.split('|'))==n]
permissions=re.compile(r'^[a-z][a-z0-9_.:-]{1,80}$')
def caps(raw):
    return sorted({s for s in re.split(r'[,\s]+',raw) if permissions.fullmatch(s)})
def uniq(rows):return sorted(set(rows))
def plain(value):return ' '.join(str(value or '').split()).replace('|',' / ')
seed=collections.defaultdict(list)
for i,(module,key,label,audience,rights) in rows('deploy/synthetic/init/personas.catalog',5):
    seed[key].append({'file':'deploy/synthetic/init/personas.catalog','line':i,'module':module,'audience':audience,'capabilitiesListed':caps(rights)})
pilot=collections.defaultdict(list)
for i,(key,audience,scope,rights) in rows('deploy/synthetic/init/pilot-roles.catalog',4):
    pilot[key].append({'file':'deploy/synthetic/init/pilot-roles.catalog','line':i,'audience':audience,'scopeLabel':scope,'conditionalCapabilities':caps(rights)})
declared={}
for v in ['v1','v2']:
    f=Path('services/identity/db/hospital_role_profiles_'+v+'.sql')
    text=f.read_text(encoding='utf-8')
    part=text.split('WITH s(code,category,en,fr,audiences,permissions) AS MATERIALIZED (VALUES',1)[1].split('SELECT jsonb_agg',1)[0]
    for line in re.finditer(r"\(\s*'([A-Z0-9_]+)'\s*,\s*'([A-Z_]+)'\s*,\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'\s*,\s*'([^']+)'\s*,\s*'([^']+)'\s*\)",part):
        code,category,en,fr,aud,rights=line.groups()
        declared[code]={'code':code,'type':category,'name':en.replace("''","'"),'audiences':aud.split(','),'capabilities':caps(rights),'source':f.as_posix()}
cards=foundation['demoCards']
byrole={r['id']:r for r in foundation['roleProfiles']}
sheet=[]
for c in cards:
    row=obs.get(c['id'],{})
    sheet.append({**c,'sourceDeclaredRows':seed[c['persona']],'conditionalPilotOverlay':pilot[c['persona']],'observedHome':row.get('result','not-run'),'matchedExpectedHome':row.get('expectedPath'),'registeredLinksInHomeDOM':row.get('registeredScreenLinks',[]),'backendActionVerdict':'Only specifically cited service tests have a verdict. Catalogue rows with audience existing rely on additional issuer/roster grants.'})
out={'classification':'source rules and synthetic home observations, no hospital directory supplied','standardHospitalTemplates':list(declared.values()),'demoAccountRows':sheet,'seedFixtureRows':{k:{'catalogue':v,'pilot':pilot[k]} for k,v in seed.items()},'sourceMenuProfileCount':len(byrole)}
(base/'evidence/account-permissions.json').write_text(json.dumps(out,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
lines=['# Accounts, permissions and potential duplicates','',
    'The installed browser check attempted every source demo card. The synthetic role menu, seeded permissions, standard hospital templates and a person’s effective hospital access have different sources. The tables below identify what the design allows or excludes, what the installed browser showed, and where a separate server decision was verified. [Per-card grants and conditional overlays](evidence/account-permissions.json) · [Installed home results](evidence/demo-role-homes.json)','',
    '## Refund control confirmed by the owner','',
    'A cashier may request a refund. Another person must approve it. On PostgreSQL 18.6 and Java 25 the original requester received a denial despite holding approval permission. A different supervisor approved the same request, the cashier settled it, and the invoice and ledger reconciled. The validated database constraint also compares requester and decision-maker identifiers. Individual accounts and accurate staff identity linkage remain necessary to distinguish people. [Executed service test](evidence/refund-db.json)','',
    '## Consolidation decisions','',
    '| Decision | Accounts or duties | Evidence and implication |','| --- | --- | --- |',
    '| Keep separate | Cashier and billing supervisor | The confirmed independent refund decision would be lost if one person could complete both steps. |',
    '| Keep distinct | Bench laboratory technician, facility-wide laboratory technician and result verifier | The standard templates differ by patient/facility scope and by authority to verify, amend or release results. |',
    '| Keep separate | Statistician, statistics approver and submitter | The identity schema and templates distinguish preparation, independent checking and submission. Keep those boundaries through staff cover and temporary role changes. |',
    '| Keep distinct | Patient self, patient proxy and portal support | Subject identity, representation and support duties require distinct authority and an auditable acting-for context. |',
    '| Review presentation aliases | Doctor, emergency physician and specialty physician | All three demo cards select one synthetic clinician persona. Their menus and work areas differ. A shared sign-in entry with a post-login work-area choice could simplify the demo. Effective hospital duties and credentialing require separate confirmation. |',
    '| No entitlement merge recommended | Remaining profiles | No duplicate identity, duty, data scope, approval constraint and effective permission set was independently established for these people. |','',
    'Seven menu profiles have no direct demo sign-in card. They cover inpatient physician, laboratory receptionist, phlebotomist, sonographer, malaria and vaccination officer, patient proxy and midwife. Their design duties are included below. Provisioning through an identity provider, proxy grants or another workflow remains possible. Service principals, display devices and reported non-card fixtures require their own credential lifecycle and scope review. [Full identity inventory](../platform-audit-plan-2026-12-09/coverage.json)','',
    '## Standard hospital templates','',
    'These are the effective source definitions after the v2 installation function replaces v1. Installation and actual per-person assignment require separate evidence. Absence from this list does not imply denial of a right through another authorized grant.','',
    '| Template | Audiences | Declared capabilities |','| --- | --- | --- |']
for r in declared.values():
    lines.append(f"| {r['name']} | {', '.join(r['audiences'])} | {', '.join(r['capabilities'])} |")
lines+=['','## Account-type workflow sheets','',
        'For each profile, the first column gives the intended job. The second records exclusions stated by the design. The third counts demo cards that successfully reached the expected home. Menu presence is evidence of navigation only. The linked per-card register gives the actual synthetic grants explicitly listed in the catalogues and separately identifies conditional pilot grants. Use the source pointers for externally supplied or context-dependent permissions.','',
        '| Account type and intended workflow | Exclusions or conditions | Installed card homes |','| --- | --- | --- |']
for rid,r in byrole.items():
    cardlist=[c for c in sheet if c['menu']==rid]
    workflow=plain(r['specifiedWorkflow']) or 'Menu groups include '+', '.join(plain(x.get('en')) for x in r['menuGroups'][:4])+'. Server authority needs separate mapping.'
    deny=plain(r['specifiedExclusions']) or 'No matching role sheet in the 61-profile source design. See per-card grants and owner-service rules.'
    seen=sum(c['observedHome']=='signed-in-landing' and c['matchedExpectedHome'] for c in cardlist)
    lines.append(f"| **{plain(r['name'])}** ({rid}). {workflow} | {deny} | {seen}/{len(cardlist)} |")
signatures=collections.defaultdict(list)
for card in sheet:
    source=card['sourceDeclaredRows']
    if not source or any(v['audience']=='existing' or not v['capabilitiesListed'] for v in source):
        continue
    rights=tuple(sorted((v['audience'],tuple(v['capabilitiesListed'])) for v in source))
    overlays=tuple(sorted((v['audience'],v['scopeLabel'],tuple(v['conditionalCapabilities'])) for v in card['conditionalPilotOverlay']))
    signatures[rights,overlays].append(card['id'])
matched=sum(len(ids)>1 for ids in signatures.values())
templates={(tuple(sorted(v['audiences'])),tuple(v['capabilities'])) for v in declared.values()}
lines+=['','## Checks on duplicate permissions and administrator roles','',
        f"Of the 186 cards, {sum(map(len,signatures.values()))} had an explicit audience and nonempty grants for every seed row. Comparing every listed audience, capability and conditional pilot overlay produced {matched} equal groups in that subset. All {len(templates)} standard templates had distinct audience and capability sets. The other cards depend on additional issuer, roster or policy information. The doctor, emergency physician and specialty physician share one demo persona key. A similar title, identical menu or shared synthetic fixture is insufficient evidence to merge hospital privileges. [Source grants](evidence/account-permissions.json)",'',
        'Ten additional PostgreSQL checks passed across the three database-identity assertions and seven hospital profile cases. These included denial of clinical capabilities to an administrator profile, a second person for grant approval, preservation of a facility-edited profile on reinstallation, and cross-cell isolation for the tested workflow. [Database identity and role tests](evidence/identity-db.json)']
(base/'ACCOUNTS.md').write_text('\n'.join(lines)+'\n',encoding='utf-8')
print('Profiles',len(byrole),'demo cards',len(sheet),'database templates',len(declared),'seed keys',len(seed))
