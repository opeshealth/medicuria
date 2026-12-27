// The drawn "My work" homes of drawings 16 to 18 list their areas in the order of the drawn menu; the first two are the quick buttons, the first three the tiles.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),"..");
const ts=createRequire(path.join(root,"apps/web/package.json"))("typescript");
const read=p=>readFileSync(path.join(root,p),"utf8");
const onePress=await import("../apps/web/components/drawn-support/one-press.ts");
const icons=new Proxy({},{get:(_,name)=>name});
const mod={exports:{}};
new Function("module","exports","require",ts.transpileModule(read("apps/web/components/drawn-support/area-homes.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports,name=>name==="./one-press"?onePress:icons);
const home=id=>mod.exports.supportHomeFor(id);
const names=id=>home(id).areas.map(a=>a.label.en);

test("the areas follow the drawn menus",()=>{
 for(const [id,first] of [
  ["M15",["Donors and collection","Unit intake and screening","Blood unit inventory"]],
  ["M15-nurse",["Blood requests","Bedside verification","Transfusion monitoring","Transfusion reactions"]],
  ["M27",["Mortuary register","Mortuary intake","Storage and custody transfer","Release review","Handover record"]],
  ["M27-director",["Mortuary register","Release review","Transfusion reactions"]],
  ["M16-doctor",["Authorisation requests","Referral preparation","Referral worklist","Acceptance","Follow-up and closure"]],
  ["M26",["Patients and diets","Diet orders","Meal production","Meal substitutions","Kitchen incidents"]],
  ["M26-kitchen",["Meal production","Meal delivery","Meal substitutions","Kitchen incidents"]]])assert.deepEqual(names(id).slice(0,first.length),first,id);
});
test("every area reads only lists its home loads",()=>{
 for(const id of mod.exports.SUPPORT_HOME_AREAS){const s=home(id),have=new Set(s.sources.map(x=>x.id));
  for(const a of s.areas)for(const need of a.sources)assert.ok(have.has(need),id+": "+a.id+" needs "+need);}
});
test("a new intake is counted once for the attendant and still seen by the director",()=>{
 const data={cases:[],moves:[],releases:[],handovers:[],reactions:[],intakes:[{recordId:"i1",recordRef:"ITK-1",status:"NEW"}]};
 const waiting=id=>home(id).areas.flatMap(a=>a.pick(data).filter(i=>i.needs).map(()=>a.id));
 assert.deepEqual(waiting("M27"),["intake"]);assert.deepEqual(waiting("M27-director"),["register"]);
});
test("the first card always has the drawn waiting colour",()=>{
 for(const f of ["drawn-support/AreaHome.tsx","support-clinics/register/Workspace.tsx"])assert.match(read("apps/web/components/"+f),/cx\("cx-kpi","warn",css\./,f);
});
test("a waiting item that is no record of its area's page opens its own form",()=>{
 const to=(id,area,data)=>home(id).areas.find(a=>a.id===area).pick(data).map(i=>i.to);
 const N="/workforce/nutrition/",P="/workforce/programmes/";
 const ward=[{patientRef:"p1",hasException:true},{patientRef:"p2",orderId:"o2",hasException:true,fastingReason:"PRE_OP"},{patientRef:"p3",orderId:"o3",hasException:true}];
 assert.deepEqual(to("M26","patients",{worklist:ward}),[N+"diet-orders?role=diet&do=new&for=p1",N+"patients-and-diets?role=diet&record=p2&do=next",N+"patients-and-diets?role=diet&record=p3"]);
 assert.deepEqual(to("M26-kitchen","delivery",{worklist:[ward[2]]}),[N+"meal-delivery?role=kitchen&do=new&for=p3"]);
 assert.deepEqual(to("programmes","signals",{signals:[{id:"s1"}]}),[P+"surveillance/case-signals/s1"]);
 assert.deepEqual(to("programmes-uhc","apps",{apps:[{id:"a1",kind:"SUBSIDY"},{id:"a2",kind:"OTHER"}]}),[P+"universal-health-coverage/waiver-support/a1?do=next",undefined]);
 assert.deepEqual(to("programmes-financing","claims",{claims:[{id:"c1",status:"DRAFT"}]}),[P+"health-financing/charges-claims/c1?do=next"]);
});

test("a finished trip is not counted under Delays and exceptions; an open delay is",()=>{
 for(const id of ["M25","M25-crew"]){
  const area=home(id).areas.find(a=>a.id==="history");
  const items=area.pick({trips:[{id:"t1",status:"COMPLETED",recordType:"TRIP"}],"form-exceptions":[{id:"e1111111",status:"OPEN",fields:{f0:"LT 123 AB"}}]});
  assert.deepEqual(items.map(i=>i.key),["form-e1111111"],id);
 }
});
test("a checked claim waits for a second person only while the hospital asks for one; a rule that was not read keeps that wording",()=>{
 const area=home("M20").areas.find(a=>a.id==="claims"),words=claimRule=>area.pick({"form-claims":[{id:"f1",status:"PENDING",fields:{}}],claims:[{id:"c1",status:"VALIDATED"}],...(claimRule?{claimRule}:{})}).map(i=>i.state.en);
 const rule=value=>[{key:"claim_second_person_required",value}];
 assert.deepEqual(words(rule(false)),["Checked, to send","Checked, to send"]);
 for(const r of [rule(true),undefined])assert.deepEqual(words(r),["Waiting for a second person","Waiting for a second person"]);
 assert.equal(home("M20").sources.find(s=>s.id==="claimRule").quiet,true);
});
test("a claim whose answer was recorded before the two were joined is not offered for sending again",()=>{
 const area=home("M20").areas.find(a=>a.sources.includes("form-submissions"));
 const claim=id=>({id,status:"OK",fields:{f1:"Payer"}}),empty=Object.fromEntries(home("M20").sources.map(x=>[x.id,[]]));
 const items=area.pick({...empty,"form-claims":[claim("dc2e0feb-0000-4000-8000-000000000001"),claim("aa2e0feb-0000-4000-8000-000000000002")],"form-submissions":[{id:"s1",status:"DONE",fields:{f0:"DC2E0FEB"}}]});
 assert.deepEqual(items.map(i=>i.key),["start-form-aa2e0feb-0000-4000-8000-000000000002"]);
});
test("the blood bank home opens the empty issue form in one press; no other home gets the button",()=>{
 const form=home("M15").form;
 assert.deepEqual([form.label.en,form.label.fr,form.target],["Issue unit","Délivrer une poche","M15-S04"]);
 for(const id of mod.exports.SUPPORT_HOME_AREAS)if(id!=="M15")assert.equal(home(id).form,undefined,id);
 assert.match(read("apps/web/components/drawn-support/AreaHome.tsx"),/spec\.form&&<Link [^>]*href=\{pressHref\(href\(spec\.form\.target\)\)\}/);
 assert.equal(onePress.pressHref("/x"),"/x?do=new");
});
