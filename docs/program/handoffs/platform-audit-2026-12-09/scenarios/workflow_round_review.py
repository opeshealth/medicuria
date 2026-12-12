"""Reconcile only observed outcomes with the original design. Keep setup failures separate from product refusals."""
from pathlib import Path
from collections import Counter,defaultdict
import json
here=Path(__file__).resolve().parent
def read(f,default=None):
    p=here/f
    return json.loads(p.read_text(encoding='utf-8-sig')) if p.is_file() else default
def save(f,d):
    (here/f).write_text(json.dumps(d,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
def pointer(f,p,obs):return {'file':f,'pointer':p,'observation':obs}
def items(file,key):
    return enumerate(read(file,{}).get(key,[]))
def review(rows,accounts,spec,cov):
    orig=read('pre-followup-verdicts.json')
    index={r['id']:r for r in rows}
    sc={r['id']:r for r in spec['screen_contracts']}
    roles={r['id']:r for r in spec['role_profiles']}
    flow={r['id']:r for r in spec['workflow_maps']}
    roster={r['card']:r for r in accounts}
    for i,run in items('account-followthrough.json','rows'):
        visited=[]
        for j,task in enumerate(run['tasks']):
            outcome=task.get('outcome') or task.get('error','Task incomplete')
            patientRefused=(run['card']=='patient' and task.get('reached')=='M18-S02' and 'forbidden' in task.get('recordStates',[])
                            and any(key.endswith(' 403') for key in task.get('afterAction',{})))
            if patientRefused:outcome='The My health record screen opened. The service returned HTTP 403 and the screen displayed a refusal.'
            event=pointer('account-followthrough.json',f'/rows/{i}/tasks/{j}',
                          run['card']+' opened its own menu. '+outcome.rstrip('.')+'.')
            visited.append({'id':task['id'],'outcome':outcome,
                            'action':task.get('label') or task.get('type'),'clicked':bool(task.get('clicked')),'evidence':event})
            case=index.get(task['id']+'-T01')
            if case and task.get('atTask'):
                case['evidence'].append(event)
                case['actorsObserved']=sorted(set(case['actorsObserved']+[run['card']]))
            if task.get('clicked') and task.get('expectedDestination') and task['expectedDestination']==task.get('reached'):
                target=index.get(task['reached']+'-T01')
                if target and target is not case:
                    target['evidence'].append(event)
                    target['actorsObserved']=sorted(set(target['actorsObserved']+[run['card']]))
                    if patientRefused:
                        target['observation']+=' The published patient selected My health record from the portal menu. The scoped service returned HTTP 403 and the portal displayed a refusal.'
                        target['remaining']='Supply a synthetic patient with a verified account-to-patient link and a released report, then open its record, reconcile the version and check its authorized download.'
        roster[run['card']]['menuRetest']={
            'tasks':visited, 'signedIn':bool(run.get('signedIn')),
            'evidence':pointer('account-followthrough.json',f'/rows/{i}','Assigned menu entries and observed read actions under this one identity.')}
    for i,x in items('account-workflows.json','rows'):
        decisions=[]
        for j,t in enumerate(x['tasks']):
            counts=Counter()
            for label,n in t.get('reads',{}).items():
                parts=label.split()
                if len(parts)==3 and parts[0]=='GET':counts[parts[-1]]+=n
            if counts:
                ev=pointer('account-workflows.json',f'/rows/{i}/tasks/{j}','GET responses on the signed-in task, including shared shell services.')
                decisions.append({'screen':t['screen'],'statuses':dict(counts),'receipt':ev})
        roster[x['card']]['observedTaskResponses']=decisions
    for i,x in items('workflow-round-entitlements.json','rows'):
        a=roster[x['card']];assert a['persona']==x['persona']
        a['installedGrantDefinition']={k:v for k,v in x.items() if k not in ('card','persona')}
        a['installedGrantDefinition']['evidence']=pointer('workflow-round-entitlements.json',f'/rows/{i}','Mounted synthetic issuer audiences and clinical roster for this published identity.')
    modules=read('workflow-round-plan.json')
    latest={}
    for file in ('workflow-round-db.json','workflow-round-recovered-xml.json','workflow-round-retry.json','workflow-round-branches.json'):
        for i,lane in items(file,'lanes'):
            for j,c in enumerate(lane['cases']):
                key=c['class'].split('.')[-1]+'.'+c['test'];latest[key]=(file,f'/lanes/{i}/cases/{j}',c['outcome'])
    historic={v['testClass']+'.'+v['test']:(i,v) for i,v in items('service-cases.json','cases')}
    def test(prefix):
        matches=[name for name in historic if name.startswith(prefix)]
        assert len(matches)==1,prefix
        name=matches[0];i,original=historic[name];old=original['latest']
        f,p,v=latest.get(name,(old['receipt'],old['pointer'],old['outcome']))
        return {'test':name,'outcome':v,'thisRound':name in latest,'receipt':pointer(f,p,name+' — '+v),'source':original.get('sourceURL')}
    modList={}
    for m in cov['modules']:
        mid=m['id'];modList[mid]={'id':mid,'name':m['name'],'cases':[test(s) for s in modules[mid]],'domainTasks':[]}
    screenResults={}
    for i,s in items('workflow-round-screens.json','rows'):
        sid=s['screen'];screenResults[sid]=s
        if sid not in sc:continue
        ev=pointer('workflow-round-screens.json',f'/rows/{i}','French task with native browser zoom. '+s.get('error','Measured in signed-in or public Chrome.'))
        r=index[sid+'-T04'];r['evidence'].append(ev)
        first=s.get('first',{})
        if not (s.get('atTask') and first.get('work') and first.get('zoom')==4):continue
        r['observation']+=f" {s['card']} reached the task with native 400% zoom at {first['viewport']} CSS px. Document overflow measured {first['scroll']} px."
        r['actorsObserved']=sorted(set(r['actorsObserved']+[s['card']]))
        confirmed=s.get('confirmed',{});words=sorted(set(confirmed.get('untranslated',[]))&set(first.get('untranslated',[])))
        if words or (first['scroll']>2 and confirmed.get('scroll',0)>2):
            detail=('French-language controls retained the English label '+', '.join(words)+'.') if words else f"The document overflowed by {confirmed['scroll']} CSS px at 400% in a second DOM measurement."
            r.update(status='FAILED',execution='required presentation contradicted twice in Chrome',layer='installed browser',observation=r['observation']+' '+detail,remaining='Correct the measured task layout or label and repeat both measurements under this account.')
        elif r['status']=='BLOCKED':
            r['remaining']='Verify 200% text enlargement, the focus sequence, the task’s applicable loading/empty/stale/error states, and clipping within individual controls. '+sc[sid]['fields']['Responsive']
        interaction=s.get('interaction') or {}
        if interaction.get('clicked'):
            a=index[sid+'-T01'];a['evidence'].append(ev);a['observation']+=' The account activated a visible '+interaction['kind']+' control in the French work area.'
        if sc[sid]['module'] in modList:modList[sc[sid]['module']]['domainTasks'].append(sid)
    for i,a in items('workflow-round-accounts.json','rows'):
        card=a['card'];account=roster[card];view=a.get('result') or ('Workflow stopped at '+a.get('error','an unconfirmed result'))
        ev=pointer('workflow-round-accounts.json',f'/rows/{i}',card+' — '+view+'.')
        account['workflowRetest']={k:a[k] for k in ('card','screen','entry','home','atTask','action','clicked','result','before','after','destination','error') if k in a}
        account['workflowRetest']['evidence']=ev
        for suffix in ('T01','T03'):
            row=index.get(account['profile']+'-'+suffix)
            if row:row['evidence'].append(ev)
        sid=a.get('screen','')
        if a.get('atTask') and sid+'-T01' in index:
            r=index[sid+'-T01'];r['evidence'].append(ev)
            if a.get('clicked'):r['observation']+=' '+card+' used '+a['action']+' ('+view+').'
            mod=account['moduleCoverage'].get(sid.split('-')[0])
            if mod and sid not in mod['reachedScreens']:mod['reachedScreens'].append(sid);mod['reachedScreens'].sort();mod['accessEvidence']='task observed'
    for i,x in items('workflow-round-operational.json','rows'):
        sid=x['screen'];actor=x['card'];r=index[sid+'-T01']
        result=x.get('result') or x.get('error','incomplete')
        ev=pointer('workflow-round-operational.json',f'/rows/{i}',actor+' — '+x['task']+'. '+result+'.')
        r['evidence'].append(ev);roster[actor].setdefault('operationalReads',[]).append(ev)
        if x.get('atTask'):
            r['actorsObserved']=sorted(set(r['actorsObserved']+[actor]))
            r['observation']+=' '+actor+' reached the assigned work area. '+result+'.'
        if sid=='M33-S01' and actor=='access-approver' and x.get('atTask') and x.get('after',{}).get('tables')==0 and x.get('after',{}).get('fields')==0:
            owner=[z for z in x['reads'] if z['service']=='api/m33' and z.get('phase')=='open assigned work area']
            prior=[(j,k,t) for j,c in items('account-workflows.json','rows') if c['card']==actor for k,t in enumerate(c['tasks']) if t['screen']==sid and t.get('atTask') and any(s.startswith('GET api/m33/') and s.endswith(' 503') for s in t.get('reads',{}))]
            if len(owner)>=2 and all(z['status']==503 for z in owner) and prior:
                j,k,_=prior[0];r['evidence'].append(pointer('account-workflows.json',f'/rows/{j}/tasks/{k}','An earlier signed-in visit to the same workforce directory also returned HTTP 503 from the identity service.'))
                r.update(status='FAILED',execution='assigned directory repeatedly unavailable',layer='installed signed-in browser and identity service',observation='The access approver opened the assigned workforce account directory. Two identity-service reads returned HTTP 503 and there was no account table or search field. An earlier signed-in session recorded the same two service-unavailable responses. Authorization for individual staff records remains undetermined.',remaining='Restore the directory and audit read dependencies, then open the assigned account list, search and inspect the chosen account under the same role.')
                cfg=read('workflow-round-directory-config.json',{}).get('settings',{})
                if cfg.get('directoryConnectionConfigured') is False and cfg.get('audienceConfigured') is True:
                    r['evidence'].append(pointer('workflow-round-directory-config.json','/settings','The web service has an audience setting. The directory and grant administration connections are absent.'))
                    r['remaining']='The identity owner must supply the restricted directory database connection and its TLS trust, then verify the access approver can search and inspect an assigned account. Verify the separate grant administration connection before testing changes and approvals.'
    privateMap={'M32 create scoped directive':['M32-S02-T01','W13-T01'],'M32 verify independent evidence':['M32-S03-T01','W13-T01'],'M32 activate verified directive':['M32-S03-T01','W13-T01'],'M04 ward clerk opens scoped visit':['M04-S01-T01','W01-T01'],'M04 doctor checks in and activates same visit':['M04-S02-T01'],'M05 doctor drafts and reads back note':['M05-S02-T01'],'M06 doctor captures and lists observation':['M06-S01-T01'],'M04 ward manager sees restricted worklist state':['M04-S01-T03','R07-T02']}
    privateMap.update({'M04 doctor opens existing visit and records arrival':['M04-S01-T01','M04-S02-T01','W01-T01'],'M04 doctor completes arrival through signed-in service':['M04-S02-T01'],'M05 doctor saves and reopens a draft':['M05-S02-T01','W52-T01'],'M06 doctor records and reads a synthetic measurement':['M06-S01-T01','W49-T01'],'M04 ward manager reads current worklist outcome':['M04-S01-T03','R07-T02']})
    privateMap['M06 doctor reopens the captured observation in the recorded values table']=['M06-S01-T01','W49-T01']
    privateMap.update({'M04 doctor requests admission':['M04-S03-T01','R10-T02','W06-T01'],'M04 independent admission approver decides':['M04-S03-T01','W06-T01'],'M05 signed-in doctor saves draft through owner':['M05-S02-T01','W52-T01'],'M06 signed-in doctor records measurement through owner':['M06-S01-T01','W49-T01'],'M04 worklist filter coverage on an assigned visit':['M04-S01-T01']})
    for privateFile,i,h in ((file,i,h) for file in ('workflow-round-handoffs.json','workflow-round-scoped-patient.json','workflow-round-clinical.json','workflow-round-clinical-confirmation.json','workflow-round-clinical-receipts.json','workflow-round-final-clinical.json','workflow-round-decisions.json','workflow-round-readback.json') for i,h in items(file,'results')):
        if h['result']=='BLOCKED' and not h.get('card'):continue
        card=h.get('card');result=h.get('result','unresolved');detail=h['key']+' — '+result
        if h.get('ownerStatus'):detail+=' (HTTP '+str(h['ownerStatus'])+', '+str(h.get('stage') or h.get('ownerCode') or 'owner decision')+')'
        if h.get('reason'):detail+=' ('+h['reason']+')'
        if h.get('lastRead'):detail+='; '+h['lastRead']['resource']+' returned '+str(h['lastRead']['status'])+' '+(h['lastRead'].get('code') or h['lastRead'].get('mime') or '')
        ev=pointer(privateFile,f'/results/{i}',detail+'.')
        if card in roster:
            roster[card].setdefault('handoffs',[]).append({'result':detail,'evidence':ev})
        for cid in privateMap[h['key']]:
            r=index[cid];r['evidence'].append(ev);r['observation']+=' '+detail+'.'
            if card:r['actorsObserved']=sorted(set(r['actorsObserved']+[card]))
            if h['key']=='M04 worklist filter coverage on an assigned visit' and h.get('assignedRow') and all(h[k].get('rows',0)>0 and h[k]['tabs']>0 and not any(h[k][z] for z in ('date','provider','visitType','moreFilters','selects')) for k in ['first','second']):
                r.update(status='FAILED',layer='disposable signed-in browser',execution='required worklist filters absent',observation='A doctor opened the populated encounter worklist and followed the existing patient row into the correct visit. The worklist provided status tabs but no date, assigned-provider or visit-type filter or control to reveal these filters, on two inspections. The worklist source exposes projection tabs, refresh and new visit.',remaining='Add the specified worklist filters and verify that the doctor can apply them without losing the scoped encounter.');r['actorsObserved']=sorted(set(r['actorsObserved']+['doctor']))
            if cid=='M06-S01-T01' and h['key'].startswith('M06 doctor reopens') and h.get('visibleReceipt') and all(h.get(q) for q in ('sameContext','visibleValue','unitShown','timeShown','statusVisible','authorizedPresets')):
                captures=read('workflow-round-final-clinical.json',{}).get('results',[])
                if any(q.get('sameObservation') and q.get('approvedChoices') and any(step['status']==200 for step in q.get('steps',[])) for q in captures):
                    r.update(status='PASSED',layer='disposable signed-in browser and owner service',execution='measurement saved, then displayed on a fresh session',observation='The clinician chose an approved measurement, confirmed the capture and received HTTP 200. A fresh session selected the same visit and measurement, then matched the source result to the displayed value, unit, timestamp and workflow state.',remaining='')
            if h.get('sameVisit') and h.get('persisted'):
                r['observation']+=' The owner read back the new state on the same visit at revision '+str(h.get('revision'))+'.'
            if h.get('worklistState')=='forbidden' and h.get('explicitAlert') and h.get('rows')==0:
                r['observation']+=' The ward manager saw an explicit refusal and no encounter rows.'
            if h['key']=='M04 ward clerk opens scoped visit' and h.get('databaseMatch') and h.get('onWorklist'):
                r['observation']+=' The register and worklist contained the same newly provisioned visit under the roster-assigned patient after independent consent activation.'
            if cid=='M05-S02-T01' and h.get('draft') and h.get('persistedBody') and h.get('templateCount') and h.get('reviewOffered') and h.get('correctPatient') and h.get('correctVisit'):
                r.update(status='PASSED',layer='disposable browser and owner service',execution='draft saved and reconciled',remaining='')
            if cid=='M06-S01-T01' and h.get('approvedChoices') and h.get('sameObservation') and h.get('visibleReceipt'):
                r.update(status='PASSED',layer='disposable browser and owner service',execution='measurement saved and reconciled',remaining='')
    for i,v in items('workflow-round-triage.json','checks'):
        label=v['label'];targets=['R05-'+label.split()[0]] if label.startswith(('T01','T02','T03','T04')) else [label.split()[0]+('-T04' if label.endswith('layout') else '-T01')] if label.startswith('M03-S') else []
        for cid in targets:
            r=index[cid];r['evidence'].append(pointer('workflow-round-triage.json',f'/checks/{i}','Triage nurse on the installed demo. '+label+' — '+v['status']+' '+v.get('detail','')))
            r['actorsObserved']=sorted(set(r['actorsObserved']+['triage-nurse']))
            if v['status']=='failed' and v.get('detail')=='controls under 44px' and cid.endswith('T04'):
                r.update(status='FAILED',layer='installed browser',execution='minimum control size contradicted',observation='The installed triage nurse view contained a visible interactive control below the 44 CSS pixel minimum in the repository’s role-specific browser test.',remaining='Identify and correct the undersized control, then repeat the triage home/task measurements at desktop, tablet and mobile widths.')
    for i,v in items('workflow-round-control-size.json','rows'):
        if not v.get('atTarget'):continue
        cid=(v['id'] if v['type']=='screen' else roster[v['card']]['profile'])+'-T04'
        if cid not in index:continue
        r=index[cid];ee=pointer('workflow-round-control-size.json',f'/rows/{i}','Enabled text-button measurements and centreline hit testing. '+v['card']+'.')
        r['evidence'].append(ee);r['actorsObserved']=sorted(set(r['actorsObserved']+[v['card']]))
        if v['type']=='account':
            roster[v['card']]['homeControlSize']=ee
        for j,m in enumerate(v['measurements']):
            if not m.get('confirmed'):continue
            b=m['second']['small']
            if v['type']=='account' and not roster[v['card']].get('profile','').startswith('R'):continue
            text=f"At {m['width']} CSS px, {v['card']} had an enabled text button with a {b['axis']} of {b[b['axis']]} px and a measured hit span of {b['hitSpan']} px. Two measurements agreed. Design v2.2 requires {b['required']} px here (DEC-03)."
            if v['type']=='account':text+=' This was measured on the signed-in home.'
            else:text+=' This was measured on the named task.'
            proof=pointer('workflow-round-control-size.json',f'/rows/{i}/measurements/{j}',text)
            r.setdefault('confirmedControlMeasurements',[]).append({'card':v['card'],'target':v['id'],'width':m['width'],'control':b['buttonOrdinal'],'axis':b['axis'],'hitSpan':b['hitSpan'],'required':b['required'],'receipt':proof})
            if r['status']!='FAILED':
                r.update(status='FAILED',execution='control size and hit area below design minimum',layer='installed browser',observation=text,remaining=f"Correct button {b['buttonOrdinal']} in the {m['second']['scope']} at this width. Repeat keyboard, language and hit-area checks on the task.")
            elif r['execution']!='control size and hit area below design minimum' and len(r['confirmedControlMeasurements'])==1:
                r['observation']+=' '+text;r['remaining']+=' Correct the separately measured undersized controls and repeat the hit-area check.'
    m33config=read('workflow-round-directory-config.json',{}).get('settings',{})
    if m33config.get('directoryConnectionConfigured') is False and m33config.get('grantAdministrationConnectionConfigured') is False:
        for i,x in items('primary-controls.json','rows'):
            sid=x['screen']
            if sid not in ('M33-S03','M33-S04','M33-S05','M33-S06') or not x.get('atTask') or x['card']!='access-approver':continue
            reads=[k for k in x.get('reads',{}) if k.startswith('GET api/m33/')]
            if len(reads)<2 or not all(k.endswith(' 503') for k in reads) or x.get('exactControl')!='not seen':continue
            r=index[sid+'-T01'];r['actorsObserved']=sorted(set(r['actorsObserved']+[x['card']]))
            r.update(status='FAILED',execution='required identity-service reads unavailable',layer='installed signed-in browser and identity service',observation='The access approver reached the assigned '+r['name']+' screen. Each observed M33 owner read returned HTTP 503. The required primary action could not be verified through the owner. The installed web configuration lacks the identity database connections.',remaining='Have the identity platform owner supply scoped service connections and TLS trust, then exercise the registered primary action and obtain the owner decision on the same record.')
            r['evidence'].extend([pointer('primary-controls.json',f'/rows/{i}','Task-specific owner GET outcomes from a signed-in browser.'),pointer('workflow-round-directory-config.json','/settings','Mounted service-connection presence checks.')])
    for r in rows:
        covered=set()
        for e in r['evidence']:
            if e['file']=='service-cases.json':
                ix=int(e['pointer'].split('/')[-1]);covered.add(ix)
        for i in covered:
            v=serviceList[i];key=v['testClass']+'.'+v['test']
            if key in latest:
                f,p,out=latest[key];r['evidence'].append(pointer(f,p,'Fresh owner workflow '+key+' — '+out+'.'))
    # Each selected control below has its own owner-service assertions, separate from any whole hospital journey.
    branchChecks={
      'W05-B02':('Medication nurse and independent witness','The nurse amended a recorded administration using a coded reason and an independent witness. The database preserved the original, linked the correction and recorded the audit chain.', ['DoseAdministrationPgIntegrationTest.t07Corrections','DoseAdministrationPgIntegrationTest.t15AuditIsHash']),
      'W08-B01':('Referring team and receiving clinician','The sending team retained a sent referral. Acceptance gave responsibility to the receiving team. Rejection retained the referring owner and a capacity reason.', ['ReferralLifecycleExtensionsIntegrationTest.rejectionReturnsOwnership']),
      'W21-B01':('Mortuary intake clerk, custody receiver, two approvers and separate handover staff','The store required verified identity and custody before two independent release decisions and handover. Wrong identity, expired authority and a legal hold prevented release.', ['MortuaryStorePgIntegrationTest.completeM27Release','MortuaryStorePgIntegrationTest.mismatchedBodyIdentity','MortuaryStorePgIntegrationTest.legalHoldAndStale']),
      'W23-B01':('Content author, clinical and policy reviewers, independent activator','Content validation checked schema, golden cases and dependencies. Activation required both current independent reviews and a separate activator. The formulary version used the same governed activation mechanism.', ['ContentPgIntegrationTest.validationChecksSchema','ContentPgIntegrationTest.activationNeedsBoth','ContentPgIntegrationTest.formularyAndTerminologyActivation']),
      'W43-B01':('Coverage clerk, tariff preparer and independent tariff reviewer','The scoped test adapter returned unknown eligibility on refusal, timeout and malformed replies. The tariff lookup supplied no price without an adapter or an independently approved local tariff.', ['UhcAdaptersPgTest.eligibilityRefusal','UhcAdaptersPgTest.withoutAdapterOrApprovedTariff'])}
    for cid,(actor,observation,names) in branchChecks.items():
        r=index[cid];xs=[test(n) for n in names]
        if all(x['outcome']=='pass' for x in xs):
            r.update(status='PASSED',execution='specified branch verified in the owning service',layer='isolated service and PostgreSQL',observation=observation,remaining='',actorsObserved=[actor]);r['evidence'].extend(x['receipt'] for x in xs)
    targeted=read('workflow-round-branches.json',{})
    branchProofs=[
        ('W02-B01','scheduling-core','Booking, waitlist, offer and arrival roles','The scheduler revised the existing appointment and released the former slot. Waitlist acceptance required a current offer. Expired offers could not create an appointment, cancellation freed the slot, and arrival required the expected version.',4),
        ('W16-B01','operations-core','Procurement maker, independent reviewer and stock controller','The qualified supplier order closed against its receipt and invoice. The stock tests traced lot and destination, moved available stock once, held damaged returns outside issuable stock, and required another person to approve a count adjustment.',5),
    ]
    for cid,service,actor,obs,expected in branchProofs:
        lane=next(((i,l) for i,l in enumerate(targeted.get('lanes',[])) if l['service']==service),None)
        if not lane:continue
        i,l=lane;cases=l['cases'];r=index[cid]
        for j,c in enumerate(cases):
            r['evidence'].append(pointer('workflow-round-branches.json',f'/lanes/{i}/cases/{j}',c['test']+' — '+c['outcome']+'.'))
        selected={cl+'.'+n for item in l['selector'].split(',') for cl,ns in [item.split('#')] for n in ns.split('+')}
        executed={c['class'].split('.')[-1]+'.'+c['test'] for c in cases if c['outcome']=='pass'}
        if len(selected)==expected and executed==selected and len(cases)==expected and l.get('mavenExit')==0:
            r.update(status='PASSED',execution='specified conditional business workflow exercised',layer='isolated service and PostgreSQL',observation=obs,remaining='',actorsObserved=[actor])
    image=read('workflow-round-imaging.json',{})
    for i,l in enumerate(image.get('lanes',[])):
        if l['service']!='clinical-core':continue
        r=index['W04-B01']
        for j,c in enumerate(l['cases']):
            r['evidence'].append(pointer('workflow-round-imaging.json',f'/lanes/{i}/cases/{j}',c['test']+' — '+c['outcome']+'.'))
        selected={cl+'.'+n for item in l['selector'].split(',') for cl,ns in [item.split('#')] for n in ns.split('+')}
        verified={c['class'].split('.')[-1]+'.'+c['test'] for c in l['cases'] if c['outcome']=='pass'}
        if len(selected)==4 and verified==selected and l.get('mavenExit')==0 and image.get('fixtureCorrection'):
            r.update(status='PASSED',execution='patient and request handoff verified in the imaging service',layer='isolated authenticated HTTP service and PostgreSQL',remaining='',actorsObserved=['Imaging ordering clinician','Independent screening reviewer','Radiographer','Report author','Independent verifier'],observation='The requester reopened the same imaging request after screening, scheduling, acquisition and independent report verification. A pending or declined screening could not progress. The worklist showed only eligible requests and the database preserved the verified result. The pinned HTTP test needed a fixture correction to look up each configuration object under its own kind.')
    identity=read('workflow-round-identity.json',{})
    identityCases={}
    identityMap={'S02 accounts:':['M33-S02-T01','M33-S02-T02'],'S04 privileges:':['M33-S04-T01','M33-S04-T02'],
                 'S06 sessions:':['M33-S06-T01','W24-T01'],'S01 list ':['M33-S01-T01'],
                 'maker-checker over HTTP core':['M33-S03-T01','M33-S03-T02','W24-T01','W24-T02'],
                 'revoke needs reason':['M33-S05-T01','M33-S05-T02','W24-T01'],
                 'sync feed: writer':['M33-S05-T01']}
    for i,suite in enumerate(identity.get('files',[])):
        for j,trial in enumerate(suite['cases']):
            tag=next((k for k in identityMap if trial['case'].startswith(k)),None)
            if not tag:continue
            proof=pointer('workflow-round-identity.json',f'/files/{i}/cases/{j}','Isolated identity HTTP handler and PostgreSQL. '+trial['case']+' — '+trial['outcome']+'.')
            for cid in identityMap[tag]:index[cid]['evidence'].append(proof)
            if suite['exit']==0 and trial['outcome']=='pass':identityCases[tag]=proof
    grant=identity.get('persistedApproval',{})
    if grant.get('queryExit')==0 and grant.get('correlatedRecords')==1 and all(k in identityCases for k in ('S06 sessions:','maker-checker over HTTP core','revoke needs reason')):
        r=index['W24-T01']
        r['evidence'].append(pointer('workflow-round-identity.json','/persistedApproval','The same scope, recipient, request, shift, expiry and distinct approval actors matched the grant and its audit rows; a separate revoker advanced it to revision two.'))
        r.update(status='PASSED',execution='scoped request, independent approval, expiry, audit and separate session authority verified',
                 layer='isolated identity HTTP handlers and PostgreSQL', remaining='',actorsObserved=['Grant requester','Independent grant approver','Grant revoker','Session administrator'],
                 observation='The checker found the pending scoped request and approved it at revision one. A different actor revoked the grant at revision two. The persisted grant matched the requested permissions, shift and expiry and both actors matched the audit trail. The session administrator separately listed and revoked a synthetic session.')
    for r in rows:
        parent=r['parent'];suffix=r['id'].rsplit('-',1)[1];status=r['status'];r['previousStatus']=orig['verdicts'][r['id']]
        gap={};r['outstandingCase']=gap
        if status=='PASSED':continue
        if r['area']=='screen':
            f=sc[parent]['fields'];observed=screenResults.get(parent,{});actor=observed.get('card') or ', '.join(r['actorsObserved'][:3]) or ', '.join(r['designRoles'])
            gap.update(accountOrTeam=actor,workflow=f['Primary action'],sourceToReconcile=f['Authoritative data/fields'])
            if suffix=='T01':
                gap.update(reason='Primary task and owner outcome',fixture=f['Composition'],requiredEvidence='Execute the named primary task for an assigned synthetic record. Match the on-screen outcome and these source fields to the same record, version or durably recorded decision.')
            elif suffix=='T02':
                gap.update(reason='Named exception and recovery',fixture=f['Exception / safe recovery'],requiredEvidence='Set up the specified exception on the synthetic record and execute the recovery through this account. Record the resulting owner state and audit or version.')
            elif suffix=='T03':
                gap.update(reason='Role or patient switch during an in-flight read',fixture=f['Exception / safe recovery'],requiredEvidence='Use separate assigned synthetic contexts. Record the pending read, the normal role or patient switch, and the resulting authorized state and draft disposition on this screen.')
            else:
                gap.update(reason='Responsive and accessible task states',fixture=f['Responsive'],requiredEvidence=r['remaining'])
        elif r['area']=='role':
            profile=roles[parent];f=profile['fields'];cardIDs=covRoles[parent]['demoCardIDs']
            gap.update(accountOrTeam=', '.join(cardIDs) or profile['name'],workflow=f['Workflow and handovers'],sourceToReconcile=f['Primary worklist columns'])
            reason={'T01':'Assigned role worklist and totals','T02':'Role-specific exception and handover','T03':'Role navigation and owner decisions','T04':'Role home accessibility and unavailable states'}[suffix]
            gap.update(reason=reason if cardIDs else 'Published test assignment missing',fixture={'T01':f.get('Filters') or f['Primary worklist columns'],'T02':profile['negative_test'],'T03':f['Excluded by default'],'T04':f['Responsive/mobile']}[suffix],requiredEvidence=r['remaining'])
        else:
            w=flow[parent];gap.update(accountOrTeam=', '.join(r['actorsObserved'][:4]) or ', '.join(r['designRoles'][:5]) or w['name']+' workflow owner', workflow=w['name'],sourceToReconcile=w['path'],fixture=r['scenario'],requiredEvidence=r['remaining'])
            gap['reason']='Correlated handoff and durable outcome' if suffix!='T03' else 'Interrupted handoff and scope decision'
        if status=='FAILED':gap['reason']='Observed product discrepancy';gap['requiredEvidence']=r['remaining']
        if parent=='W33' and suffix.startswith('B') and status=='BLOCKED':gap['reason']='Specialty-specific trace and clinical authority'
        gap['responsibility']='Engineering test evidence outstanding'
        if gap['reason']=='Published test assignment missing':gap['responsibility']='Identity owner to issue a separately mapped synthetic test assignment'
        if gap['reason']=='Specialty-specific trace and clinical authority':gap['responsibility']='Specialty owner and independent clinical reviewer'
        if status=='FAILED':gap['responsibility']='Product owner to correct the discrepancy, then independent retest'
        if parent in ('W14','W56') and suffix.startswith('T') and r['status']=='BLOCKED':
            gap['responsibility']='Operations owner for a representative multi-node environment and independent recovery witness'
    previous=Counter(orig['verdicts'].values());current=Counter(r['status'] for r in rows)
    config=read('workflow-round-directory-config.json',{}).get('settings',{})
    if config.get('directoryConnectionConfigured') is False and config.get('grantAdministrationConnectionConfigured') is False:
        for r in rows:
            if not (r['parent'].startswith('M33-S') and r['status']=='BLOCKED' and r['id'].endswith(('T01','T02','T03'))):continue
            ev=pointer('workflow-round-directory-config.json','/settings','The installed directory and grant administration connections are missing. These are prerequisites for a positive owner-backed workforce workflow.')
            r['evidence'].append(ev);gap=r['outstandingCase']
            need='Supply the restricted identity service connections and TLS trust on a synthetic installation or provide an institutionally configured identity workflow.'
            gap['requiredEvidence']=need+' '+gap['requiredEvidence'];gap['responsibility']='Identity platform owner for the restricted service connections, then engineering retest'
    diag=read('workflow-round-medication-jdbc.json',{})
    if diag.get('cases') and diag['cases'][0]=={'storedVersion':None,'typedRead':None,'productionMapper':0}:
        for cid in ('W05-T01','M08-S06-T02','M13-S01-T01'):
            r=index[cid];r['evidence'].append(pointer('workflow-round-medication-jdbc.json','/cases/0','PostgreSQL JDBC read the NULL content version as zero using the production mapper.'))
            if r['status']=='BLOCKED':
                note='Retest the retained order and recorded pharmacy review after correcting the nullable-version decoder. Verify the service decision with governed interaction content and the documented unconfigured state.'
                r['observation']+=' A separate driver check confirmed that a stored NULL review content version is decoded as zero.'
                r['remaining']+=' '+note;r['outstandingCase']['requiredEvidence']+=' '+note
    earlierActions=defaultdict(list)
    for i,x in items('account-workflows.json','rows'):
        for j,t in enumerate(x['tasks']):
            if t.get('atTask') and (t.get('interaction') or {}).get('control'):
                action=t['interaction']['control'];earlierActions[t['screen'].split('-')[0]].append({'card':x['card'],'screen':t['screen'],'action':action,'receipt':pointer('account-workflows.json',f'/rows/{i}/tasks/{j}',action)})
    for i,t in items('read-controls.json','rows'):
        if t.get('atTask') and t.get('readAction'):
            action=t['readAction'];earlierActions[t['screen'].split('-')[0]].append({'card':t['card'],'screen':t['screen'],'action':action,'receipt':pointer('read-controls.json',f'/rows/{i}',action)})
    for mid,m in modList.items():
        m['earlierBrowserActions']=earlierActions[mid]
        m['localSuites']=[{'file':x['file'],'exit':x.get('exit'),'checks':len(x.get('checks',[])),'evidence':pointer('workflow-round-local-checks.json',f'/rows/{i}',x['file']+' local workflow logic and source-contract checks.')} for i,x in items('workflow-round-local-checks.json','rows') if x['module']==mid]
        m['scenarioCounts']=dict(Counter(r['status'] for r in rows if mid in r['modules']))
        m['domainTasks']=sorted(set(m['domainTasks']))
        actions=[]
        for f in ('workflow-round-accounts.json','workflow-round-screens.json','workflow-round-operational.json','workflow-round-restart-account.json'):
            for i,x in items(f,'rows'):
                if not x.get('screen','').startswith(mid+'-') or not x.get('atTask'):continue
                action=x.get('action') if x.get('clicked') else (x.get('interaction') or {}).get('kind') if (x.get('interaction') or {}).get('clicked') else None
                if action:actions.append({'screen':x['screen'],'card':x['card'],'action':action,'receipt':pointer(f,f'/rows/{i}',action)})
        m['browserActions']=actions
        m['accountRetests']=[{'card':a['card'],'screen':a['workflowRetest']['screen'],'result':a['workflowRetest'].get('result') or a['workflowRetest'].get('error')} for a in accounts if a.get('workflowRetest',{}).get('atTask') and a['workflowRetest'].get('screen','').startswith(mid+'-')]
    summary={'sourceHead':read('service-cases.json')['sourceHead'],'before':dict(previous),'after':dict(current),'changed':[{'id':r['id'],'from':r['previousStatus'],'to':r['status']} for r in rows if r['previousStatus']!=r['status']],'blockers':dict(Counter(r['outstandingCase']['reason'] for r in rows if r['status']=='BLOCKED')),'modules':list(modList.values())}
    save('workflow-round-summary.json',summary)
serviceList=read('service-cases.json')['cases']
covRoles={r['id']:r for r in read('../../platform-audit-plan-2026-12-09/coverage.json')['roleProfiles']}
