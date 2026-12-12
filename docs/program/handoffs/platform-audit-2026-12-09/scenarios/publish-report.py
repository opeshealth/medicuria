"""Render the scenario and account audit as a searchable local report. Requires a reconciled ledger."""
import collections
import html
import json
from pathlib import Path
folder=Path(__file__).resolve().parent
def read(path):return json.loads(path.read_text(encoding='utf-8-sig'))
ledger=read(folder/'ledger.json'); rows=ledger['scenarios']; accounts=read(folder/'accounts.json')
inventory=read(folder.parent.parent/'platform-audit-plan-2026-12-09/coverage.json')
modules={x['id']:x['name'] for x in inventory['modules']}
roles={x['id']:x['name'] for x in inventory['roleProfiles']}
def safe(obj):return json.dumps(obj,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
def load_or(name,fallback):return read(folder/name) if (folder/name).exists() else fallback
tested=load_or('account-workflows.json',{'rows':[]})['rows']; grant=collections.Counter();task_n=0; task_modules=set();refresh=0;decisions=collections.Counter()
for a in tested:
    for v in a.get('presentationRights',{}).values():
        if isinstance(v,dict):
            for k in ('granted','withheld','unknown'):grant[k]+=len(v.get(k,[]))
    for t in a.get('tasks',[]):
        task_n+=1;task_modules.add(t['module']);refresh+=bool(t.get('interaction'))
        for k in set(t.get('reads',{}))|set(t.get('interaction',{}).get('responses',{})):
            decisions[k.rsplit(' ',1)[-1]]+=1
counts=collections.Counter(r['status'] for r in rows)
pairCounts=collections.Counter(v['accessEvidence'] for a in accounts for v in a['moduleCoverage'].values())
sg=load_or('session-boundary.json',{'rows':[]}); layouts=load_or('screen-layout.json',{'rows':[]})['rows'];pr=load_or('primary-controls.json',{'rows':[]})['rows']
fullWidths=sum(len(r.get('measurements',[]))==6 for r in layouts);signed=sum(a.get('signIn')=='expected-home' for a in tested); explicit=sum(bool(a.get('presentationRights')) for a in tested)
layout_targets=sum(bool(r.get('expectedAddress')) and len(r.get('measurements',[]))==6 for r in layouts)
read_controls=load_or('read-controls.json',{'rows':[]})['rows']
roleCount=len(set(a['profile'] for a in tested if a.get('signIn')=='expected-home'))
priority={'M33-S07-T01':0,'G-S06-T02':1,'M24-S04-T04':2,'G-S12-T01':3}
affected=sorted((r for r in rows if r['status']=='FAILED'),key=lambda r:(priority.get(r['id'],4),r['id']))
def ctext(rs):
    c=collections.Counter(r['status'] for r in rs)
    return f"{c['PASSED']} passed, {c['FAILED']} failed, {c['BLOCKED']} blocked"
meta={'modules':modules,'roles':roles,'totals':dict(counts),'signed':signed,'taskCount':task_n,'roleCount':roleCount}
entitlements=load_or('workflow-round-entitlements.json',{})
meta['issuerActions']=entitlements.get('catalogueByAudience',{})
meta['rosterActions']=entitlements.get('clinicalCapabilityCatalogue',[])
css="""*{box-sizing:border-box}body{font:16px/1.5 'Inter','Segoe UI',sans-serif;color:#142b35;background:#f4f7f7;margin:0}header,main{max-width:1480px;margin:auto;padding:22px clamp(12px,3.5vw,58px)}header{border-bottom:1px solid #c5d4d7}h1{font:500 clamp(28px,3.3vw,49px)/1.1 Georgia,serif;margin:5px 0 15px;color:#173c4b}h2{font-size:22px}p{max-width:100ch}button,input,select{font:inherit}button,select,input{padding:.48rem .7rem;border:1px solid #6d8990;border-radius:4px;background:white;color:#173c4b}button{cursor:pointer}button[aria-pressed=true]{background:#154553;color:white}nav,.filters{display:flex;gap:.55rem;flex-wrap:wrap;margin:.8rem 0}label{display:grid;gap:.25rem;font-size:.9rem}a{color:#005769;text-underline-offset:3px;overflow-wrap:anywhere}strong{font-weight:650}.record{background:#fff;border:1px solid #cbd8da;border-radius:4px;margin:.42rem 0;padding:.1rem .8rem}.record>summary{display:grid;grid-template-columns:6.2rem 9rem 1fr;align-items:baseline;gap:.5rem;cursor:pointer;padding:.53rem 0}.record>summary:hover,.record>summary:focus-visible{background:#eef5f4}.record[open]{border-color:#69858c}.inner{padding:.25rem .5rem 1rem;border-top:1px solid #d8e4e3}.tag{font-weight:700;font-size:.82rem}.PASSED{color:#165d39}.BLOCKED{color:#72500e}.FAILED{color:#982634}.muted{color:#475f68}.small{font-size:.9rem}.pagination{display:flex;gap:1rem;align-items:center;margin:1rem 0}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f1f6f5;padding:.7rem;font-size:.83rem}code{overflow-wrap:anywhere}.sr{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}@media(max-width:680px){.record>summary{grid-template-columns:6rem 1fr}.record>summary>span:last-child{grid-column:1/-1}input,select{max-width:94vw}}"""
page="""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Medicuria workflow audit</title><style>CSS</style>
<header><h1>Medicuria workflow and access audit</h1><p id="top"></p><p class="small">Select a scenario to see its expected outcome, observed behavior, evidence and outstanding test. Service-level results identify the test fixture. An unverified permission or unavailable service remains unknown.</p>
<nav aria-label="Report sections"><button id="scen" aria-pressed="true">Scenarios</button><button id="acct" aria-pressed="false">Accounts</button><a href="README.md">Audit summary</a></nav></header>
<main><div class="filters"><label>Search<input id="search" type="search" placeholder="Scenario ID, role or action"></label><label id="statuslabel">Result<select id="status"><option value="">All outcomes</option><option>PASSED</option><option>FAILED</option><option>BLOCKED</option></select></label><label>Module<select id="module"><option value="">All modules</option></select></label><label>Role<select id="role"><option value="">All role profiles</option></select></label><label id="arealabel">Scenario type<select id="area"><option value="">All types</option><option>screen</option><option>role</option><option>workflow</option></select></label></div>
<div id="count" role="status"></div><div id="records"></div><div class="pagination"><button id="back">Previous</button><span id="pager"></span><button id="next">Next</button></div></main>
<script id="payload" type="application/json">DATA</script><script>
const {rows,accounts,meta}=JSON.parse(document.getElementById('payload').textContent);const $=id=>document.getElementById(id);
const node=(kind,txt,cls)=>{const n=document.createElement(kind);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n};
const option=(id,value,label)=>$(id).add(new Option(label,value));Object.entries(meta.modules).forEach(([id,n])=>option('module',id,id+' · '+n));option('module','SHARED','Shared workspace');Object.entries(meta.roles).forEach(([id,n])=>option('role',id,id+' · '+n));
$('top').textContent=rows.length.toLocaleString()+' design scenarios · '+meta.totals.PASSED+' passed · '+meta.totals.FAILED+' failed · '+meta.totals.BLOCKED+' blocked · '+accounts.length+' published account cards.';
let mode='scen',pg=0;const size=35;
function paragraph(box,label,txt){if(!txt)return;const p=node('p');p.append(node('strong',label+' '),document.createTextNode(txt));box.append(p);}
function evidence(box,arr){if(!arr?.length)return;const details=node('details');details.append(node('summary','Evidence ('+arr.length+')'));const ul=node('ul');
 for(const e of arr){const li=node('li');const a=node('a',e.file);a.href=e.file;const code=node('code',e.pointer);li.append(a,' ',code,' — '+e.observation);if(e.receiptFile){const direct=node('a','Execution receipt');direct.href=e.receiptFile;li.append(' · ',direct,' ',node('code',e.receiptPointer));}if(e.sourceURL){const source=node('a','Test source on GitHub');source.href=e.sourceURL;li.append(' · ',source);}ul.append(li);}details.append(ul);box.append(details);}
function record(r){const is=mode==='scen',item=node('details',null,'record');const sum=node('summary');sum.append(node('span',is?r.status:r.session,'tag '+(is?r.status:'')),node('strong',is?r.id:r.card),node('span',is?r.name+' · '+r.scenario:r.name+' · '+(meta.roles[r.profile]||r.profile)));item.append(sum);
 if(!is&&$('module').value){const v=r.moduleCoverage[$('module').value];if(v)sum.lastChild.append(' · '+v.accessEvidence+' · '+v.capabilityAnswers.granted+' granted, '+v.capabilityAnswers.withheld+' withheld, '+v.capabilityAnswers.unknown+' unknown');}
 item.addEventListener('toggle',()=>{if(!item.open||item.children.length>1)return;const box=node('div',null,'inner');item.append(box);
 if(is){paragraph(box,'Expected.',r.expected);paragraph(box,'Observed.',r.observation);paragraph(box,'Outstanding.',r.remaining);paragraph(box,'Evidence level.',r.layer||r.execution);
 paragraph(box,'Actors observed.',r.actorsObserved.join(', '));paragraph(box,'Design role candidates.',r.designRoles.join(', '));paragraph(box,'Modules.',r.modules.join(', '));
 if(r.confirmedControlMeasurements?.length){const d=node('details');d.append(node('summary','Confirmed control measurements ('+r.confirmedControlMeasurements.length+')'));for(const m of r.confirmedControlMeasurements){paragraph(d,m.card+' at '+m.width+' CSS px.', 'Button '+m.control+' had a '+m.axis+' hit span of '+m.hitSpan+' px. The design requires '+m.required+' px.');evidence(d,[m.receipt]);}box.append(d);}
 if(r.outstandingCase?.reason){const g=r.outstandingCase;paragraph(box,'Reason outstanding.',g.reason);paragraph(box,'Next owner.',g.responsibility);paragraph(box,'Account or team.',g.accountOrTeam);paragraph(box,'Prepare.',g.fixture);paragraph(box,'Run.',g.workflow);paragraph(box,'Reconcile against.',g.sourceToReconcile);paragraph(box,'Evidence needed.',g.requiredEvidence);}paragraph(box,'Design source.',r.designPointer);evidence(box,r.evidence);}
 else{paragraph(box,'Intended work.',r.workflow);paragraph(box,'Design restrictions.',r.designExclusions);
 if(r.observedTaskResponses?.length){
  const d=node('details');d.append(node('summary','Server responses observed during assigned tasks'));box.append(d);
  paragraph(d,'Interpretation.', 'HTTP 401 and 403 count individual refused requests. A task can load several services, including the shared shell.');
  for(const t of r.observedTaskResponses){const line=node('details');line.append(node('summary',t.screen+' · '+Object.entries(t.statuses).map(([k,v])=>'HTTP '+k+' × '+v).join(', ')));evidence(line,[t.receipt]);d.append(line);}
 }
 if(r.installedGrantDefinition){
  const g=r.installedGrantDefinition,d=node('details');d.append(node('summary','Look up a configured permission'));box.append(d);
  d.addEventListener('toggle',()=>{if(!d.open||d.dataset.built)return;d.dataset.built='true';
   paragraph(d,'Issuer audiences.',Object.keys(g.audiences||{}).join(', '));
   if(g.sameSyntheticIdentity?.length>1)paragraph(d,'Cards using this same synthetic identity.',g.sameSyntheticIdentity.join(', '));
   const source=node('select'),cap=node('select'),result=node('p');source.setAttribute('aria-label','Permission source');cap.setAttribute('aria-label','Capability');result.setAttribute('aria-live','polite');
   d.append(source,cap,result);
   for(const id of ['Clinical roster',...Object.keys(meta.issuerActions)]){const o=node('option',id);o.value=id;source.append(o);}
   const explain=()=>{const id=source.value,act=cap.value,roster=id==='Clinical roster';
    if(roster){const rules=g.clinicalRoster||[];result.textContent=!rules.length?'No clinical roster entry for this synthetic identity.':rules.some(t=>t.capabilities.includes(act)&&t.facilityActive&&t.shiftActive&&!t.revoked)?'Listed in an active clinical roster grant.':'Absent from this identity’s active clinical roster grants.';}
    else{const a=g.audiences||{};result.textContent=!Object.hasOwn(a,id)?'This issuer has no exchange grant for this account and service.':(a[id]||[]).includes(act)?'Listed in this service audience grant.':'The account has a service audience grant. This capability is absent from it.';}
   };
   const select=()=>{cap.replaceChildren();for(const action of (source.value==='Clinical roster'?meta.rosterActions:meta.issuerActions[source.value]))cap.append(node('option',action));explain();};
   source.onchange=select;cap.onchange=explain;select();paragraph(d,'Workflow decision.', 'Record assignment, current state, service-side permissions and independent approval can still affect the outcome.');evidence(d,[g.evidence]);
  });
 }
 if(r.workflowRetest){const w=r.workflowRetest;paragraph(box,'Assigned task.',[w.screen,w.action,w.result||w.error].filter(Boolean).join(' · '));evidence(box,[w.evidence]);}
 if(r.menuRetest){for(const t of r.menuRetest.tasks){paragraph(box,'Additional menu visit.',[t.id,t.action,t.outcome].filter(Boolean).join(' · '));evidence(box,[t.evidence]);}evidence(box,[r.menuRetest.evidence]);}
 if(r.handoffs?.length)for(const h of r.handoffs){paragraph(box,'Signed-in handoff.',h.result);evidence(box,[h.evidence]);}if(r.homeControlSize)evidence(box,[r.homeControlSize]);const matrix=node('details');matrix.append(node('summary','Access evidence across all 40 modules'));
 const matrixTable=node('table'),thead=node('tr');for(const h of ['Module','Evidence','Screens reached','Granted / withheld / unknown'])thead.append(node('th',h));matrixTable.append(thead);
 for(const [mid,v] of Object.entries(r.moduleCoverage)){const tr=node('tr');for(const cell of [mid+' '+meta.modules[mid],v.accessEvidence,v.reachedScreens.join(', ')||'—',[v.capabilityAnswers.granted,v.capabilityAnswers.withheld,v.capabilityAnswers.unknown].join(' / ')])tr.append(node('td',cell));matrixTable.append(tr);}matrix.append(matrixTable);box.append(matrix);
 for(const w of r.privateActions||[]){const de=node('details');de.append(node('summary','Disposable workflow · '+w.task),node('pre',JSON.stringify(w.observed,null,2)));if(w.blocker)paragraph(de,'Outstanding.',w.blocker);evidence(de,[w.evidence]);box.append(de);}
 if(r.programmeTasks){const de=node('details');de.append(node('summary','Programme workflow'),node('pre',JSON.stringify(r.programmeTasks,null,2)));evidence(de,[r.programmeEvidence]);box.append(de);}
 if(r.screenChecks?.length){const de=node('details');de.append(node('summary','Screen-specific controls · '+r.screenChecks.length));for(const s of r.screenChecks){const group=node('details');group.append(node('summary',s.screen+' · '+s.primary),node('p','Exact primary label: '+s.exactLabel));if(s.readAction)group.append(node('p','Read control: '+s.readAction),node('pre',JSON.stringify(s.responses,null,2)));evidence(group,[s.evidence,s.readEvidence].filter(Boolean));de.append(group);}box.append(de);}
 paragraph(box,'Independent owner-service evidence.',r.ownerDutyEvidence);const group=r.capabilities||{};for(const [svc,v] of Object.entries(group)){if(!v||typeof v!=='object')continue;
 const d=node('details');d.append(node('summary',svc+' action permissions · '+v.granted.length+' granted, '+v.withheld.length+' withheld, '+v.unknown.length+' unknown'));paragraph(d,'Granted.',v.granted.join(', ')||'None returned');paragraph(d,'Withheld.',v.withheld.join(', ')||'None returned');paragraph(d,'Unknown.',v.unknown.join(', ')||'None');box.append(d);}
 for(const decision of ['request refused','read returned','sign-in required','dependency unavailable']){
 const outcomes=(r.observedAccess||[]).filter(v=>v.decision===decision);if(!outcomes.length)continue;
 const detail=node('details');detail.append(node('summary',decision[0].toUpperCase()+decision.slice(1)+' · '+outcomes.length+' observations'));const list=node('ul');for(const hit of outcomes){list.append(node('li',hit.task+' · '+hit.phase+' · '+hit.request));}detail.append(list);box.append(detail);}
 paragraph(box,'Task visits.',String(r.tasks.length));for(const t of r.tasks){let d=node('details');d.append(node('summary',t.screen+' · '+(t.blocker||t.interaction?.control||t.entry||'task')),node('pre',JSON.stringify(t,null,2)));box.append(d);}evidence(box,[r.grantEvidence,r.taskEvidence,...r.ownerCases].filter(Boolean));}
 });return item;}
function run(){const q=$('search').value.trim().toLowerCase(),mod=$('module').value,role=$('role').value,status=$('status').value,area=$('area').value;
 const list=mode==='scen'?rows.filter(r=>(!status||r.status===status)&&(!mod||r.modules.includes(mod))&&(!role||r.designRoles.includes(role)||r.parent===role)&&(!area||r.area===area)&&(!q||[r.id,r.name,r.scenario,r.expected,r.observation,r.outstandingCase?.reason,r.outstandingCase?.accountOrTeam,...r.actorsObserved].join(' ').toLowerCase().includes(q))):accounts.filter(r=>(!role||r.profile===role)&&(!mod||r.moduleCoverage[mod]||r.tasks.some(t=>t.module===mod))&&(!q||[r.card,r.name,r.persona,r.profile,r.workflow||''].join(' ').toLowerCase().includes(q)));
 const exact=mode==='scen'?list.find(r=>r.id.toLowerCase()===q):null;const shown=exact?[exact]:list;
 const pages=Math.max(1,Math.ceil(shown.length/size));pg=Math.min(pg,pages-1);$('records').replaceChildren(...shown.slice(pg*size,(pg+1)*size).map(record));$('count').textContent=shown.length.toLocaleString()+' matching '+(mode==='scen'?'scenarios':'accounts');$('pager').textContent='Page '+(pg+1)+' of '+pages;$('back').disabled=pg===0;$('next').disabled=pg>=pages-1;}
for(const id of ['search','module','role','status','area'])$(id).addEventListener('input',()=>{pg=0;run()});for(const m of ['scen','acct'])$(m).onclick=()=>{mode=m;pg=0;for(const n of ['scen','acct'])$(n).setAttribute('aria-pressed',String(n===m));$('statuslabel').hidden=$('arealabel').hidden=m!=='scen';run()};$('back').onclick=()=>{pg--;run()};$('next').onclick=()=>{pg++;run()};run();
function openLinkedRecord(){
 const params=new URLSearchParams(location.hash.slice(1)),card=params.get('card'),id=params.get('case');
 const valid=card?accounts.some(a=>a.card===card):id&&rows.some(r=>r.id===id);if(!valid)return;
 $(card?'acct':'scen').click();$('search').value=card||id;pg=0;run();
 const result=document.querySelector('.record');if(result)result.open=true;
}
openLinkedRecord();window.addEventListener('hashchange',openLinkedRecord);
</script></html>"""
(folder/'workflow-audit.build').write_text(page.replace('CSS',css+'[hidden]{display:none!important}table{width:100%;border-collapse:collapse;font-size:.85rem}th,td{text-align:left;padding:.35rem;border-bottom:1px solid #d8e4e3}td{overflow-wrap:anywhere}',1).replace('DATA',safe({'rows':rows,'accounts':accounts,'meta':meta}),1),encoding='utf8')
import os,time
for attempt in range(8):
    try:
        os.replace(folder/'workflow-audit.build',folder/'workflow-audit.html')
        break
    except OSError:
        if attempt==7:raise
        time.sleep(1)
lines=['# Scenario and account workflow audit','',f"**{ctext(rows)} across all 1,518 design IDs.** The ledger covers the 261 specified screens, 61 design roles and 64 cross-module workflows. The running catalogue has eleven additional screen IDs and eight additional menu profiles. Those have no new IDs in the 1,518-case design. [Search the local report](workflow-audit.html) · [Scenario ledger](ledger.json) · [Account-by-account results](accounts.json)",'',
 'A pass is an engineering result at the stated layer. A fail means an observed required outcome was contradicted. Blocked means the complete assertion lacks evidence. The ledger distinguishes a partially exercised scenario from one lacking the required identity, fixture, authority or connected service. Original design statuses and the independent clinical acceptance register were retained.','',
 '## What was tested','',
 f"- **Account-by-module coverage.** Of 7,440 account/module pairs, {pairCounts['task observed']:,} have a task observation, {pairCounts['presentation only']:,} have a presentation permission answer only and {pairCounts['unknown']:,} have neither. The account detail shows all 40 modules. A task visit establishes the specific observations listed underneath it. [Account matrix](accounts.json)",
 '- **Refund approval.** The cashier with approval permission was refused when approving their own refund. A different supervisor approved the same request. The cashier then settled it and the invoice and ledger reconciled. This was exercised in the PostgreSQL-backed billing service. [Refund evidence](../evidence/refund-db.json)',
 f"- **Accounts.** {signed} of 186 published cards reached their expected role home in this task run, representing {roleCount} menu profiles. The runner recorded {task_n:,} task attempts and {refresh} explicit read controls. A 403 is recorded against the requester and service. A hidden or disabled control cannot establish a server denial. [Task receipts](account-workflows.json)",
 f"- **Permission answers.** {explicit} cards have a follow-up capability record, including separately identified patient-portal applicability. Across the ten modules with a published HR, nutrition or operations capability service, it returned {grant['granted']:,} granted, {grant['withheld']:,} withheld and {grant['unknown']:,} unknown card/action answers. These are presentation permissions from the signed-in identity. Object ownership, consent, approval separation, version and action state can still cause the owner to deny a command. [Per-card answers](accounts.json)",
 f"- **Screens.** {sum(bool(r.get('sampled')) for r in pr)} of 261 specified screens were sampled for the primary action under a task-specific or public actor. The second scan exercised {sum(bool(r.get('readAction')) for r in read_controls)} explicitly identified read controls. An exact-label miss can arise from different wording or a missing prerequisite. {fullWidths} of 522 screen/language combinations were measured at all six specified widths. {layout_targets} retained the target address. The sign-in and recovery addresses led to the shared login surface in both languages. Keyboard reachability and ordinary layout provide partial evidence for the accessibility scenarios. [Task controls](primary-controls.json) · [Read controls](read-controls.json) · [Bilingual measurements](screen-layout.json)",
 f"- **Session boundaries.** After a confirmed logout, {sum(bool(r.get('reachedSignIn')) for r in sg['rows'])} registered addresses led to sign-in on revisit. {sum(bool(r.get('originalPathReturned')) for r in sg['rows'])} retained their address. The portal sample records its unauthenticated sign-in affordance and observed service responses. A successful public document response alone establishes neither clinical disclosure nor complete session isolation. [Staff session](session-boundary.json) · [Patient portal](portal-boundary.json)",
 '- **Owner decisions.** Each reviewed PostgreSQL-backed case links to its dated execution receipt and, where identified, the exact assertion and line on the pinned GitHub revision. The register identifies which cases fully support a workflow and which provide only a portion. Synthetic roles used by a service test are distinguished from live sign-in cards. [Case index](service-cases.json) · [Earlier execution appendix](../EXECUTION.md) · [Refund separation test](../evidence/refund-db.json)',
 '','## Scenario totals','', '| Type | Passed | Failed | Blocked | Total |','| --- | ---: | ---: | ---: | ---: |']
for k in ('screen','role','workflow'):
    subset=[r for r in rows if r['area']==k];c=collections.Counter(r['status'] for r in subset);lines.append(f"| {k.title()} | {c['PASSED']} | {c['FAILED']} | {c['BLOCKED']} | {len(subset)} |")
lines+=['','## Confirmed failures','','| Case | Observed result | Required follow-up |','| --- | --- | --- |']
for r in affected:lines.append(f"| {r['id']} | {r['observation']} | {r['remaining']} |")
lines+=['','## Module coverage','','The first three counts apply to design scenarios with that module’s screen as their parent. Cross-module workflows and role cases are counted once in the scenario totals above. Task visits are repeated observations by individual cards.','',
 '| Module | Passed | Failed | Blocked | Task visits |','| --- | ---: | ---: | ---: | ---: |']
for mid,name in modules.items():
    sub=[r for r in rows if r['area']=='screen' and mid in r['modules']];c=collections.Counter(r['status'] for r in sub);n=sum(t.get('module')==mid for a in tested for t in a.get('tasks',[]))
    lines.append(f"| {mid} {name} | {c['PASSED']} | {c['FAILED']} | {c['BLOCKED']} | {n} |")
lines+=['','## Evidence boundaries','',
 'Use the account tab to distinguish a service request accepted or refused for that card from a right listed in a seed file, a presentation capability or a separate database fixture. The hospital’s employee assignments and approved job policy were unavailable. Seven of the 69 menu profiles had no direct demo sign-in card: '+', '.join(r['name'] for r in inventory['roleProfiles'] if not r['demoCardIDs'])+'. [Account inventory](../ACCOUNTS.md)',
 '','A 200 response for background data does not prove that the primary transaction committed. A 503 on a shared widget cannot fail an unrelated scenario. A service case with the same topic provides a pointer for investigation and receives no automatic credit. Multi-step cases remain blocked unless the expected behavior and its resulting state were demonstrated at the stated layer. Real device/provider behavior, patient-facing clinical approval, WAN isolation and site recovery require their own evidence. [Original module report](../MODULES.md)',
 '','## Reproduction and source','',
 f"The canonical code baseline is `{ledger['sourceHead']}`. The design file SHA-256 is `{ledger['designSHA256']}`. The installed images retain the provenance limitations documented in the main report. [Original audit](../README.md) · [Source snapshots](../evidence/source-snapshots.json)",
 '','The scripts in this directory record receipt timestamps and use synthetic identities. The source case index reads the pinned Git tree. Rebuilding the ledger and local report requires Python. Run `python build-ledger.py` and `python publish-report.py` from this directory after the receipts are complete. The local HTML can be opened directly without a server.']
if (folder/'private-journey.json').exists():
    j=read(folder/'private-journey.json');rs={r['key']:r for run in j['runs'] for r in run['rows'] if r.get('finished')}.values()
    lines+=['','## Disposable connected workflows','','These forms used a separate, loopback-only instance with its own database, keys and demo identities. Original role and command checks applied. [Private stack receipt](private-stack.json) · [Per-step results](private-journey.json)','','| Task | Card | Observed |','| --- | --- | --- |']
    for r in rs:
        safe='; '.join(k+'='+str(v) for k,v in r.get('observed',{}).items())
        lines.append('| '+r['key']+' | '+r['card']+' | '+safe+(' · '+r['blocker'] if r.get('blocker') else '')+' |')
    if (folder/'private-cleanup.json').exists():
        clean=read(folder/'private-cleanup.json')
        lines+=['',f"After the tests, the private project had {clean['containers']} containers, {clean['volumes']} labelled volumes and {clean['networks']} networks remaining. [Cleanup verification](private-cleanup.json)"]
if (folder/'component-workflows.json').exists():
    checks=read(folder/'component-workflows.json')['rows']; cc=collections.Counter(x.get('outcome','in progress') for x in checks)
    lines+=['','## Additional browser and database assertions','',
            f"{cc['pass']} component suites passed, {cc['failed']} failed an assertion and {cc['blocked']} stopped before completing their assertions. They used the pinned application components in Chrome with simulated owner replies. Each receipt includes the test path, source hash and any captured assertion line. [Component receipts](component-workflows.json)"]
scope_summary=[]
for service in ('operations','hr','nutrition'):
    result=collections.Counter()
    for a in accounts:
        record=a['capabilities'].get(service)
        if isinstance(record,dict):
            for k in ('granted','withheld','unknown'):result[k]+=len(record[k])
    scope_summary.append('| '+service.title()+' | '+str(result['granted'])+' | '+str(result['withheld'])+' | '+str(result['unknown'])+' |')
lines+=['','## Signed-in permission answers','',
        'The backend for the web interface returns the subset of requested actions granted to the signed-in identity. It can return HTTP 200 with an unknown permission list when it cannot establish an answer. Unknown answers remain open. The owning clinical or administrative service still checks each command. [Account-level permissions](accounts.json)',
        '','| Service | Granted | Withheld | Unknown |','| --- | ---: | ---: | ---: |',*scope_summary]
if (folder/'private-owner-flows.json').exists():
    lines+=['','The published clinical workflow runner was also exercised in English and French against the disposable service stack. The procurement write was found in PostgreSQL in both languages. Other stopped steps retain their assertion outcomes. [Private browser and database checks](private-owner-flows.json)']
if (folder/'private-journey.json').exists():
    trials={r['key']:r for run in read(folder/'private-journey.json')['runs'] for r in run['rows'] if r.get('finished')}
    first=trials.get('new scoped visit',{}).get('observed',{});second=trials.get('open visit from published patient picker',{}).get('observed',{})
    if first.get('status')==second.get('status')==404:
        lines+=['','**Ward visit creation succeeded on the scoped retest.** Two earlier attempts returned HTTP 404. After the reviewers activated the scoped consent directive, the ward clerk opened a visit for the assigned synthetic patient. The treating doctor recorded arrival and requested admission. A separate admission approver approved the same visit. [Earlier ward task receipts](private-journey.json) · [Successful ward visit](workflow-round-scoped-patient.json) · [Independent admission decisions](workflow-round-decisions.json)']
if (folder/'workflow-round-summary.json').is_file():
    lines[3:3]=['','[Latest workflow results and outstanding cases by cause](WORKFLOW-RETEST.md) · [All 186 account results](ACCOUNT-WORKFLOW-RESULTS.md) · [All 40 modules and case receipts](workflow-round-summary.json)','']
(folder/'README.md').write_text('\n'.join(lines)+'\n',encoding='utf8')
