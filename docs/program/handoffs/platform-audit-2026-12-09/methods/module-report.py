"""Join the canonical inventory, installed screen observations and test-case receipts by module."""
from collections import Counter
import json
from pathlib import Path
import re
from urllib.parse import quote

directory=Path(__file__).resolve().parents[1]
evidence=directory/'evidence'
def read(file):
    return json.loads(file.read_text(encoding='utf-8-sig'))
def ev(name):
    return read(evidence/(name+'.json'))
def table(text):
    return str(text).replace('|',' / ').replace('\n',' ').replace(';',',')
def counts(c):
    return ', '.join(f'{v} {k}' for k,v in c.items()) or 'no attributed case'

c=read(directory.parent/'platform-audit-plan-2026-12-09/coverage.json')
observed={r['id']:r for r in ev('demo-screens')['rows']}
targeted=ev('targeted-ui')['rows']
links=Counter(s for r in ev('demo-role-homes')['rows'] for s in r['registeredScreenLinks'])
nodes=ev('module-node-by-file')
python=ev('module-python')
cases={}
services={}
assign=[(r'Registration','M01'),(r'Emergency|ConsultationEncounterTriage','M03'),(r'Adt|Bed|EncounterWorklist','M04'),(r'Note','M05'),(r'Observation','M06'),(r'Allergy|PatientSafetyState','M07'),(r'Medication','M08'),(r'DoseAdministration','M09'),(r'Nursing','M10'),(r'Lab','M11'),(r'Imaging','M12'),(r'M14|Surgery','M14'),(r'Blood','M15'),(r'Billing|Payment','M19'),(r'Procurement','M21'),(r'StockControl','M22'),(r'Maintenance','M23'),(r'Transport','M25'),(r'Mortuary','M27'),(r'FacilityProfile|FacilitySettings|M29|OperationsM29','M29'),(r'M31','M31'),(r'M36','M36'),(r'Notification','M37'),(r'CellWriteFence','M39')]
for fname in ['service-db','supporting-db','clinical-followup','additional-services','client-retests','m17-install','m17-typed','m17-install-named','m17-typed-named','m17-install-named-canonical','m17-typed-named-canonical','canonical-services','pharmacy-peer','reliability-fixture','reliability-mounted']:
    if not (evidence/(fname+'.json')).exists():continue
    for lane in ev(fname)['lanes']:
        for mid in lane['modulesInScope']:
            services.setdefault(mid,set()).add(lane['service'])
        for item in lane['cases']:
            short=item['class'].split('.')[-1]
            mid=lane['modulesInScope'][0] if len(lane['modulesInScope'])==1 else next((m for rx,m in assign if re.match(rx,short)),'shared')
            key=(lane['service'],item['class'],item['test'])
            if key not in cases or lane['started']>=cases[key][3]:
                cases[key]=(mid,item['outcome'],fname,lane['started'])
for key in list(cases):
    if not key[2] and any(k[:2]==key[:2] and k[2] and v[3]>cases[key][3] for k,v in cases.items()):
        del cases[key]
screens={s['id']:s for s in c['screens']}
notes={
 'M08':'The clinical run hit the interaction-review prerequisite in ten prescribing cases. The test stopped before the intended care-scope, cancellation, expiry or handover assertions. These outcomes cannot establish unsafe prescribing or prove those controls.',
 'M11':'Three background 503 responses appeared in the first laboratory-request visit. A longer repeat in both languages returned successful laboratory reads.',
 'M12':'The connected scheduling/imaging test passed after the audit provided the restricted scheduling role, schema and packaged peer. The separate imaging HTTP workflow continued to fail when it checked the serialized configuration response. See the canonical service rerun.',
 'M13':'The pharmacy and prescribing release services ran together over HTTP and PostgreSQL. Five of 14 cases passed. Eight stopped at the interaction-review requirement and a lost-response case observed zero issued tickets where it expected one. The affected expiry, audit, replay and concurrent dispensing steps remain unverified.',
 'M15':'The first transfusion-monitoring visit recorded a 503. Repeat visits did not reproduce it. Both repeats recorded a diagnoses read denied by the server.',
 'M16':'The database isolation and idempotency test stopped at a count mismatch. The expected count was 12 and the observed count was 13. Check the current schema inventory before interpreting the downstream assertions.',
 'M17':'The framework defines eight registered specialty packages with three screens each and twelve proposed packages. The installation and typed-record tests passed with dedicated databases, restricted fixture roles and canonical Git bytes. The 20 Windows draft files changed hash through line-ending conversion. Review-only package installation does not authorize clinical activation. Package detail appears below.',
 'M18':'The patient home rendered. Its portal API returned 503 twice in the English session and once in the French session. Patient-home data availability remains unverified.',
 'M19':'A separate PostgreSQL refund test refused a requester with approval authority, accepted a different supervisor and reconciled settlement. The hospital owner confirmed that a different person must approve. Separate billing regression cases for charge reversal/discount and ledger table coverage failed in repeat testing.',
 'M24':'Attendance is an employee workflow. No physical-visitor arrival/check-out transaction was established as part of this module. Visitor traffic therefore requires a separate operational assumption.',
 'M27':'The contract comparison found two controller GET operations missing from the OpenAPI contract, for case evidence choices and decedent intake evidence.',
 'M28':'Prepare and submit reports was initially empty during a short observation. Both longer repeats rendered content. Some cross-service requests returned 403 for the statistician.',
 'M29':'A local-only facility-image change expands the facility-member read path. The local security regression failed and the same check on the pinned GitHub tree passed. The hospital must decide the permitted audience for seals and signature images.',
 'M30':'An isolated content-client cross-facility case expected the no-active-content outcome and received content-unavailable. Both outcomes withhold content. Verify the intended error contract and the caller’s recovery behavior.',
 'M34':'The audit-relay source coverage test identified consultation, sign-in and statistics-read audit tables without a forwarding or explicit exclusion decision.',
 'M33':'The emergency-access review screen rendered with repeated identity API 503 responses in both languages. In the installed sign-in database, the application login owns the database and all four sign-in tables, without row security.',
 'M38':'Offline and device-level behavior requires a real supported handset and reconnection with concurrent changes. The Android privacy plugin is present in source and absent from the examined patient application build configurations.',
 'M39':'Two fleet write-fence contract checks failed. Staff sign-in lacks a recorded fence decision. A separate charge-capture connection hit the source guard and sets itself read-only.',
 'M40':'The shipped logical restore drill failed all 21 databases. The separate diagnostic restored all 21 after adding role placeholders and counting true archive table definitions. The physical point-in-time marker test also passed. Site recovery time remains unmeasured.'}
index=['# Module and workflow evidence','',
'The 40 sections below connect each specified workflow and accountable role to its registered screens and observed evidence. A screen observation records one synthetic account, a page destination and a bounded read. It cannot establish a completed transfer of care, a signed result, a successful write or denial for every other role. The action column names the design action. Database tests execute in disposable services independently of these browser sessions.','',
'[Browser results by screen](evidence/demo-screens.json) · [Longer English/French repeats](evidence/targeted-ui.json) · [Per-card home links](evidence/demo-role-homes.json) · [Account permission review](ACCOUNTS.md) · [Source workflow register](../platform-audit-plan-2026-12-09/coverage.json)','',
'| Module | Screens | Executed evidence |','| --- | ---: | --- |']
body=[]
for m in c['modules']:
    mid=m['id']
    py=[r for r in python if re.search(r'test_'+mid.lower()+r'[_\.]',r['suite'])]
    ns=[r for r in nodes if re.search(r'/'+mid.lower()+r'[_\.]',r['file'])]
    svc=[(k,v) for k,v in cases.items() if v[0]==mid]
    ni=sum(v[k] for v in ns for k in ('passed','failed','skipped'))
    index.append(f"| [{mid} {m['name']}](#{mid.lower()}) | {len(m['registeredScreens'])} | {len(py)} Python, {ni} Node, {len(svc)} attributed Java service cases |")
    body+=['',f'<a id="{mid.lower()}"></a>','',f"## {mid} {m['name']}",'']
    for kind in ['role_scope','workflow','domain_lifecycle']:
        row=next((z for z in m['sourceWorkflowAndRoles'] if z['kind']==kind),None)
        if row:
            t=row['description'].replace('Workflow: ','').split('Navigation icon:')[0].strip()
            t=t.replace('Eligible personas: ','Eligible roles include ').replace(';',',')
            body+=[t,'']
    if mid in notes:body+=[notes[mid],'']
    if m['registeredOutsideExtraction']:body+=['The source extraction is missing '+', '.join(m['registeredOutsideExtraction'])+'.','']
    body+=['| Screen and intended action | Demo card | Installed observation | Cards linking from home |','| --- | --- | --- | ---: |']
    for sid in m['registeredScreens']:
        r=observed[sid];s=screens[sid]
        text=r['result']
        if sid=='M28-S24':text='content appeared on both longer repeats'
        if '503' in r.get('apiStatus',{}):text+=' · background HTTP 503'
        if sid in ['M18-S01','M33-S07']:text+=' · repeated service HTTP 503'
        body+=[f"| {sid} {table(s['name'])} · {table(s.get('primary_action') or 'action outside extracted baseline')} | {r['card']} | {text} | {links[sid]} |"]
    body+=['']
    if ns or py:
        pyc=Counter(r['result'] for r in py);nc=Counter()
        for n in ns:nc.update({k:n[k] for k in ('passed','failed','skipped') if n[k]})
        body+=[f"Module-named checks. Python {counts(pyc)}. Node {counts(nc)}. [Python cases](evidence/module-python.json) · [Node files](evidence/module-node-by-file.json)",'']
    if svc:
        grouped=Counter(x[1][1] for x in svc); classes=sorted({k[1].split('.')[-1] for k,v in svc})
        body+=[f"Java service checks. {counts(grouped)}. Classes include "+', '.join(classes)+'. '+ ' · '.join(f'[{f}](evidence/{f}.json)' for f in sorted({v[2] for _,v in svc})), '']
    if mid=='M33':body+=['[Identity database role and grant-management tests](evidence/identity-db.json)','']
    if mid=='M19':body+=['[Independent refund test](evidence/refund-db.json)','']
    hazards=[v['description'] for v in m['sourceWorkflowAndRoles'] if v['kind']=='hazard_control']
    prints=[v['description'] for v in m['sourceWorkflowAndRoles'] if v['kind']=='print_output']
    if hazards:body+=['Control evidence required by the architecture. '+table(' / '.join(hazards)), '']
    if prints:body+=['Specified outputs include '+table(', '.join(prints))+'.','']
    body+=[f"[Module requirements](../../../../{quote(m['sourceExtract'])}) · [Acceptance matrix](../../../../{quote(m['acceptanceMatrix'])}) · [Workflow wiring](../../../../{quote(m['wiringManifest'])})"]
body+=['','## Shared screens','','| Screen | Observed outcome |','| --- | --- |']
for sid in sorted(k for k in screens if k.startswith('G-')):
    r=observed[sid]; result=r['result']
    if sid=='G-S07' and (evidence/'programme-ui.json').exists():
        lock=ev('programme-ui').get('lock',{})
        result+=' on first pass. Separate own-session lock returned '+str(lock.get('revisitOutcome'))+' on revisiting the previous home'
    body+=[f"| {sid} {table(screens[sid]['name'])} | {result} |"]
body+=['','## Specialty packages','','| Package | Intended specialty | Framework status | Screens |','| --- | --- | --- | ---: |']
for s in c['specialtyPackages']:
    body+=[f"| {s['package_id']} | {s['name_en']} | {s['status']} | {len(s['screens'])} |"]
body+=['','## Cross-module handoffs','','Each row identifies a design journey and its dependencies. The tests above provide partial evidence for individual steps. No complete browser-to-database-to-next-actor execution receipt was assigned to these scenario IDs. The original 1,518 scenario verdicts remain in the linked coverage register.','',
'| ID and journey | Normal and exception paths in the design | Canonical steps |','| --- | --- | --- |']
for w in c['designWorkflows']:
    body+=[f"| {w['id']} {table(w['name'])} | {table(' '.join(w['normal_and_exception']))} | {', '.join(w['canonical_references']) or 'See supplemental surfaces'} |"]
(directory/'MODULES.md').write_text('\n'.join(index+body)+'\n',encoding='utf8')
