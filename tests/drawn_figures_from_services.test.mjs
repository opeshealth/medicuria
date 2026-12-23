// Drawn figures the services now send (23 December 2026): staff by sex, latest activity, identity documents, spent budgets, value of an issue note.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {activityLine} from "../apps/web/lib/hr/people/activity.ts";
import {bySex} from "../apps/web/lib/hr/people/report-figures.ts";
import {isAllowed,safeQuery} from "../apps/web/lib/hr/proxy-policy.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8"),U="123e4567-e89b-42d3-a456-426614174000";
test("staff by sex: women and men as drawn, and people not recorded are said in words",()=>{
 const rows=[{sex:"FEMALE"},{sex:"MALE"},{sex:"FEMALE"}];
 assert.deepEqual(bySex(rows,false),[["Female",2],["Male",1]]);
 assert.deepEqual(bySex([...rows,{sex:null}],true),[["Femmes",2],["Hommes",1],["Non renseigné",1]]);
 assert.deepEqual(bySex([],false),[]);
});
test("latest activity is written in words, in both languages, and shows no code",()=>{
 const x={id:U,type:"LEAVE",kind:null,reference:"1A2B3C4D",change:"APPROVED",at:"2026-12-22T08:00:00Z",byName:null},time=()=>"08:00";
 assert.deepEqual(activityLine(x,false,time,()=>undefined),{title:"Leave request · Approved",sub:"08:00 · a member of staff"});
 assert.deepEqual(activityLine({...x,byName:"A B"},true,time,()=>undefined),{title:"Demande de congé · Approbation",sub:"08:00 · A B"});
 // The first signs of an internal number are left out; a reference with a name of its own is kept.
 assert.equal(activityLine({...x,reference:"L-2026-014"},false,time,()=>undefined).title,"Leave request L-2026-014 · Approved");
 assert.match(activityLine({...x,type:"STAFFRECORD",kind:"missions"},false,time,k=>k==="missions"?"Mission":undefined).title,/^Mission /);
 assert.match(activityLine({...x,type:"SOMETHING_NEW"},false,time,()=>undefined).title,/^HR record /);
});
test("the HR proxy passes the new reads and nothing more",()=>{
 for(const p of ["activity",`staff/${U}/pay-file`,`staff/${U}/onboarding-identity`]){assert.ok(isAllowed("GET",p),p);assert.ok(!isAllowed("POST",p),p);}
 assert.ok(!isAllowed("GET","staff/x/pay-file"));
 assert.equal(safeQuery(new URLSearchParams("page=0&includeSex=true"),"staff").get("includeSex"),"true");
 assert.equal(safeQuery(new URLSearchParams("includeSex=yes"),"staff"),null);
 assert.equal(safeQuery(new URLSearchParams("includeSex=true"),"staff-directory"),null);
});
test("the pages read the figures from the services and never write 0 for a figure that is not known",()=>{
 const stock=read("apps/web/components/stock-office/StockDrawnPages.tsx"),file=read("apps/web/components/hr/people/StaffFile.tsx"),home=read("apps/web/components/hr/people/Home.tsx");
 assert.match(stock,/r\.spentMinor != null \? money\(r\.spentMinor/);assert.match(stock,/r\.issuedValueMinor != null \? money\(r\.issuedValueMinor/);
 assert.match(stock,/"Nothing received"/);assert.match(stock,/"Cost not recorded"/);
 assert.match(file,/<PayCards s=\{s\}\/>/);assert.match(file,/The medical profile is held by the health service/);
 assert.match(home,/if\(!hr\)return;/);
});
test("the contracts describe the new fields",()=>{
 const get=(f,p)=>JSON.parse(read("contracts/openapi/"+f)).paths[p].get.responses["200"].content["application/json"].schema.items.properties;
 assert.ok(get("medicuria-m21-procurement-routes-v1.json","/api/v1/operations/M21/procurement/office/budgets").spentMinor.type.includes("null"));
 assert.ok(get("medicuria-operations-m22-stores-v1.json","/api/v1/operations/M22/stores/office/items-overview").lot);
 assert.ok(JSON.parse(read("contracts/openapi/medicuria-operations-m22-stock-requests-v1.json")).components.schemas.StockRequestSummary.properties.issuedValueMinor);
});
