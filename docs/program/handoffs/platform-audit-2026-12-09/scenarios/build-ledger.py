"""Join immutable design identifiers to observations. Text similarity never decides an outcome."""
import collections
import datetime as dt
import hashlib
import json
from pathlib import Path
import re
import math

here=Path(__file__).resolve().parent
audit=here.parent
root=audit.parents[3]
def read(p): return json.loads(p.read_text(encoding='utf-8-sig'))
def local(name,default):return read(here/name) if (here/name).exists() else default
def save(name,data): (here/name).write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
def ref(file,pointer,observation):
    item={'file':file,'pointer':pointer,'observation':observation}
    if file=='service-cases.json' and pointer.startswith('/cases/'):
        c=scans[int(pointer.split('/')[-1])];latest=c['latest']
        if c.get('sourceURL'):item['sourceURL']=c['sourceURL']
        if latest.get('pointer'):item.update(receiptFile=latest['receipt'],receiptPointer=latest['pointer'])
    return item
def getindex(items,field):return {r[field]:(i,r) for i,r in enumerate(items)}
cov=read(audit.parent/'platform-audit-plan-2026-12-09/coverage.json')
spec=read(root/cov['sources']['supplementalDesign'])
screens={r['id']:r for r in cov['screens']}
roles={r['id']:r for r in cov['roleProfiles']}
flows={r['id']:r for r in cov['designWorkflows']}
source_pointer={}
for group in ['screen_contracts','role_profiles','workflow_maps']:
    for i,parent in enumerate(spec[group]):
        for j,c in enumerate(parent['acceptance_cases']):source_pointer[c['id']]=f'/{group}/{i}/acceptance_cases/{j}'
        for j,branch in enumerate(parent.get('branches',[])):
            c=branch.get('test'); 
            if c:source_pointer[c['id']]=f'/{group}/{i}/branches/{j}/test'
assert len(source_pointer)==len(cov['designScenarioRegister'])==1518
scans=local('service-cases.json',{'cases':[]})['cases']
instances=collections.defaultdict(list)
for i,r in enumerate(scans):instances[r['testClass']].append((i,r))
service_modules={'scheduling-core':'M02','pharmacy-core':'M13','referrals-core':'M16','specialty-core':'M17','portal-core':'M18','insurance-core':'M20','hr-payroll-core':'M24','nutrition-core':'M26','analytics-core':'M28','analytics-feed':'M28','clinical-content-core':'M30','privacy-core':'M32','staff-signin':'M33','audit-core':'M34','audit-relay':'M34','integration-management-core':'M35','offline-sync-core':'M38','cell-lifecycle-core':'M39','reliability-core':'M40'}
class_domains=[('Registration|PatientJourney|IdentityAttribute','M01'),('Emergency|ConsultationEncounter','M03'),('Adt|Bed|EncounterWorklist','M04'),('Note','M05'),('Observation','M06'),('Allergy|PatientSafety','M07'),('Medication','M08'),('DoseAdministration','M09'),('Nursing','M10'),('Lab','M11'),('Imaging','M12'),('M14|Surgery','M14'),('Blood','M15'),('Billing|PaymentClearance','M19'),('Procurement','M21'),('StockControl','M22'),('Maintenance','M23'),('Transport','M25'),('Mortuary','M27'),('M29|FacilityProfile|FacilitySettings|OperationsM29','M29'),('M31','M31'),('M36','M36'),('Notification','M37'),('CellWriteFence','M39')]
def words(text):
    t=re.sub('([a-z])([A-Z])',r'\1 \2',text)
    ans=set()
    for w in re.findall('[a-z]{4,}',t.lower()):
        for end in ('ation','ments','ment','ing','ers','ed','es','s'):
            if w.endswith(end) and len(w)>len(end)+3:w=w[:-len(end)];break
        if w not in {'every','should','other','without','when','only','have','that','with','current','source','before','there','real','case','require','need','scope','test','role','retain','permit','actual','owner','record','result','after','does','verify','verified','workflow','exercise','must','status','pass'}:ans.add(w)
    return ans
per_module=collections.defaultdict(list)
for idx,t in enumerate(scans):
    m=service_modules.get(t['service'])
    if not m and t['service'] in ['clinical-core','operations-core']:m=next((mid for rx,mid in class_domains if re.match(rx,t['testClass'])),None)
    if m:per_module[m].append((idx,t,words(t['test'])))
def related_checks(row,screen):
    cands=per_module[row['modules'][0]];text=words(screen['name_en']+' '+row['scenario']+' '+row['expected'])
    if not cands:return
    freq=collections.Counter(w for i,t,tokens in cands for w in tokens)
    scored=[]
    for idx,t,tokens in cands:
        overlap=tokens & text
        score=sum(math.log2((len(cands)+1)/(freq[w]+1))+1 for w in overlap)
        if len(overlap)>=2:scored.append((score,idx,t))
    for _,idx,t in sorted(scored,key=lambda x:-x[0])[:2]:
        row['evidence'].append(ref('service-cases.json',f'/cases/{idx}','Related module assertion (topic match, no scenario credit): '+t['id']+' — '+t['latest']['outcome']))
def cases(expr):
    found=[]
    for term in expr.split(';'):
        cl,start=term.split('.')
        hit=[(i,r) for i,r in instances[cl] if r['test'].startswith(start)]
        if len(hit)!=1:raise ValueError('Review service-case mapping '+term)
        found.extend(hit)
    return found
def read_lines(name):
    return [l.split('|') for l in (here/name).read_text(encoding='utf8').splitlines() if l and not l.startswith('#')]
manual={}
for ids,level,actors,description,expression in read_lines('reviewed-controls.txt'):
    for ident in ids.split():
        assert ident in source_pointer and ident not in manual,ident
        manual[ident]=(level,actors,description,cases(expression))
rolechecks={rid:(desc,cases(expr)) for rid,desc,expr in read_lines('role-checks.txt')}
account_sources={name:local(name,{'rows':[]}) for name in ('account-tasks.json','account-tail.json')}
available_by_card=collections.defaultdict(list)
task_rechecks={(t['card'],t['screen']):(i,t) for i,t in enumerate(local('account-recheck.json',{'rows':[]})['rows'])}
for filename,group in account_sources.items():
    for j,card_result in enumerate(group['rows']):available_by_card[card_result['card']].append((filename,j,card_result))
acct_obs=[]
for card in cov['demoCards']:
    hits=available_by_card[card['id']]
    if not hits:continue
    def quality(hit):
        r=hit[2]
        return (r.get('signIn')=='expected-home',bool(r.get('presentationRights')),bool(r.get('finished')),sum(bool(t.get('atTask')) for t in r.get('tasks',[])),sum(bool(t.get('interaction')) for t in r.get('tasks',[])))
    filename,j,r=max(hits,key=quality)
    items=[]
    for k,t in enumerate(r['tasks']):
        redo=task_rechecks.get((r['card'],t['screen']))
        if redo and not t.get('atTask'):
            ix,repeat=redo
            earlier=ref(filename,f'/rows/{j}/tasks/{k}','Original navigation attempt.')
            repeated=ref('account-recheck.json',f'/rows/{ix}','Visit to the registered task address in a fresh session for the same card.')
            t={**(repeat if repeat.get('documentStatus') else t),'earlierVisit':earlier,'followupReceipt':repeated}
        items.append(t)
    acct_obs.append({**r,'tasks':items,'sourceReceipt':ref(filename,'/rows/'+str(j),'Original timestamped browser record for this account.')})
save('account-workflows.json',{'rows':acct_obs,'method':'One record per card. Prefer a confirmed sign-in with capability answers and completed task visits, then the greater number of observed tasks.'})
acct_index=getindex(acct_obs,'card')
scoped=collections.defaultdict(list)
for i,account in enumerate(acct_obs):
    for j,t in enumerate(account['tasks']):scoped[t['screen']].append((i,j,account,t))
prim=getindex(local('primary-controls.json',{'rows':[]})['rows'],'screen')
screen_reads=getindex(local('read-controls.json',{'rows':[]})['rows'],'screen')
layout=collections.defaultdict(list)
for i,r in enumerate(local('screen-layout.json',{'rows':[]})['rows']): layout[r['screen']].append((i,r))
signout=getindex(local('session-boundary.json',{'rows':[]})['rows'],'id')
portal=getindex(local('portal-boundary.json',{'rows':[]})['rows'],'id')
named=getindex(local('named-browser.json',{'rows':[]})['rows'],'key')
prior_screen=getindex(read(audit/'evidence/demo-screens.json')['rows'],'id')
prior_homes=getindex(read(audit/'evidence/demo-role-homes.json')['rows'],'card')
serviceerr=read(audit/'evidence/service-read-errors.json')
seeds=getindex(read(audit/'evidence/account-permissions.json')['demoAccountRows'],'id')
testids={r['id']:i for i,r in enumerate(scans)}
sharedroles={'R20B':'R20','R20C':'R20','R20E':'R20','R31R':'R31','R38E':'R38','R38S':'R38','R43C':'R43','R18P':'R46'}
sessions=local('session-boundary.json',{})
programmes=getindex(read(audit/'evidence/programme-ui.json')['pages'],'id')
manager=read(audit/'evidence/management-retest.json')
programme_accounts=getindex(local('programme-accounts.json',{'rows':[]})['rows'],'card')
ui_cases=local('component-workflows.json',{'rows':[]})['rows']
private_owners=local('private-owner-flows.json',{'results':[]}).get('results',[])
rights=[]
private_records=local('private-journey.json',{'runs':[]})['runs']
for card in cov['demoCards']:
    key=card['id'];index,row=acct_index.get(key,(None,{}));profile=roles[card['menu']];i,s=seeds[key];r={'card':key,'name':card['en'],'persona':card['persona'],'profile':card['menu'],'workflow':profile.get('specifiedWorkflow'),'designExclusions':profile.get('specifiedExclusions'),'grantEvidence':ref('../evidence/account-permissions.json',f'/demoAccountRows/{i}','Source-listed capability and conditional overlay for this card.')}
    r['session']=row.get('signIn','unverified');r['capabilities']=row.get('presentationRights',{})
    if key in programme_accounts:
        j,v=programme_accounts[key];r['programmeTasks']=v['tasks'];r['programmeEvidence']=ref('programme-accounts.json',f'/rows/{j}','Programme duty opened under this account; page and service responses.')
    if index is not None:r['taskEvidence']=ref('account-workflows.json',f'/rows/{index}','Actual signed-in card, published tasks, responses and follow-up permission answers.')
    r['tasks']=[]
    for t in row.get('tasks',[]):
        r['tasks'].append({k:t[k] for k in ('screen','module','entry','atTask','reads','interaction','controls','blocker','earlierVisit','followupReceipt') if k in t})
    r['observedAccess']=[]
    for t in row.get('tasks',[]):
        if not t.get('atTask'):continue
        for timing,events in [('page data',t.get('reads',{})),('control '+t.get('interaction',{}).get('control',''),t.get('interaction',{}).get('responses',{}))]:
            for key in events:
                method,op,code=key.split(' ')
                decision='read returned' if method=='GET' and code=='200' else 'request refused' if code=='403' else 'sign-in required' if code=='401' else 'dependency unavailable' if code=='503' else None
                if decision:r['observedAccess'].append({'screen':t['screen'],'task':screens[t['screen']]['name'],'phase':timing,'decision':decision,'request':key})
    r['ownerCases']=[]
    if card['menu'] in rolechecks:
        desc,cs=rolechecks[card['menu']]
        r['ownerCases']=[ref('service-cases.json',f'/cases/{idx}',q['id']+' — '+q['latest']['outcome']) for idx,q in cs]
        r['ownerDutyEvidence']=desc
    r['privateActions']=[]
    r['screenChecks']=[]
    for sid,(idx,screen_case) in prim.items():
        if screen_case['card']!=key or not screen_case.get('atTask'):continue
        item={'screen':sid,'module':screens[sid]['module'],'primary':screen_case['primary'],'exactLabel':screen_case.get('exactControl'),'evidence':ref('primary-controls.json',f'/rows/{idx}','Task page loaded with this actor.')}
        if sid in screen_reads:
            ix,rc=screen_reads[sid]
            if rc['card']==key and rc.get('readAction'):
                item.update(readAction=rc['readAction'],responses=rc.get('actionResponses',{}),readEvidence=ref('read-controls.json',f'/rows/{ix}','Read control exercised with this actor.'))
        r['screenChecks'].append(item)
    for bi,batch in enumerate(private_records):
        for ti,work in enumerate(batch['rows']):
            if work['card']==key and work.get('finished'):
                r['privateActions'].append({'task':work['key'],'screen':work['screen'],'observed':work.get('observed',{}),'blocker':work.get('blocker'),'evidence':ref('private-journey.json',f'/runs/{bi}/rows/{ti}','Separate disposable fixture with this synthetic card.')})
    r['moduleCoverage']={}
    for module in cov['modules']:
        mid=module['id'];tasks=[t for t in r['tasks'] if t['module']==mid]
        observed=[t for t in tasks if t.get('atTask')]
        commands=[w for w in r['privateActions'] if w['screen'].startswith(mid+'-') and w.get('observed',{}).get('atTask')]
        specific=[q for q in r['screenChecks'] if q['module']==mid]
        dimensions={k:sum(code.startswith(mid.lower()+':') for rights in r['capabilities'].values() if isinstance(rights,dict) for code in rights.get(k,[])) for k in ('granted','withheld','unknown')}
        r['moduleCoverage'][mid]={'reachedScreens':sorted({t['screen'] for t in observed+specific}),'attemptedScreens':len(tasks),'privateTaskObservations':len(commands),'capabilityAnswers':dimensions,
                                  'sourceListed':any(q['module']==mid for q in s['sourceDeclaredRows']),
                                  'accessEvidence':'task observed' if observed or commands or specific else 'presentation only' if dimensions['withheld']+dimensions['granted'] else 'unknown'}
    rights.append(r)
save('accounts.json',rights)

# Only nominated observations that directly distinguish a design requirement receive a verdict.
def mapped_service(row,cs):
    for i,hit in cs:row['evidence'].append(ref('service-cases.json',f'/cases/{i}',hit['id']+' — '+hit['latest']['outcome']))
def named_case(row,key,predicate,when,scope='installed browser'):
    if key not in named:return
    i,n=named[key];row['evidence'].append(ref('named-browser.json',f'/rows/{i}',key+' with '+n['card']))
    row['actorsObserved']=sorted(set(row['actorsObserved']+[n['card']]))
    if predicate(n.get('observed',{})):
        row.update(status=when[0],execution='required behavior directly exercised',layer=scope,observation=when[1],remaining='' if when[0]=='PASSED' else when[2])
def case_refs_from_crosslinks(row,wids):
    # Include only named tests actually reviewed for the parent journey. These support context, never a pass for a different scenario.
    for wid in wids[:2]:
        entry=manual.get(wid+'-T01') or manual.get(wid+'-T02')
        if entry:
            i,h=entry[3][0]
            row['evidence'].append(ref('service-cases.json',f'/cases/{i}','Related '+wid+' owner case only: '+h['id']+' — '+h['latest']['outcome']))
def modules_for(ids):return sorted({screens[v]['module'] for v in ids if v in screens})
sc_spec={v['id']:v for v in spec['screen_contracts']}
role_views=collections.defaultdict(list)
for i,r in enumerate(acct_obs):role_views[r['profile']].append((i,r))
allrows=[]
for orig in cov['designScenarioRegister']:
    id=orig['id'];parent=orig['parentID'];area=orig['area'];suffix=id.rsplit('-',1)[-1]
    row={'id':id,'area':area,'parent':parent,'scenario':orig['scenario'],'expected':orig['expected'],
         'designStatus':orig['runtimeResult'],'designPointer':source_pointer[id],
         'status':'BLOCKED','execution':'scenario prerequisites unverified','layer':'','actorsObserved':[],'designRoles':[],'modules':[],'evidence':[],'observation':'','remaining':''}
    ev=row['evidence']
    if area=='screen':
        sc=screens[parent];contract=sc_spec[parent];fields=contract['fields']
        row['modules']=[sc['module']];row['designRoles']=sc['designCandidateRoleIDs'];row['name']=sc['name']
        i,first=prior_screen[parent];ev.append(ref('../evidence/demo-screens.json',f'/rows/{i}',f"Initial installed visit as {first['card']}: {first['result']}."))
        row['actorsObserved']=[first['card']];row['execution']='partial screen or control exercise'
        if parent in prim:
            i,v=prim[parent];ev.append(ref('primary-controls.json',f'/rows/{i}','Task-specific actor and primary-control observation.'));row['actorsObserved'].append(v['card'])
        else:v={}
        if parent in screen_reads:
            ix,sv=screen_reads[parent]
            msg='Signed-in task scan for read controls. '
            if sv.get('readAction'):msg+='Used '+sv['readAction']+'; correlated service responses are listed.'
            else:msg+='No completed eligible read-control action in this observation.'
            ev.append(ref('read-controls.json',f'/rows/{ix}',msg))
        tasks=scoped[parent]
        for a,b,account,task in sorted(tasks,key=lambda t:(not bool(t[3].get('interaction')),not bool(t[3].get('reads')),t[2]['card']))[:3]:
            ev.append(ref('account-workflows.json',f'/rows/{a}/tasks/{b}',account['card']+' task visit or attempt; response and control observations.'));row['actorsObserved'].append(account['card'])
        primary=fields['Primary action'].split(' / ')[0]
        if suffix=='T01':
            row['observation']=f"The task-specific browser check recorded the exact primary label as {v.get('exactControl','unconfirmed')}. The row includes any observed service decisions."
            row['remaining']=f"Exercise “{primary}” in the declared scope and verify “{fields['Composition']}” with the owning service's record, version or authoritative read."
            case_refs_from_crosslinks(row,contract.get('workflows',[]))
        elif suffix=='T02':
            row['observation']='The named task was inspected. The ordinary visit alone does not establish its exception state.'
            row['remaining']='A repeatable owner fixture and recorded observable outcome are still required for this condition: '+orig['scenario']
            case_refs_from_crosslinks(row,contract.get('workflows',[]))
        elif suffix=='T03':
            if parent in signout:
                idx,ls=signout[parent];ev.append(ref('session-boundary.json',f'/rows/{idx}','Registered address revisited after confirmed staff logout.'))
                row['observation']=('After confirmed staff logout this address returned to sign-in.' if ls.get('reachedSignIn') else 'After confirmed staff logout this address refused access.' if ls.get('refused') else 'The public-facing portal address remained routable after staff logout. Staff logout does not establish the patient-session result.')
                row['actorsObserved'].append('receptionist after logout')
            if parent in portal:
                i,r=portal[parent];ev.append(ref('portal-boundary.json',f'/rows/{i}','Owner responses observed with no patient or staff sign-in.'))
            row['remaining']='An expired/scope-switched identity, a pending read and the named record/action denials must be correlated through this screen. '+orig['expected']
        else:
            complete=[];violations=[]
            for i,o in layout[parent]:
                ev.append(ref('screen-layout.json',f'/rows/{i}',o['language']+' viewport and keyboard sample.'))
                if len(o.get('measurements',[]))==6:complete.append(o['language'])
                if o.get('expectedAddress'):
                    violations.extend((o['language'],m['width'],m['overflow']) for m in o.get('measurements',[]) if m.get('workArea') and m['overflow']>2)
            row['observation']='Completed all six CSS-width measurements for '+(', '.join(complete) or 'no fully measured language')+'.'
            row['remaining']='Verify keyboard order, 200% text and native 400% zoom, translations and the applicable loading, empty, stale and error states in the specified composition. '+fields['Responsive']
            if violations:
                lg,w,gap=violations[0];row.update(status='FAILED',execution='required layout predicate contradicted',layer='installed browser',observation=f'At {w} CSS px in {lg}, the document extended {gap} px beyond the viewport on the intended route.',remaining='Repeat the narrower responsive layout after correcting document overflow; remaining accessibility states also need verification.')
        if id=='G-S06-T01':named_case(row,'preference-save',lambda x:all(x.get(k) for k in ('saveReceipt','persisted','reset','browserScope','timePreview','motionAndContrast')) and x.get('fieldGroups',0)>=6,('PASSED','The screen showed the device scope, time preview, motion and contrast controls. The receptionist saved French and compact density by keyboard, reloaded both preferences and restored the defaults.',''))
        if id=='G-S06-T02':named_case(row,'preference-storage-unavailable',lambda x:x.get('sessionOnly') and x.get('darkApplied'),('FAILED','With preference storage unavailable, the screen correctly explained session-only settings, but still applied the selected dark clinical theme.','Enforce the preview-only theme decision when persistence fails and repeat the storage-denial case.'))
        if id=='G-S11-T02':named_case(row,'help-search',lambda x:x.get('actualInstructions') and x.get('supportTopic') and x.get('supportTicketSubmit')==0 and x.get('noMatch'),('PASSED','Help search led to the real instruction to contact hospital IT. No ticket submission was offered and an unmatched search returned an explicit empty result.',''))
        if id=='G-S12-T01':named_case(row,'retired-page-return',lambda x:x.get('explained') and x.get('returnedToWork') and x.get('helpLink'),('PASSED','The retired-address screen explained unavailability, exposed the help link and returned the signed-in receptionist to their workspace.',''))
        if id=='G-S12-T01' and named.get('retired-page-return',(None,{}))[1].get('observed',{}).get('helpLink') is False:
            row.update(status='FAILED',layer='installed browser',execution='required help destination absent',observation='The retired-page state explained the unavailable address and returned the receptionist to work. It offered no visible link to the registered help screen. The task component contains only the return-to-work link.',remaining='Expose the help destination in the unavailable-page state and repeat the signed-in return check.')
        if id=='M01-S01-T01':
            for nm in ['registry-search-open','registry-known-subject']:named_case(row,nm,lambda x:x.get('sameSyntheticSubject') and x.get('profileDisplaysSubject'),('PASSED','Reception opened the selected synthetic patient. The registry response and profile display matched that subject.',''))
        if id=='M33-S07-T01':
            bucket=[(i,x) for i,x in enumerate(serviceerr.get('recognizedErrors',[])) if x.get('id')==parent and x.get('code')=='m33_not_configured']
            if bucket:
                i,_=bucket[0];ev.append(ref('../evidence/service-read-errors.json',f'/recognizedErrors/{i}','Identity owner returned m33_not_configured during emergency-access review.'))
                row.update(status='FAILED',execution='required owner read failed',layer='installed browser',observation='The review queue could not load because the installed identity service returned HTTP 503 with m33_not_configured in the repeated role visits.',remaining='Configure the review dependency, then verify purpose, scope, actor, expiry and audit chain on the installed review screen.')
        if id.startswith('M18-S01-'):
            for i,r in enumerate(serviceerr.get('recognizedErrors',[])):
                if r.get('id')==parent and r.get('code')=='queue_status_unavailable':
                    ev.append(ref('../evidence/service-read-errors.json',f'/recognizedErrors/{i}','The installed patient home reported queue_status_unavailable. This alone does not establish all next-care-task outcomes.'));break
        if suffix in ['T01','T02','T03'] and sc['module']!='SHARED':related_checks(row,contract)
    elif area=='role':
        role=roles[parent];row['name']=role['name'];row['designRoles']=[parent];row['modules']=modules_for(role['designCandidateScreenIDs'])
        available=role_views.get(parent,[]);observed=[(i,r) for i,r in available if r.get('signIn')=='expected-home']
        for i,r in observed:ev.append(ref('account-workflows.json',f'/rows/{i}',r['card']+' role-task and capability evidence.'))
        for c in role['demoCardIDs']:
            if c in programme_accounts:
                j,q=programme_accounts[c];ev.append(ref('programme-accounts.json',f'/rows/{j}',c+' programme workflow visit.'))
        row['actorsObserved']=[r['card'] for _,r in observed]
        if not observed and role['demoCardIDs']:
            for c in role['demoCardIDs']:
                i,h=prior_homes[c];ev.append(ref('../evidence/demo-role-homes.json',f'/rows/{i}',c+' initial home result.'))
        if not role['demoCardIDs']:ev.append(ref('../../platform-audit-plan-2026-12-09/coverage.json',f"/roleProfiles/{next(i for i,r in enumerate(cov['roleProfiles']) if r['id']==parent)}",'No direct published demo card is mapped to this role.'))
        row['observation']=f"{len(observed)} of {len(role['demoCardIDs'])} published cards yielded a signed-in task run for this profile."
        row['execution']='partial role workflow' if observed else 'role-specific session not established'
        if parent in rolechecks:
            desc,cs=rolechecks[parent];mapped_service(row,cs);row['observation']+=' Owner-service actor check: '+desc
        if parent=='R48':ev.append(ref('../evidence/management-retest.json','/goTests','Separate deployment-manager session authorization, approvals, provider and build evidence.'))
        row['remaining']={
         'T01':'An assigned worklist with known urgency, ownership, correct totals and source times must be reconciled in this profile. '+orig['scenario'],
         'T02':'Complete and reconcile the stated exception through the named account using a prepared record. '+orig['scenario'],
         'T03':'Exercise every menu and quick action, then correlate the same role switch, forbidden action and cleared prior state through its owning service. '+(role.get('specifiedExclusions') or ''),
         'T04':'Correlate keyboard focus and responsive home layouts with this role’s critical, partial and unavailable task states. '+orig['expected']}[suffix]
        if not role['demoCardIDs']:row['remaining']='First provision an independently mapped test assignment for this job. '+row['remaining']
        if suffix=='T04':
            for i,r in observed:
                if not r.get('homeLayout'):continue
                errors=[m for m in r['homeLayout'] if m['overflow']>2 and m['workArea']]
                if errors:
                    m=errors[0];row.update(status='FAILED',execution='required layout predicate contradicted',layer='installed browser',observation=f"The home of {r['card']} overflowed by {m['overflow']} CSS px at {m['width']} px ({m['requested']}).")
                break
    else:
        flow=flows[parent];row['name']=flow['name'];linked=flow['canonical_references'];row['modules']=modules_for(linked)
        row['designRoles']=sorted({rid for sid in linked if sid in screens for rid in screens[sid]['designCandidateRoleIDs']})
        ev.append(ref('../../platform-audit-plan-2026-12-09/coverage.json',f"/designWorkflows/{next(i for i,w in enumerate(cov['designWorkflows']) if w['id']==parent)}",'Journey source and conditional handoff routes.'))
        for link in flow.get('supplemental_references',[]):
            if link in programmes:
                i,q=programmes[link]
                ev.append(ref('../evidence/programme-ui.json',f'/pages/{i}',q['card']+' visited '+link+' and received HTTP '+str(q.get('status'))+'.'))
                row['actorsObserved'].append(q['card'])
        if parent in ('SW06','SW08'):
            ev.append(ref('../evidence/management-retest.json','/browser','Deployment-manager browser against its own Go server. Only the recorded assertions completed.'))
            for idx,case in enumerate(manager['goTests']):
                if case['Test'] in ('TestApprovalBindsExactOperationAndIndependentActor','TestRollbackPlanBlocksWhenNotEligible','TestBackupVerifyEmitsReportAndRefusesUnsafeSets'):
                    ev.append(ref('../evidence/management-retest.json',f'/goTests/{idx}',case['Test']+' — '+case['Action']+'.'))
        if parent in ('W14','W56'):
            ev.append(ref('../evidence/encrypted-pitr.json','/receipt','Executed encrypted point-in-time recovery in a separate fixture. No production-equivalent failover timing.'))
        if parent=='W33' and suffix.startswith('B'):
            ev.append(ref('../evidence/m17-typed-named-canonical.json','/lanes/0/cases','Executed specialty typed-record assertions. No independent clearance for this specialty branch.'))
        if parent=='W24':
            ev.append(ref('../evidence/identity-db.json','/files','PostgreSQL identity and assignment test suite. The installed identity service has a separate availability finding.'))
        for sid in linked:
            if sid in prim:
                i,v=prim[sid];ev.append(ref('primary-controls.json',f'/rows/{i}','Related '+sid+' task observation with '+v['card']+'.'))
        row['observation']='The workflow design identifies its handoffs. Individual task visits do not establish a single linked journey.'
        row['remaining']='An actor-by-actor trace with matching scope, original record/version and owning-system result is missing for: '+orig['expected']
        if id in manual:
            level,actors,desc,cs=manual[id];mapped_service(row,cs);row['actorsObserved']=[actors];row['observation']=desc;row['execution']='owner-service cases exercised';row['layer']='isolated service / PostgreSQL'
            if level=='full' and all(r['latest']['outcome']=='pass' for _,r in cs):row.update(status='PASSED',remaining='',execution='specified service workflow predicates exercised')
        elif suffix=='T03':
            case_refs_from_crosslinks(row,[parent]);row['remaining']='A correlated denied-assignment and interrupted-boundary run with original receipt or labelled partial read is missing. '+orig['expected']
        if id=='W47-T01':named_case(row,'preference-save',lambda x:x.get('saveKeyboardFocused') and x.get('persisted') and x.get('saveReceipt'),('PASSED','The receptionist used the keyboard to save the selected locale and density; both persisted across reload.',''))
    assert row['evidence'],id
    if area=='screen' and id in manual:
        _,actors,desc,cs=manual[id];mapped_service(row,cs);row['actorsObserved'].append(actors);row['observation']+=' '+desc
    if area=='screen':
        if id=='M05-S01-T04' and (here/'tablet-drawer.json').exists():
            for ix,tablet in enumerate(local('tablet-drawer.json',{'rows':[]})['rows']):
                ev.append(ref('tablet-drawer.json',f'/rows/{ix}','Installed doctor workspace navigation at '+str(tablet['width'])+' CSS px ('+tablet['language']+').'))
            if any(t.get('forwardInside') and t.get('backwardInside') for t in local('tablet-drawer.json',{'rows':[]})['rows']):
                row['observation']+=' On the French tablet layout, Tab from the last link landed on a button inside the navigation, reverse traversal remained inside and Escape closed the navigation.'
        target_modules=set(row['modules'])
        for i,case in enumerate(ui_cases):
            if not case.get('finished') or not target_modules.intersection(case['modules']):continue
            if suffix not in ['T02','T03'] and not ('presentation' in case['case'] or 'accessibility' in case['case']):continue
            ev.append(ref('component-workflows.json',f'/rows/{i}','Related browser component fixture with mocked owner replies: '+case['case']+' — '+case['outcome']+'.'))
        for i,case in enumerate(private_owners):
            if parent in {'M03':['M03-S02'],'M04':['M04-S04'],'M04-board':['M04-S04'],'M04-denied':['M04-S01'],'M04-admission':['M04-S01','M04-S02','M04-S03'],'M05':['M05-S02'],'M06':['M06-S01'],'M21':['M21-S02']}.get(case['id'],[]):
                ev.append(ref('private-owner-flows.json',f'/results/{i}',case['lang']+' private browser and PostgreSQL assertion '+case['id']+' — '+case['status']+'.'))
    row['actorsObserved']=sorted(set(row['actorsObserved']));allrows.append(row)

# Extra connected cases, if run, are reconciled against the original predicate here.
private=local('private-journey.json',{'runs':[]})
indices={r['id']:r for r in allrows}
for i,run in enumerate(private['runs']):
    for j,v in enumerate(run['rows']):
        mapping={'create audit patient':['M01-S02-T01'],'look up the same patient':['M01-S01-T01'],'duplicate candidate without a second creation':['M01-S02-T02','R08-T02'],'new scoped visit':['M04-S01-T01'],'open visit from published patient picker':['M04-S01-T01'],'draft requisition':['M21-S02-T01'],'register provisional emergency arrival':['M03-S02-T01','M03-S02-T02','W01-B01'],'ward manager worklist decision':['M04-S01-T03']}
        for id in mapping.get(v['key'],[]):
            r=indices[id];o=v.get('observed',{});r['evidence'].append(ref('private-journey.json',f'/runs/{i}/rows/{j}',v['card']+' — '+v['key']));r['actorsObserved']=sorted(set(r['actorsObserved']+[v['card']]))
            if id=='M01-S02-T01' and o.get('registrationStatus')==201 and all(o.get(k) for k in ('validReceipt','confirmation','blockedBeforeAcknowledgement','identityFirst','contactGroup','duplicateGroup')):
                r.update(status='PASSED',layer='disposable browser and owner service',execution='required behavior directly exercised',observation='The receptionist reviewed duplicates, confirmed the new synthetic registration, received HTTP 201 with a valid patient identity and saw the success state.',remaining='')
            if id=='M01-S01-T01' and all(o.get(k) for k in ('correctIdentity','visible','identityStatusColumn','registrationAlternative')):
                r.update(status='PASSED',layer='disposable browser and owner service',execution='required behavior directly exercised',observation='A fresh receptionist session searched for the registered subject, opened the selected result and matched the owner identity and displayed patient.',remaining='')
            if v['key']=='duplicate candidate without a second creation' and o.get('matchedOwnRecord'):
                r['observation']+=' A fresh duplicate check returned the exact subject created by this run; the audit made no duplicate submission.'
            if id=='M03-S02-T01' and o.get('status')==200 and all(o.get(k) for k in ('provisionalIdentity','assessmentBound','chartAvailable','assessmentOpened')):
                r.update(status='PASSED',layer='disposable browser and owner service',execution='required behavior directly exercised',observation='With identity and birth information unknown, the triage nurse registered a provisional arrival. The returned patient and case matched the handoff link, which opened the assessment. The chart link remained available for subsequent identity work.',remaining='')
            elif id=='M21-S02-T01' and o.get('status')==201:
                r['observation']='Procurement created a requisition through the private browser and received HTTP 201. The repository’s English and French runs separately checked the saved database row. Quantity, budget and approval routing still require reconciliation for this design case.'
            elif v['key']=='ward manager worklist decision' and o.get('worklistState')=='forbidden' and o.get('rowCount')==0 and o.get('refusalVisible'):
                r['observation']='The ward manager received an explicit refusal and saw zero encounter rows. The same role’s stale-response, draft and session-switch requirements remain open.'

assert len(indices)==len(allrows)==1518
if indices['M01-S02-T01']['status']=='PASSED' and indices['M03-S02-T01']['status']=='PASSED':
    r=indices['R08-T02']
    r['evidence']+=indices['M03-S02-T01']['evidence'][-1:]
    r['actorsObserved']=sorted(set(r['actorsObserved']+['triage-nurse']))
    r['remaining']='The duplicate review and the separate emergency-arrival transaction were observed. The same reception handoff with unresolved identity, the correct visit, and the patient privacy state still needs a correlated receipt.'
if indices['W07-T02']['status']=='PASSED':
    r=indices['R25-T02'];entry=manual['W07-T02']
    mapped_service(r,entry[3]);r['observation']+=' In the billing fixture, the cashier recovered an ambiguous payment without a duplicate and an unconfirmed payment produced no printable receipt.'
    r['remaining']='Demonstrate the same exception in the signed-in cashier workspace, including its outstanding invoice, reconciliation view and the finance and clinical restrictions required by the role design.'
from workflow_round_review import review
review(allrows,rights,spec,cov)
save('accounts.json',rights)
summary=dict(collections.Counter(r['status'] for r in allrows))
save('ledger.json',{'snapshot':dt.datetime.now(dt.timezone.utc).isoformat(),'designFile':cov['sources']['supplementalDesign'],'designSHA256':hashlib.sha256((root/cov['sources']['supplementalDesign']).read_bytes()).hexdigest(),'sourceHead':read(here/'service-cases.json')['sourceHead'],'counts':summary,'scenarios':allrows})
print(summary)
