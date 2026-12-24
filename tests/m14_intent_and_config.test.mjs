/**
 * Theatre screens: a retried command keeps its number, set-up kinds match the service, identity is confirmed, and an old answer never
 * replaces the case on screen.
 * Needs no database, browser or running service.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {intentKeys,stableJson,CONFIG_KINDS,CONFIG_PHASES,configKindLabel,REQUIRES} from '../apps/web/lib/surgery-and-theatre/theatre-workflow.ts';
test('W3-08: one command id per intent, reused on retry, new after success or changed inputs',()=>{
 let n=0;const k=intentKeys(()=>'id-'+(++n));
 const a=k.key('cases/x/checklist',{phase:'SIGN_IN',itemCode:'A'});
 assert.equal(k.key('cases/x/checklist',{itemCode:'A',phase:'SIGN_IN'}).key,a.key,'same inputs in any key order reuse the id');
 assert.notEqual(k.key('cases/x/checklist',{phase:'SIGN_IN',itemCode:'B'}).key,a.key,'changed inputs are a new intent');
 k.done(a.sig);
 assert.notEqual(k.key('cases/x/checklist',{phase:'SIGN_IN',itemCode:'A'}).key,a.key,'a new id after success');
 assert.equal(stableJson({b:1,a:[{d:2,c:undefined}]}),'{"a":[{"d":2}],"b":1}');
});
test('W3-03: config kinds match M14Service and every required kind has an EN/FR label',()=>{
 const java=readFileSync(new URL('../services/operations-core/src/main/java/org/medicuria/operations/M14Service.java',import.meta.url),'utf8');
 const kinds=[...java.match(/KINDS=Set\.of\(([^)]*)\)/)[1].matchAll(/"([A-Z_]+)"/g)].map(m=>m[1]).sort();
 assert.deepEqual([...CONFIG_KINDS].sort(),kinds);
 const phases=[...java.match(/PHASES=Set\.of\(([^)]*)\)/)[1].matchAll(/"([A-Z_]+)"/g)].map(m=>m[1]).sort();
 assert.deepEqual([...CONFIG_PHASES].sort(),phases);
 for(const k of [...kinds,...Object.values(REQUIRES).flat()])for(const l of ['en','fr'])assert.notEqual(configKindLabel(k,l),k,k);
});
test('W3-05 and R-W1-01: theatre banner and identity confirmations',()=>{
 const src=readFileSync(new URL('../apps/web/components/surgery-and-theatre/M14Workbench.tsx',import.meta.url),'utf8');
 assert.match(src,/usePatientAllergyStatus\(/);assert.match(src,/caseAllergy\.status==="present"/);assert.match(src,/shortCode\(caseRef\)/);
 assert.ok(!src.includes('crypto.randomUUID()'),'no fresh id per submit');
 // Identity ticks only render, and their actions only enable, when name, birth date or age and record number are shown.
 assert.match(src,/idOk\(caseRow\.patientRef\)&&chk\(t\.identity\+" \*"/);
 assert.match(src,/idOk\(h\.patientRef\)&&<>/);
 assert.match(src,/busy\|\|identity\[key\]!==true\|\|!idOk\(h\.patientRef\)/);
 assert.match(src,/disabled=\{busy\|\|!idOk\(caseRow\.patientRef\)\}/);
});
test('SY-03: an older theatre read is fenced out and aborted; only the selected case is shown',async()=>{
 const {LoadFence,detailMatches}=await import('../apps/web/lib/surgery-and-theatre/theatre-workflow.ts');
 const f=new LoadFence();const a=f.begin();assert.equal(a.current(),true);
 const b=f.begin();assert.equal(a.current(),false);assert.equal(a.signal.aborted,true);assert.equal(b.current(),true);
 f.cancel();assert.equal(b.current(),false);assert.equal(b.signal.aborted,true);
 const A='14000000-0000-4000-8000-00000000000a',B='14000000-0000-4000-8000-00000000000b';
 assert.equal(detailMatches({case:{caseId:A}},A),true);assert.equal(detailMatches({case:{caseId:A}},B),false);
 assert.equal(detailMatches(null,A),false);assert.equal(detailMatches({case:{caseId:A}},''),false);
 const src=readFileSync(new URL('../apps/web/components/surgery-and-theatre/M14Workbench.tsx',import.meta.url),'utf8');
 assert.match(src,/detailFence\.current\.begin\(\)/);assert.match(src,/loadDetails\(selectedRef\.current\)/);assert.match(src,/detailFence\.current\.cancel\(\);setDetails\(null\)/);
 assert.match(readFileSync(new URL('../apps/web/components/surgery-and-theatre/M14ConfigPanel.tsx',import.meta.url),'utf8'),/reads\.current\.begin\(\)/);
});
test('the menu line Theatre settings opens the configuration section and is lit from the first drawing; an old # address still opens it',()=>{
 const src=readFileSync(new URL('../apps/web/components/surgery-and-theatre/M14Workbench.tsx',import.meta.url),'utf8');
 assert.equal((src.match(/id="theatre-configuration"/g)||[]).length,2,'both placements carry the anchor');
 assert.match(src,/window\.location\.hash==="#theatre-configuration"/);assert.match(src,/get\("view"\)==="settings"/);assert.match(src,/addEventListener\("medicuria:navigation-intent",pressed\)/);
 for(const f of ['role-nav','job-nav']){const nav=readFileSync(new URL('../apps/web/lib/app-shell/'+f+'.json',import.meta.url),'utf8');
  assert.ok(nav.includes('/workforce/surgery/theatre-schedule?view=settings'),f);assert.ok(!/"href": "[^"]*#/.test(nav),f+': the server never sees a #, so no menu line may need one');}
 assert.match(src,/configOpen&&<DrawnDialog/,'the configuration opens in front of the page, not inline');
});
test('AC-03 and R-W3-08: one-page checklist per phase, and auto-refresh reloads the open case',()=>{
 const src=readFileSync(new URL('../apps/web/components/surgery-and-theatre/M14Workbench.tsx',import.meta.url),'utf8');
 assert.match(src,/void recordMany\("cases\/"\+selected\+"\/checklist",bodies,reset\)/);
 assert.match(src,/name=\{"r-"\+c\.code\}/);assert.ok(!src.includes('{todo.map(c=><option'),'no item-by-item picker');
 assert.match(src,/b\.result==="NOT_APPLICABLE"&&!b\.note/);
 assert.match(src,/useAutoRefresh\(\(\)=>\{if\(!busy\)\{void loadAll\(true\);if\(selectedRef\.current\)void loadDetails\(selectedRef\.current\);\}\}/);
});

test("R-W3-06: the emergency step lists exceptions still waiting for a second person", () => {
  const src = readFileSync(new URL("../apps/web/components/surgery-and-theatre/M14Workbench.tsx", import.meta.url), "utf8");
  assert.match(src, /priority==="EMERGENCY"&&\["BOOKED","PRE_OP_VERIFIED","IN_PROCEDURE","RECOVERY"\]/);
  assert.match(src, /filter\(e=>!e\.approvedBy\)/);
  assert.match(src, /waitingTitle:"Emergency exceptions waiting for a second person"/);
  assert.match(src, /waitingTitle:"Exceptions d’urgence en attente d’une seconde personne"/);
});
