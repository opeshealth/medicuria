// The page of a vehicle, an insurer or a document shows what belongs to it, and a document is chosen from the hospital's own list (owner, 27 Dec).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {ofInsurer,ofVehicle} from "../apps/web/components/drawn-support/register/related.ts";
import {inUse,recordItems,sameTemplate,templateName} from "../apps/web/lib/forms-and-documents/published-templates.ts";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const say=(s,st)=>({en:st,fr:st}),tell=(s,f,v)=>v,dayOf=v=>v.slice(0,10);
const ready=rows=>({phase:"ready",rows}),row=(id,v,raw={})=>({id,key:id+"-key",st:"DONE",v,raw,at:"2026-12-20T10:00:00Z"});
const by=(l,id)=>l.find(x=>x.id===id);

test("a vehicle shows its own trips, checks, costs and delays",()=>{
 const l=ofVehicle("LT 123 AB",{assign:ready([row("A1",{f1:"lt-123-ab",f2:"Paul"}),row("A2",{f1:"LT 999 ZZ"}),row("A3",{f1:""})]),
  trips:ready([row("T1",{f0:"A1",f1:"08:00"},{source_case:"A1-key"}),row("T2",{f0:"A2"},{source_case:"A2-key"})]),
  checks:ready([row("C1",{f0:"LT 123 AB",f1:"Full"}),row("C2",{f0:"LT 999 ZZ"})]),
  tripcost:ready([row("M1",{f0:"T1",f1:"Fuel",amount:"5 000 XAF"},{tripId:"T1-key"}),row("M2",{f0:"T2"})]),
  exceptions:ready([row("E1",{f0:"T1",f1:"Traffic"}),row("E2",{f0:"LT 123 AB",f1:"Flat tyre"}),row("E3",{f0:"T2"})])},say,tell,dayOf);
 assert.deepEqual(l.map(x=>[x.id,x.rows.map(r=>r.ref)]),[["assign",["A1"]],["trips",["T1"]],["checks",["C1"]],["tripcost",["M1"]],["exceptions",["E1","E2"]]]);
 assert.ok(by(l,"tripcost").rows[0].cells.includes("5 000 XAF"));
});
test("a list that failed is said, and a list this job may not read is left out",()=>{
 const off={phase:"unavailable"},no={phase:"denied"};
 const l=ofVehicle("LT 1",{assign:off,trips:off,checks:ready([]),tripcost:no,exceptions:no},say,tell,dayOf);
 assert.deepEqual(l.map(x=>x.id),["assign","trips","checks"]);assert.equal(by(l,"assign").rows,null);assert.deepEqual(by(l,"checks").rows,[]);
});
test("an insurer shows its covers, requests and claims, by its number or its name",()=>{
 const l=ofInsurer("Ascoma","p1",{eligibility:ready([row("V1",{f1:"ascoma "}),row("V2",{f1:"Other"})]),preauth:ready([row("R1",{f1:"X"},{payer_id:"p1"})]),claims:ready([row("K1",{f1:"Ascoma",f2:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",amount:"9 000 XAF"})])},say,tell,dayOf);
 assert.deepEqual(l.map(x=>x.rows.map(r=>r.ref)),[["V1"],["R1"],["K1"]]);
 assert.equal(by(l,"claims").rows[0].cells[1],"","an internal number is not shown");
 const register=read("apps/web/components/drawn-support/register/connect-insurance.ts"),fleet=read("apps/web/components/drawn-support/register/connect-transport.ts");
 assert.match(register,/payers:\{\.\.\.payers,detail:insurerFile/);assert.match(fleet,/fleet:\{\.\.\.fleet,detail:vehicleFile/);
});
test("a claim already sent stays on the page of its insurer and opens where it stands; a resolved delay opens nothing",()=>{
 const own=(id,status)=>row(id,{f1:"Ascoma"},{status,payer_id:"p1"});
 const l=ofInsurer("Ascoma","p1",{eligibility:ready([]),preauth:ready([]),claims:{...ready([own("K1","DRAFT"),own("K2","SETTLED"),own("K3","CANCELLED")]),cut:true}},say,tell,dayOf);
 const c=by(l,"claims");assert.deepEqual(c.rows.map(r=>[r.ref,r.screen]),[["K1",undefined],["K2","submissions"],[undefined,undefined]]);assert.equal(c.cut,true,"a full read is said");
 const v=ofVehicle("LT 1",{assign:ready([]),trips:ready([]),checks:ready([]),tripcost:ready([]),exceptions:ready([row("E1",{f0:"LT 1"},{outcome:"RESOLVED"}),row("E2",{f0:"LT 1"})])},say,tell,dayOf);
 assert.deepEqual(by(v,"exceptions").rows.map(r=>r.ref),[undefined,"E2"]);
 const insurers=read("apps/web/components/drawn-support/register/connect-insurance.ts"),fleet=read("apps/web/components/drawn-support/register/connect-transport.ts");
 assert.match(insurers,/id==="claims"\?everyClaim:/);assert.match(fleet,/readExceptions\("ALL",100\)/);assert.match(fleet,/f0:short\(r\.trip_ref/);
 assert.match(read("apps/web/components/drawn-support/register/RegisterApp.tsx"),/rows:\[\.\.\.\(l\.cut\?/,"the print says it too");
 assert.match(read("apps/web/components/support-clinics/register/Workspace.tsx"),/rows:\[\.\.\.\(x\.note\?/,"the print of a machine keeps its notes");
});
test("every published template is found, however many documents were written since",async()=>{
 const page=(n,from)=>Array.from({length:n},(_,i)=>({id:"d"+(from+i),recordType:"DOCUMENT",status:"DOCUMENT_DRAFT",fields:{}}));
 const T={id:"t1",recordType:"TEMPLATE",status:"PUBLISHED",fields:{title:"Medical report / Rapport médical"}},asked=[];
 const all=await recordItems(async p=>{asked.push(p);return p.includes("offset=100")?[...page(3,100),T]:page(100,0);});
 assert.deepEqual(asked,["M31/items?limit=100","M31/items?limit=100&offset=100"]);assert.deepEqual(inUse(all,"TEMPLATE"),[T]);
 let calls=0;await recordItems(async()=>{calls++;return page(100,0);});assert.equal(calls,2,"a service without pages does not make an endless read");
 assert.equal(await recordItems(async()=>null),null);
 assert.equal(templateName("Medical report / Rapport médical","fr"),"Rapport médical");assert.equal(templateName("Referral","fr"),"Referral");
 assert.ok(sameTemplate("Medical report / Rapport médical","rapport médical"));assert.ok(!sameTemplate("Medical report / Rapport médical",""));
});
test("the document lists lead to the form with the chosen kind, for a job that may write documents",()=>{
 const box=read("apps/web/app/documents/DocumentsEntryPoint.tsx"),c=read("apps/web/components/records/connections-21.ts");
 assert.match(box,/can\("m31:create"\)===true/);assert.match(box,/pressFor\(WRITE,k\)/);assert.match(c,/createFor:\(about\)/);
 assert.equal(c.match(/\n \.\.\.documentPage/g).length,3,"the three document pages show versions, copies and history");
 assert.match(read("apps/web/app/api/operations/proxy/[...segments]/route.ts"),/path==="M31\/items"/);
});
test("the staff account prints and leads to the staff file; a device can be enrolled; a department names its staff",()=>{
 const a=read("apps/web/components/identity-and-access/admin-it/StaffAccounts.tsx");
 assert.match(a,/HR_PATH\.file\(link\.file!\)/);assert.match(a,/onClick=\{print\}/);
 assert.doesNotMatch(a.slice(a.indexOf("const print="),a.indexOf("const words:Record")),/one_time_password|password/i);
 assert.match(read("apps/web/lib/identity-and-access/admin-it/bindings/devices.ts"),/ENROLMENTS:Binding=\{forms:true/);
 assert.match(read("apps/web/components/identity-and-access/admin-it/Register.tsx"),/page==="devices"&&canCreate/);
 assert.match(read("apps/web/components/analytics/director/Departments.tsx"),/Staff of this department/);
});
