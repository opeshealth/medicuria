"""Publish a compact decision report with all 40 workflow groups and a pointer for every outstanding case."""
from pathlib import Path
from collections import Counter
import json,re
p=Path(__file__).resolve().parent
def load(name,default=None):
 f=p/name
 return json.loads(f.read_text(encoding='utf-8-sig')) if f.exists() else default
summary=load('workflow-round-summary.json');ledger=load('ledger.json')['scenarios'];accounts=load('accounts.json')
def count(v):return f"{v:,}"
def by(f,key):return load(f,{}).get(key,[])
def phrase(s):
 s=s.split('.',1)[-1]
 s=re.sub(r'^t\d+(?=[A-Z])','',s);s=re.sub(r'(?<=[a-z0-9])(?=[A-Z])',' ',s)
 return s[:1].upper()+s[1:]
old=summary['before'];new=summary['after'];m=summary['modules']
tested=[(mod,case) for mod in m for case in mod['cases'] if case['thisRound']]
cardRuns=by('workflow-round-accounts.json','rows');native=by('workflow-round-screens.json','rows');sizes=by('workflow-round-control-size.json','rows')
q=sum(s.get('atTask',False) and s.get('first',{}).get('zoom')==4 for s in native)
fresh=Counter(c['outcome'] for _,c in tested)
def dist():return ' · '.join(count(n)+' '+t for t,n in sorted(fresh.items()))
changed=Counter(x['to'] for x in summary['changed'] if x['from']=='BLOCKED')
accountSamples=sum(x.get('home',False) for x in cardRuns)
main=['# Account workflow retest','',f"Of the 1,518 scenarios, **{count(new.get('PASSED',0))} passed, {count(new.get('FAILED',0))} failed and {count(new.get('BLOCKED',0))} remain blocked**. Of the previous 1,490 blocked cases, {changed['PASSED']} now have complete passing evidence and {changed['FAILED']} have a demonstrated failure. Find an individual scenario or account by its ID in the [searchable report](workflow-audit.html).",'',
'## Why the previous report had 1,490 blocked cases','',
'The earlier report used one status for unmet test prerequisites, incomplete tests and missing acceptance evidence. It included 1,035 screen cases, all 244 role cases and 211 journey cases. A menu permission or a successful page load covered only part of a case. Several clinical tests also shared a missing encounter prerequisite. [Previous verdicts](pre-followup-verdicts.json)','',
'Each outstanding row now specifies the account or team, test condition, action, authoritative fields or handoff, the missing observation and its evidence links. The figures below count cases by their primary outstanding requirement. Many are engineering tests that can continue on synthetic data. [Complete scenario ledger](ledger.json)','',
'| Remaining requirement | Cases |','| --- | ---: |']
main+=[f'| {k} | {count(v)} |' for k,v in sorted(summary['blockers'].items(),key=lambda x:-x[1])]
main+=['','| Who can move the remaining tests forward | Cases |','| --- | ---: |']
main += [f'| {k} | {v:,} |' for k,v in Counter(r['outstandingCase']['responsibility'] for r in ledger if r['status']=='BLOCKED').most_common()]
roleGaps=[r for r in load('../../platform-audit-plan-2026-12-09/coverage.json')['roleProfiles'] if r['designProfile'] and not r['demoCardIDs']]
if roleGaps:
 main+=['','The published roster has no separately mapped demo card for '+', '.join(r['name'].lower()+' ('+r['id']+')' for r in roleGaps)+'. Each role owns four scenarios. An identity owner can supply a synthetic assignment, the appropriate shift or delegation, and an independent approving identity wherever that role requires one. [Design and published role mapping](../../platform-audit-plan-2026-12-09/coverage.json)']
touch=[r for r in ledger if r.get('confirmedControlMeasurements')]
if touch:
 main+=['','## What failed','',f"{len(touch)} distinct scenario IDs have a repeatedly measured undersized action. Shared components and role homes account for repeated findings across screens and accounts. Each affected scenario lists the tested card, width, button, measured hit span and required size. Other observed failures include the missing encounter filters and unavailable identity-service reads. [Browse failing scenarios](workflow-audit.html) · [Raw measurements](workflow-round-control-size.json)"]
main+=['','## Account permissions and actual workflow outcomes','',
f"All 186 published cards have a signed-in observation in the cumulative account register. In this action retest, {accountSamples} cards reached their expected home, {sum(bool(x.get('atTask')) for x in cardRuns)} reached the chosen task and {sum(bool(x.get('clicked')) for x in cardRuns)} activated an eligible read control, tab or record detail. Each account entry links to its task, receipt and 40-module matrix. An explicit application refusal and an unavailable dependency are recorded separately. A timeout leaves that action undetermined. [Per-account report](workflow-audit.html) · [New action receipts](workflow-round-accounts.json) · [Cumulative register](accounts.json)",'',
'| Observed in this account action run | Accounts |','| --- | ---: |']
main += [f"| {k} | {v} |" for k,v in Counter(x.get('result') or 'Attempt stopped at '+x.get('error','an incomplete dependency') for x in cardRuns).most_common()]
menu=load('account-followthrough.json',{})
if menu:
    earlier=set(menu['earlierActionCards'])
    added={x['card'] for x in menu['rows'] if any(t.get('clicked') for t in x['tasks'])}
    count_tasks=sum(1 for x in menu['rows'] for t in x['tasks'] if t.get('atTask'))
    main+=['',f"The three earlier read-control runs recorded a click inside an assigned task for {len(earlier)} distinct accounts. The remaining {len(menu['rows'])} were revisited through their own menus. Across {count_tasks} task openings, {len(added)} additional accounts activated a control, inspected a form or opened a linked task. In total, {len(earlier|added)} of {len(accounts)} have a recorded in-task click in these runs. The account table identifies each remaining outcome, including a service refusal or a work area with no eligible read control. Clinical approvals and persisted updates have separate receipts. [Additional account visits](account-followthrough.json) · [Account table](ACCOUNT-WORKFLOW-RESULTS.md)"]
http=Counter()
for a in accounts:
 for t in a.get('observedTaskResponses',[]):http.update(t['statuses'])
main+=['',f"During ordinary signed-in task visits, the browser recorded {http['200']:,} successful GET responses (HTTP 200), {http['403']:,} forbidden responses (HTTP 403) and {http['401']:,} authentication refusals (HTTP 401). One screen can call several services, including the shared shell. Each account entry links the counts to the originating task and sanitized operation. [Per-task browser receipts](account-workflows.json)"]
ent=load('workflow-round-entitlements.json',{})
if ent:
 er=ent['rows'];matched=sum(r['configured'] for r in er);active=sum(bool(r.get('clinicalRoster')) for r in er)
 main+=['','### Installed permissions by account','',f"{matched} of the 186 published cards matched an identity in the installed demo issuer. The inventory covers {len(ent['catalogueByAudience'])} service audiences, {sum(len(c) for c in ent['catalogueByAudience'].values())} distinct audience–capability pairs and {len(ent['clinicalCapabilityCatalogue'])} named clinical roster capabilities. {active} cards mapped to an explicit clinical roster entry. In the searchable account report, select a service and action to see whether its grant lists that capability. The service receipts show the outcomes of executed actions. [Search accounts](workflow-audit.html) · [Installed entitlement inventory](workflow-round-entitlements.json)",'']
 for group in ent['sharedSyntheticIdentities']:main+=[f"The cards **{', '.join(group)}** map to the same synthetic staff identity. Treat decisions between these cards as decisions by the same person. Use a distinct staff identity for the second approval. The other published cards had separate synthetic identities in this snapshot. [Installed identity comparison](workflow-round-entitlements.json)"]
 pairs=ent.get('separationOfDuties',{}).get('pairs',[])
 if pairs:
  main+=['',f"The repository lists {len(pairs)} permission pairs for separate duties. Each pair has at least two distinct candidate demo identities across its two sides. One installed grant contains both members of a listed pair. The stores approver has `m22:adjust` and `m22:approve`. In the implemented stock adjustment workflow, requesting an adjustment requires `m22:count` and deciding requires `m22:adjust`. The stores card has the request capability and the stores approver lacks it. The independent-review database test passed. Reconcile the catalogue rule with the business operations it is intended to separate. [Configured pairs](workflow-round-entitlements.json) · [Stock workflow](../../../../../services/operations-core/src/main/java/org/medicuria/operations/StockControlService.java) · [Independent database decisions](service-cases.json)"]
main+=['','## Security and independent approval','',
'In the disposable fixture, the directive maker created a scoped directive (HTTP 201), the checker verified it (HTTP 200), and the activator made it active (HTTP 200). Each used a fresh browser session and the normal authenticated application service. The earlier billing test also recorded a cashier’s self-approval refusal, a different supervisor’s approval and settlement of that same refund. [Consent handoff](workflow-round-handoffs.json) · [Refund approval and settlement](../evidence/refund-db.json)','',
'## Clinical handoff','']
handoff=by('workflow-round-scoped-patient.json','results')
if any(h.get('onWorklist') and h.get('databaseMatch') for h in handoff):
 main+=['The ward clerk selected the published roster-assigned patient after consent activation. The create-visit button returned HTTP 200. The same encounter appeared in the clerk’s worklist and PostgreSQL. Earlier attempts used an unverified subject or stopped at an obsolete selector. [Ward clerk receipt](workflow-round-scoped-patient.json)','']
latest=next((p/f for f in ['workflow-round-final-clinical.json','workflow-round-clinical-receipts.json','workflow-round-clinical-confirmation.json','workflow-round-clinical.json'] if (p/f).exists()),None)
if latest:
 main+=['| Next step | Result | Owner observation |','| --- | --- | --- |']
 for h in load(latest.name)['results']:
  obs=h.get('lastRead',{});obj=' · '.join(str(x) for x in (obs.get('resource'),obs.get('status'),obs.get('code'),h.get('worklistState'),h.get('stage'),h.get('reason')) if x is not None) or 'See command and readback assertions'
  result=h['result']
  if h['key'].startswith('M06 doctor records') and result=='INCOMPLETE' and any(x.get('visibleReceipt') and x.get('sameContext') for x in by('workflow-round-readback.json','results')):
   result='Capture and subsequent readback passed';obj='Capture returned HTTP 200. A fresh session reopened the saved value, unit, time and state.'
  main.append(f"| {h['key']} | {result} | {obj} |")
 main+=['',f'[Clinical browser and service receipts]({latest.name})','']
decisions=by('workflow-round-decisions.json','results')
if decisions:
 main+=['','### Independent admission and the same encounter','', '| Account and action | Result | Owner decision |','| --- | --- | --- |']
 for h in decisions:
  commands=', '.join(v['operation']+' HTTP '+str(v['status'])+' at revision '+str(v['expectedRevision']) for v in h.get('steps',[]))
  if h['key'].startswith('M04 worklist filter') and h.get('assignedRow'):
   main.append('| Doctor filters the populated encounter worklist (M04-S01-T01) | '+next(r['status'] for r in ledger if r['id']=='M04-S01-T01')+' | Both inspections found the assigned visit and seven status tabs. Neither inspection found a date, assigned-clinician or visit-type filter. |')
  else:main.append('| '+h['key']+' | '+h['result']+' | '+(commands or h.get('reason') or 'See owner decision')+' |')
 main+=['','[Independent account and version receipts](workflow-round-decisions.json)','']
main+=['## Screen and role-home checks','',
f"Chrome measured {q} intended task routes at verified native 400% zoom in this run. The earlier bilingual checks cover six CSS widths. The control-size check measured ordinary enabled text buttons in the task work area at desktop and mobile widths. It repeated each suspected discrepancy and sampled the hit area around the centre. The standard is 44 CSS px on desktop and 48 on mobile or at the bedside, from design v2.2 DEC-03. {sum(any(z.get('confirmed') for z in row.get('measurements',[])) for row in sizes)} measured screens or account homes had a repeatable undersized button. The ledger includes the viewport, button position and measured span. [Zoom receipts](workflow-round-screens.json) · [Control dimensions](workflow-round-control-size.json) · [Triage role checks](workflow-round-triage.json) · [Design standard](../../../../specifications/medicuria-2026-12-05/baseline-v2.2/MEDICURIA_FABLE_Master_UIUX_Design_v2.2.md)",'',
'## Workflow evidence in all 40 modules','',
f"The module index contains {sum(len(v['cases']) for v in m)} named business and permission checks. Fresh PostgreSQL-backed receipts cover {len(set(x['id'] for x,_ in tested))} modules and {len(tested)} named checks ({dist()}). The other evidence, where present, is explicitly dated in the previous run. Case names describe the assertion exercised. Check the outcome beside each assertion before relying on it. [Module and evidence index](workflow-round-summary.json) · [Fresh database runs](workflow-round-db.json)",'',
'Some design scenarios span several modules. Each module below includes all scenarios that name it. The 1,518-case ledger counts each scenario once.','','| Module | Business or access checks | Fresh / selected | Design cases passed / failed / blocked | Task screens at native 400% | Installed browser actions, retest / earlier |','| --- | --- | ---: | ---: | ---: | ---: |']
for v in m:
 cs=v['cases'];text='<br>'.join(phrase(c['test'])+' ('+c['outcome']+(', rerun' if c['thisRound'] else ', earlier receipt')+')' for c in cs)
 outcomes=' / '.join(str(v['scenarioCounts'].get(k,0)) for k in ('PASSED','FAILED','BLOCKED'))
 main.append(f"| {v['id']} {v['name']} | {text} | {sum(c['thisRound'] for c in cs)} / {len(cs)} | {outcomes} | {len(v['domainTasks'])} | {len(v.get('browserActions',[]))} / {len(v.get('earlierBrowserActions',[]))} |")
extra=[(name,label) for name,label in [('workflow-round-recovered-xml.json','Recovered database test output'),('workflow-round-retry.json','Database tests resumed after the restart')] if (p/name).exists()]
if extra:main+=['',' · '.join(f'[{label}]({name})' for name,label in extra)]
if (p/'workflow-round-branches.json').exists():
 main+=['','Two additional service runs cover scheduling exceptions and the supplier-to-stock handoff. The ledger links each assertion to its scenario. [Waitlist, cancellation, stock custody and reconciliation receipts](workflow-round-branches.json)']
if (p/'workflow-round-imaging.json').exists():
 imaging=load('workflow-round-imaging.json');vals=[c for lane in imaging['lanes'] for c in lane['cases']]
 main+=['','### Imaging request and independent screening','',f"The original HTTP workflow stopped when it requested the screening protocol and expected the report template’s nested content. The disposable fixture now checks the active screening questions on the protocol and the nested content on the active report template. It retains the remaining workflow assertions. The follow-up recorded {sum(c['outcome']=='pass' for c in vals)} passed, {sum(c['outcome'] in ('failure','error') for c in vals)} failed and {sum(c['outcome']=='skipped' for c in vals)} skipped. The receipt includes the original and revised fixture hashes. [Imaging follow-up](workflow-round-imaging.json) · [Original canonical test](../evidence/canonical-services.json)"]
if load('workflow-round-medication-jdbc.json',{}).get('cases'):
 main+=['','### Prescription handoff to pharmacy','',
 'The medication integration fixture records a pharmacy review before requesting release. With no interaction-content version installed, that review stores a NULL version. The production row decoder checks whether the JDBC value was null after reading the non-null status column. A two-row PostgreSQL 18.6 test using the clinical test driver confirmed that it decodes NULL as zero and decodes version 7 correctly. Comparing the decoded zero with the absent version can keep a reviewed order at the interaction-review gate. The full prescribing-to-dispensing journey remains unverified. The medication owner should correct the nullable read and rerun the normal review, release and independent handover cases. [Driver comparison](workflow-round-medication-jdbc.json) · [Review decoder](../../../../../services/clinical-core/src/main/java/org/medicuria/medication/MedicationInteractions.java) · [Prior connected release outcomes](../evidence/pharmacy-peer.json)']
if (p/'workflow-round-operational.json').exists():
 main+=['','### Operational account workflows','','| Account | Screen | Offered action | Observed result | Service GET responses during the action |','| --- | --- | --- | --- | --- |']
 for x in by('workflow-round-operational.json','rows'):
  reads=', '.join(sorted(set(str(y['status']) for y in x['reads'] if y.get('phase')=='use an offered read control'))) or 'No owner response observed'
  main.append(f"| {x['card']} | {x['screen']} | {x.get('action') or x['task']} | {x.get('result') or x.get('error','Incomplete')} | {reads} |")
 if any(r['id']=='M33-S01-T01' and r['execution']=='assigned directory repeatedly unavailable' for r in ledger):
  main+=['','The access approver could sign in and open the workforce directory address. On two sessions, the identity-service requests returned HTTP 503. The account table and search field were absent on the follow-up. This is a failed directory workflow on the installed demo. [Directory case](workflow-audit.html#case=M33-S01-T01)']
  if (p/'workflow-round-directory-config.json').exists():main+=['','The web service has its identity audience configured. Its directory and grant-administration database connections are absent. The identity owner needs to provide the restricted connections and TLS trust before retrying directory reads and grant approvals. [Installed configuration presence checks](workflow-round-directory-config.json)']
 for x in by('workflow-round-operational.json','rows'):
  if x.get('aggregateReads'):
   a=x['aggregateReads'];main+=['',f"The statistician requested {len(a)} aggregate reporting areas. {sum(e['status']==200 and e['matchedArea'] and e['returnedRows'] for e in a)} returned an HTTP 200 response with the requested area and a results array. The receipt stores response shape and status only."]
 main+=['','[Signed-in operational receipts](workflow-round-operational.json)']
local=by('workflow-round-local-checks.json','rows')
if local:
 cc=Counter(a['result'] for suite in local for a in suite.get('checks',[]))
 main+=['','## Application logic and projection checks','',f"{len(local)} local suites covered {len({x['module'] for x in local})} modules on the pinned source. They recorded {cc['passed']} passing, {cc['failed']} failing and {cc['skipped']} skipped named checks. These include UI state functions, fixture-backed adapter calls and source-contract assertions. The module index lists each suite and its scope. [Local receipts](workflow-round-local-checks.json)"]
if (p/'workflow-round-cleanup.json').exists():
 cl=load('workflow-round-cleanup.json')
 main+=['','## Disposable test resources','',f"The private clinical stack was removed after the ward, privacy, notes and observation runs. Verification returned {cl['containers']} containers, {cl['volumes']} volumes and {cl['networks']} networks for its project. [Cleanup verification](workflow-round-cleanup.json)"]
if (p/'workflow-round-environment.json').exists():
 main+=['','## Demo interruption and recovery','',
 'The public login timed out after 12 seconds. Both Docker API contexts also timed out. The audit stopped its concurrent browser runs. A later check returned HTTP 200 and Docker reported its engine version. These are availability observations on the test host. [Timestamped checks](workflow-round-environment.json)']
 if (p/'workflow-round-restart.json').exists():
  rr=load('workflow-round-restart.json');after=rr.get('servicesAfter',[]);login=rr.get('demoLogin',{});signed=by('workflow-round-restart-account.json','rows')
  desc=f"The requested Docker Desktop restart returned exit {rr.get('restartExit','pending')}."
  if after:desc+=f" Of {len(after)} previously running demo containers, {sum(s['state']=='running' for s in after)} were running at inspection and {sum(s['health']=='healthy' for s in after)} reported healthy."
  if login:desc+=f" The public login returned HTTP {login['status']}."
  if any(x.get('home') and x.get('atTask') and x.get('clicked') for x in signed):desc+=' A new doctor session opened the encounter worklist and exercised an offered control. [Signed-in recovery check](workflow-round-restart-account.json)'
  main+=['',desc+' [Engine and container receipt](workflow-round-restart.json)']
if (p/'workflow-round-readback.json').exists():
 h=load('workflow-round-readback.json')['results'][0]
 if h.get('visibleReceipt') and h.get('sameContext'):main+=['','On a fresh physician session, selecting the measurement in the recorded-values table returned HTTP 200 and showed the same value, unit, timestamp and status. [Observation readback](workflow-round-readback.json)']
close=load('workflow-round-closeout.json',{})
if close:
 main+=['','## Source and demo at handoff','',f"The local checkout was `{close['checkout']}`. GitHub main was `{close['githubMain']}` at the final check. The service tests used `{summary['sourceHead']}`. All {close['originalContainersRunning']} previously running demo containers were running at handoff. The login page returned HTTP {close['loginStatus']}. [Source and runtime receipt](workflow-round-closeout.json)"]
identity=load('workflow-round-identity.json',{})
if identity:
    suites=identity.get('files',[])
    cases=[c for s in suites for c in s['cases'] if not c['case'].startswith('setup:')]
    passed=sum(c['outcome']=='pass' for c in cases)
    main+=['','## Workforce accounts and permission changes on PostgreSQL','',
           f"The repository’s two synthetic identity fixtures exercised {len(cases)} selected business tests. {passed} passed. They cover account submission and verification by separate people, clinical privilege decisions, session revocation, audit history, grant approval, revocation and synchronization. The HTTP handlers received fixture identities and wrote to PostgreSQL 18.6. The installed demo directory still returned HTTP 503. [Exact test cases and results](workflow-round-identity.json)"]
    if identity.get('persistedApproval',{}).get('correlatedRecords')==1:
        main+=['','The grant requester and approver were different people. Approval returned revision one. A database check matched the request, clinical facility, permissions, shift, expiry and both audit actors. A third actor revoked the same grant at revision two. A separate session administrator revoked a synthetic session. [Access administration journey](workflow-audit.html#case=W24-T01)']
main+=['','## Acceptance limits','',
'The audit retains the original scenario contract and distinguishes the installed demo, isolated PostgreSQL services and browser components with simulated replies. Hospital role assignments and independent clinical, privacy and operations approvals still need their accountable reviewers. Throughput for 5,000 patients per day, 500 simultaneously signed-in staff and 3,000 physical visitors per day remains unverified under production-equivalent load. A routine browser or database result cannot provide that measurement. [Platform report and recovery evidence](../README.md)']
appendix=['# Workflow results by published account','',
 'Select a card to open its evidence, configured permissions, service refusals and coverage across all 40 modules. A successful GET can belong to one service on a screen. A refusal count is the number of observed HTTP 401 or 403 responses during normal task navigation. An account with zero observed refusals can still have withheld permissions. [Scenario report](WORKFLOW-RETEST.md)','',
 '| Published account | Profile | Actual task in the action retest | Observed result | HTTP 200 reads during cumulative visits | HTTP 401 / 403 during cumulative visits |',
 '| --- | --- | --- | --- | ---: | ---: |']
for a in sorted(accounts,key=lambda a:a['card']):
 h=Counter()
 for t in a.get('observedTaskResponses',[]):h.update(t['statuses'])
 w=a.get('workflowRetest',{});result=w.get('result') or w.get('error','No action receipt');screen=w.get('screen','No task reached')
 action=w.get('action')
 if action and action.lower() not in result.lower():result=action+' · '+result
 follow=a.get('menuRetest')
 if follow:
  visits=follow['tasks']
  chosen=next((t for t in visits if t['clicked']),None)
  if chosen: result+=' · Later menu visit at '+chosen['id']+' — '+(chosen['action'] or '')+' ('+chosen['outcome']+').'
  elif visits: result+=' · Later menu visit — '+', '.join(t['id']+' ('+t['outcome']+')' for t in visits)+'.'
  else: result+=' · Later menu visit had no registered task link.'
 appendix.append(f"| [{a['name']} (`{a['card']}`)](workflow-audit.html#card={a['card']}) | {a['profile']} | {screen} | {result} | {h['200']} | {h['401']} / {h['403']} |")
if ent.get('seedPersonasWithoutPublishedCard'):
 appendix+=['','## Seed personas without a published card','',f"The source contains {len(ent['seedPersonasWithoutPublishedCard'])} additional fixture personas with no dedicated card. The installed issuer contains {ent['installedPersonaKeys']} persona keys overall. The following entries show the mounted grant configuration. An end-user workflow needs a supported sign-in entry and an assigned duty. [Grant inventory](workflow-round-entitlements.json)",'','| Fixture persona | Present in issuer | Configured service audiences | Published cards sharing its identity |','| --- | --- | --- | --- |']
 for x in ent['seedPersonasWithoutPublishedCard']:
  appendix.append(f"| {x['persona']} | {'Yes' if x['configured'] else 'No'} | {', '.join(x.get('audiences',{})) or 'None observed'} | {', '.join(x.get('publishedCardsSharingIdentity',[])) or 'None observed'} |")
(p/'ACCOUNT-WORKFLOW-RESULTS.md').write_text('\n'.join(appendix)+'\n',encoding='utf8')
main.insert(main.index('## Security and independent approval'),'[All 186 account results in one table](ACCOUNT-WORKFLOW-RESULTS.md)\n')
(p/'WORKFLOW-RETEST.md').write_text('\n'.join(main)+'\n',encoding='utf8')
