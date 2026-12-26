/** One press opens the form, in the support areas (insurance, transport, equipment, clinics, records, programmes). */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {isQuick,mayFill,pressDone,pressFor,pressHref,recordOfItem} from "../apps/web/components/drawn-support/one-press.ts";
const read=p=>readFileSync(new URL("../apps/web/components/"+p,import.meta.url),"utf8");
const ID="1b2c3d4e-1111-4222-8333-444455556666";

test("the address of a waiting item names the record and the form",()=>{
 assert.equal(pressHref("/workforce/transport/fleet",ID),"/workforce/transport/fleet?record="+ID+"&do=next");
 assert.equal(pressHref("/workforce/nutrition/meal-production?role=kitchen",ID),"/workforce/nutrition/meal-production?role=kitchen&record="+ID+"&do=next");
 assert.equal(pressHref("/workforce/transport/transport-requests"),"/workforce/transport/transport-requests?do=new");
});
test("the form is opened once: the record stays in the address, the press does not",()=>{
 assert.equal(pressDone("https://h.test/workforce/transport/fleet?record="+ID+"&do=next#a"),"/workforce/transport/fleet?record="+ID+"#a");
});
test("a home item leads to the record itself, whatever its kind",()=>{
 for(const k of ["form-","assign-form-","check-","cost-","in-","start-form-",""])assert.equal(recordOfItem(k+ID),ID);
});
test("only a listed step with nothing to ask runs on its own press",()=>{
 const plain={id:"a0",reason:false,confirm:false,second:false};
 assert.equal(isQuick(plain,["a0"],false),true);
 assert.equal(isQuick(plain,undefined,false),false);
 assert.equal(isQuick(plain,["a0"],true),false);
 for(const k of ["reason","confirm","second"])assert.equal(isQuick({...plain,[k]:true},["a0"],false),false,k);
});
test("the person's own words are never replaced",()=>{
 assert.equal(mayFill("","x"),true);assert.equal(mayFill("ACME","ACME"),true);
 assert.equal(mayFill("Other",undefined),false);assert.equal(mayFill("Other","ACME"),false);
});

test("the homes of the support areas lead to the form of the very item, and the pages open it once",()=>{
 for(const f of ["drawn-support/AreaHome.tsx","support-clinics/register/Workspace.tsx","programmes/drawn/Pages.tsx"])assert.match(read(f),/pressHref\(/,f);
 for(const f of ["drawn-support/register/RegisterApp.tsx","support-clinics/register/Workspace.tsx","programmes/drawn/Register.tsx"]){
  const src=read(f);
  assert.match(src,/replaceState\(null,"",pressDone\(fullAddress\(\)\.href\)\)/,f);
  // A person who only reads (the hospital director) is given no form by an address.
  assert.match(src,/looks\)return|stepsOf=\(r:Item\)=>looks\?\[\]/,f);
 }
});
test("a due report reads its figures at once, and a fault can be given to a technician when the work starts",()=>{
 assert.match(read("statistics/PrepareReport.tsx"),/if\(asked&&today&&asked\.from<=today\)setSpec\(/);
 assert.match(read("support-clinics/connections-18.ts"),/F\(i,"technicianRef"\)\|\|staffPick\.get\(v\.tech/);
});
test("the tick is dropped only for named office steps, never for a second-person step",()=>{
 assert.match(read("support-clinics/register/Workspace.tsx"),/a\.confirm&&!\(conn\?\.plain\?\.includes\(a\.id\)&&!a\.second\)/);
});

// ---- Second round: the item itself is opened, and what it already says is not asked again.
const {caseChoices,caseFills,caseSources,firstCase,formsAfter,isCaseField}=await import("../apps/web/lib/programmes/drawn/cases.ts");
const {SPEC}=await import("../apps/web/lib/programmes/drawn/spec.generated.ts");
test("the address for a new form about one item names it, and is cleaned once the form is open",()=>{
 assert.equal(pressFor("/workforce/nutrition/diet-orders?role=diet",ID),"/workforce/nutrition/diet-orders?role=diet&do=new&for="+ID);
 assert.equal(pressDone("https://h.test"+pressFor("/workforce/nutrition/diet-orders?role=diet",ID)),"/workforce/nutrition/diet-orders?role=diet");
});
test("every programme form that asks for a case chooses it from a list",()=>{
 const asking=Object.values(SPEC.screens).filter(s=>s.create&&s.f.some(isCaseField)).map(s=>s.id).sort();
 assert.deepEqual(asking,["caselist","classify","contacts","investig","outcome","outcomes","plan","severe"]);
 for(const id of asking)assert.ok(caseSources(id).length,id);
 for(const from of ["mcase","classify","notify","caselist"])for(const id of formsAfter(from))assert.ok(SPEC.screens[id]?.create,from+" > "+id);
});
test("the case comes from the chosen row or person; two cases of one person are left to choose",()=>{
 const row=(id,patientRef,episodeRef,at)=>({id,ref:id.slice(0,8),st:"OPEN",v:{f0:"MALARIA"},raw:{episodeRef,conditionCode:"MAL",classification:"SUSPECTED"},patientRef,at});
 const list=caseChoices([{from:"notify",items:[row("c1","p1","EP-1","2026-12-01"),row("c2","p2","EP-2","2026-12-03"),row("c3","p2","EP-3","2026-12-02"),row("c1","p1","EP-1","2026-12-01")]}]);
 assert.deepEqual(list.map(c=>c.value),["EP-2","EP-3","EP-1"]);
 assert.equal(firstCase(list,"c3").value,"EP-3");assert.equal(firstCase(list,"p1").value,"EP-1");
 assert.equal(firstCase(list,"p2"),null);assert.equal(firstCase(list,""),null);assert.equal(firstCase(list,"other"),null);
 assert.equal(firstCase(list.slice(0,1),"").value,"EP-2");assert.equal(firstCase(list.slice(0,1),"someone-else"),null);
 assert.deepEqual(caseFills("caselist",list[0]),{f0:"MAL",f2:"SUSPECTED"});assert.deepEqual(caseFills("plan",list[0]),{});
});
test("closing a fault is the button of a work in progress, and a record of another screen opens there",()=>{
 const c=read("support-clinics/connections-18.ts"),r=read("records/connections-21.ts");
 assert.match(c,/main:\["a0","a3"\]/);assert.match(c,/a3:async row=>[^\n]*F\(i,"inspectionRef"\)/);
 assert.match(r,/openAt:openDoc\("fill",\["a0"\]\)/);assert.match(r,/openAt:openDoc\("sign",\["a0","a2"\]\)/);
 assert.match(read("forms-and-documents/DocumentArchive.tsx"),/<DocumentSigningPanel initial=\{selected\}/);
});
test("the patient's home opens the booking form and the message form at once",()=>{
 const p=read("patient-portal/PatientPortal.tsx");
 for(const s of ["S03","S05"]){assert.match(p,new RegExp('c\\.go\\("'+s+'",NEW_FORM\\)'));assert.match(p,new RegExp('c\\.takeKey\\("'+s+'"\\)===NEW_FORM'));}
});
