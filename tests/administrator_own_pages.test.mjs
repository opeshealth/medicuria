// The administrator's own pages: what My work counts, the requests from the pharmacy, the settings page and who may decide in Awaiting approval.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {WORK_RIGHTS,workStatuses,mayWork} from "../apps/web/lib/app-shell/work-rights.mjs";
import {accountsForMe,mySteps,registersOf,rolesOf} from "../apps/web/components/identity-and-access/admin-it/my-work.ts";
import {settingLabel,settingRefusal,settingSections,settingValue,SHARED_ROWS,sharedRow} from "../apps/web/components/identity-and-access/admin-it/settings-words.ts";
import {SPEC} from "../apps/web/lib/identity-and-access/admin-it/spec.ts";

const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
const UI="apps/web/components/identity-and-access/admin-it/",FC="apps/web/components/facility-configuration/";
const row=(st,extra={})=>({key:"k",st,v:{},log:[],files:[],...extra});
const all={may:()=>true,authorities:null,me:"11111111-1111-4111-8111-111111111111"};

test("every right behind a step is a real right of the service named beside it",()=>{
 const held=new Map();
 for(const line of read("deploy/synthetic/init/personas.catalog").split("\n")){
  const [,,,service,rights]=line.split("|");
  if(rights)for(const r of rights.split(","))held.set(r.trim(),(held.get(r.trim())??new Set()).add(service));
 }
 const roles=read("deploy/synthetic/init/pilot-roles.catalog");
 // The shell asks the services under the names of the module catalogue; the persona list writes one of them in the singular.
 const asked=new Set([...read("apps/web/lib/app-shell/catalog.json").matchAll(/"service"\s*:\s*"([a-z]+)"/g)].map(m=>m[1]));
 for(const [step,[name,rights]] of Object.entries(WORK_RIGHTS))for(const r of rights){
  assert.ok(asked.has(name),step+" "+name);
  const service=name==="integrations"?"integration":name;
  assert.ok(held.get(r)?.has(service)||new RegExp(`\\|${service}\\|[^|]*\\|[^\\n]*${r.replace(".","\\.")}`).test(roles),step+" "+service+" "+r);
 }
});
test("only a right the service said is missing closes a step; an unknown answer is left to the service",()=>{
 const s=workStatuses({operations:{ok:true,permissions:["m31:approve_other","m31:publish"]},pharmacy:{ok:false,status:403},fleet:{ok:false,status:503}});
 assert.equal(s["work.templates.send"],"role","the exact right, not a longer name");
 assert.equal(s["work.templates.ok"],"available");
 assert.equal(s["work.pharmacy.close"],"role");
 assert.equal(s["work.rollout.all"],"check");
 assert.ok(mayWork(s,"rollout.all")&&mayWork(null,"templates.send")&&!mayWork(s,"templates.send"));
});
test("the IT administrator does both parts of the drawing, each register once; other jobs keep theirs",()=>{
 const both=rolesOf("admin","JOB-ITADMINISTRATOR");
 assert.deepEqual(both,["admin","it"]);
 const regs=registersOf(both);
 assert.equal(new Set(regs).size,regs.length);
 for(const p of ["accounts","templates","devices","rollout"])assert.ok(regs.includes(p),p);
 assert.deepEqual(rolesOf("admin","R39"),["admin"]);assert.deepEqual(rolesOf("it",null),["it"]);
});
test("a record is my work only when I can take its next step",()=>{
 const wires={send:{},ok:{},no:{}};
 const steps=(st,raw,rights=all,w=wires)=>mySteps("templates",row(st),raw,["admin"],w,rights).map(a=>a.id);
 assert.deepEqual(steps("SUBMITTED",{}),["ok","no"]);
 assert.deepEqual(steps("SUBMITTED",{},{...all,may:()=>false}),[],"without the right");
 assert.deepEqual(steps("SUBMITTED",{lastActor:all.me.toUpperCase()}),[],"not what I did myself");
 assert.deepEqual(steps("SUBMITTED",{},all,{ok:{recordOnly:true}}),[],"a note in the history is not work");
 assert.deepEqual(steps("PUBLISHED",{}),[],"a finished record waits for nobody");
 const privilege=authorities=>mySteps("privileges",row("SUBMITTED"),{},["admin"],{ok:{},no:{}},{...all,authorities}).length;
 assert.equal(privilege(["ONBOARD"]),0);assert.equal(privilege(["PRIV_APPROVE"]),2);assert.equal(privilege(null),2);
});
test("an account that waits is counted once, for the person who can move it on",()=>{
 const a=(id,x)=>({account_id:id,state:"active",account_status:"ACTIVE",one_time_password:"used",can_be_decided_by_you:false,jobs:[],...x});
 const list=[a("1",{state:"waiting_for_approval",account_status:"PENDING",can_be_decided_by_you:true}),a("2",{state:"waiting_for_approval",account_status:"PENDING"}),
  a("3",{state:"ready_for_first_sign_in",one_time_password:"none"}),a("4",{})];
 assert.deepEqual(accountsForMe(list,["ONBOARD"]).map(x=>[x.account.account_id,x.step]),[["1","decide"],["3","password"]]);
 assert.deepEqual(accountsForMe(list,[]).map(x=>x.account.account_id),["1"]);
 assert.match(read(UI+"use-my-work.ts"),/useRegisters\(roles,\["onboarding"\]\)/);
});
test("the requests from the pharmacy have a page, an answer that is never sent twice, and a count on My work",()=>{
 const calls=read(UI+"pharmacy-requests.ts"),page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx"),ui=read(UI+"PharmacyRequests.tsx");
 assert.match(calls,/bff<PharmacyRequest\[\]>\("pharmacy","GET","admin-requests"\)/);
 assert.match(calls,/idempotencyKey:ids\.id\(intent\)/);assert.match(calls,/ids\.settle\(intent,r\.status\)/);
 assert.match(page,/screenId==="M33-S02"&&\(searchParams\?await searchParams:\{\}\)\.view===PHARMACY_VIEW\)return <PharmacyRequestsPage\/>/);
 assert.match(ui,/r\.status==="SENT"&&mayAnswer&&r\.requestedBy!==me/);
 assert.match(read(UI+"Pages.tsx"),/pharmacy\.shown&&<button/);
});
test("settings: one page with one heading; the drawn sections are categories of it like the others",()=>{
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 assert.match(page,/<HospitalSettings role=\{role\}>\{classicNode\}<\/HospitalSettings>:classicNode;/);
 assert.match(read(UI+"HospitalSettings.tsx"),/<SettingsPage key=\{section\} role=\{role\} only=\{section\} keyOf=\{KEY_OF\}\/>[\s\S]*\{children\}/);
 assert.match(read(FC+"SettingsArea.tsx"),/drawn\?\.show\(drawnArea\.id\)/);
 assert.match(read(FC+"M29ScreenFrame.tsx"),/<h1 id="m29-heading">/);
 for(const s of SPEC.settings.flatMap(x=>x.rows))for(const l of ["en","fr"])assert.notEqual(settingLabel(s.k,l),s.k);
 for(const k of ["unl","rcm","rcs","rci","epr","sp"])assert.notEqual(settingLabel(k,"fr"),k);
 for(const k of ["tpm","ejobs","erh"])assert.notEqual(settingLabel(k,"fr"),k);
 assert.equal(settingValue("ejobs","JOB_DOCTOR,JOB_NURSE","en"),"Doctor, Nurse");
 assert.equal(settingValue("sp","true","fr"),"Oui");assert.equal(settingValue("ema","","en"),"—");
 assert.notEqual(settingRefusal("maker_checker_required","en"),settingRefusal("something_else","en"));
});
test("the director's review of emergency accesses is a row only when the service sends its value",()=>{
 const keys=v=>settingSections(v).flatMap(x=>x.rows.map(r=>r.k));
 assert.ok(!keys(undefined).includes("drv")&&!keys({ema:"30"}).includes("drv"));
 const with_=keys({ema:"30",drv:"false"});
 assert.equal(with_[with_.indexOf("ema")+1],"drv");assert.equal(with_.length,keys(undefined).length+1);
 assert.equal(settingValue("drv","true","fr"),"Oui");assert.notEqual(settingLabel("drv","en"),"drv");
});
test("the time zone and the default language are read from the page that owns them, and changed only there",()=>{
 const pages=read(UI+"Pages.tsx"),shared=read(UI+"shared-settings.ts");
 assert.equal(SHARED_ROWS.tz.screen,"M02-S05");assert.equal(SHARED_ROWS.lang.screen,"M29-S01");assert.equal(sharedRow("ema"),null);
 assert.match(shared,/fetch\("\/api\/scheduling\/proxy\/facility\/settings"/);assert.match(shared,/profile\.configured\?profile\.values\.defaultLanguage/);
 assert.ok(pages.indexOf("if(other){")<pages.indexOf("const own=r.k in MODULE_ROWS"),"no field is drawn for a shared row");
 for(const [part,word] of [["pharmacy","pharmacie"],["kitchen","cuisine"],["statistics","statistiques"],["at installation","installation"]]){
  assert.ok(SHARED_ROWS.tz.note[0].includes(part),part);assert.ok(SHARED_ROWS.tz.note[1].includes(word),word);
 }
 assert.match(read(FC+"SettingsArea.tsx"),/s\.key!=="m33\.adminSettings\.timeZone"&&s\.key!=="m33\.adminSettings\.defaultLanguage"/);
 const zone=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json")).find(s=>s.key==="m02.facilityTimeZone");
 assert.match(zone.helpEn,/The pharmacy, the kitchen and the statistics keep the time zone given at installation/);
});
test("Awaiting approval offers a decision only to those who may take it, and names who decides to the others",()=>{
 const a=read(FC+"AwaitingApproval.tsx"),text=read(FC+"text.ts");
 assert.match(a,/!actionBlocked\(action,impact\)&&may\("publications\.ok"\)\?async/);
 assert.match(a,/decideSettings\(waiting\.proposalId,true\)/);assert.match(a,/decideSettings\(waiting\.proposalId,false\)/);
 assert.match(a,/transition\("M31",i,draft\?"APPROVE":"PUBLISH"\)/);assert.match(a,/transition\("M31",i,"REJECT"\)/);
 assert.match(a,/row\.decides&&/);
 for(const k of ["directorDecides","otherDecides","refuse","signInSettings","templateChange","profileReadOnly"])assert.equal(text.split(k+":").length,3,k+" in both languages");
});
test("without the right to manage the hospital settings the profile is read, not edited",()=>{
 const p=read(FC+"ProfileSection.tsx");
 assert.match(p,/useMayRead\("hospitalSettings"\)/);assert.match(p,/<fieldset className=\{styles\.plainSet\} disabled=\{!mayChange\}>/);assert.match(p,/\{mayChange&&<FormActions/);
});
test("the time zone is shown from the hospital profile when the job may not read the appointments settings",()=>{
 assert.match(read(UI+"shared-settings.ts"),/zone\.value\?\?profile\.timeZone/);
});
test("a change of a setting says that it is being saved, then that it is saved or sent",()=>{
 const pages=read(UI+"Pages.tsx");
 assert.match(pages,/role="status">\{busy\?\(fr\?"Enregistrement…":"Saving…"\)/);assert.match(pages,/setDone\(wait\?/);
});
test("every drawn sign-in row carries the mark of its setting, so that each setting is found on the settings page",async()=>{
 const {createRequire}=await import("node:module"),app=createRequire(new URL("../apps/web/package.json",import.meta.url)),ts=app("typescript");
 const {MODULE_ROWS}=await import("../apps/web/lib/identity-and-access/admin-it/module-rows.mjs"),index=JSON.parse(read("apps/web/lib/facility-configuration/settings-index.json"));
 const module={exports:{}},out=ts.transpileModule(read(UI+"HospitalSettings.tsx"),{fileName:"a.tsx",compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const use=n=>n==="react"?{useMemo:f=>f()}:n.endsWith("jsx-runtime")?{jsx:(type,props)=>({type,props})}:n.endsWith("under-settings")?{UnderSettings:{Provider:"p"}}:n.endsWith("/spec")?{SPEC}:n.endsWith("module-rows.mjs")?{MODULE_ROWS}:n.endsWith("settings-index.json")?index:{SettingsPage:"page"};
 new Function("require","module","exports",out)(use,module,module.exports);
 const drawn=module.exports.HospitalSettings({role:"it",children:null}).props.value,keyOf=drawn.show("sign").props.keyOf;
 const rows=index.filter(s=>drawn.has(s)).map(s=>s.key).sort();
 for(const key of ["m33.recovery.codeTries","m33.screenLock.idleMinutes","m33.staff.accountApprover","backup_night_minute"])assert.ok(rows.includes(key),key);
 assert.deepEqual(Object.values(keyOf).sort(),rows);
 assert.equal(keyOf.lock,"m33.screenLock.idleMinutes");
 assert.equal((read(UI+"Pages.tsx").match(/key=\{r\.k\} data-setting-key=\{keyOf\[r\.k\]\}/g)??[]).length,2,"both kinds of row");
});
