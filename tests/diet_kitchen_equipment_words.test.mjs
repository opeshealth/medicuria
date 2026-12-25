/** The words and numbers of the diet, kitchen and equipment registers (drawing 18): portions counted once, French on a French page, never a code. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pairOf,said,joined,portionCount,specialDiets,faultOf} from "../apps/web/lib/support-clinics/words-18.ts";
import {caseWords} from "../apps/web/lib/programmes/drawn/cases.ts";
import {lg} from "../apps/web/components/support-clinics/register/text.ts";
const file=n=>readFileSync(new URL("../apps/web/components/support-clinics/"+n,import.meta.url),"utf8");

test("the kitchen cooks each meal once: the service's three counts are not added up",()=>{
 const p={"REGULAR/NORMAL":4,"DIABETIC/SOFT":2,"DIET:REGULAR":4,"DIET:DIABETIC":2,TOTAL:6};
 assert.equal(portionCount(p),6);
 assert.equal(portionCount({"DIET:REGULAR":4,"DIET:DIABETIC":2,"REGULAR/NORMAL":6}),6,"without the total, by diet only");
 assert.equal(portionCount(null),0);
 assert.match(lg(specialDiets(p),"en"),/^Diabetic 2$/);
 assert.notEqual(lg(specialDiets(p),"fr"),lg(specialDiets(p),"en"));
});
test("codes become words in both languages, and joined values never mix them",()=>{
 assert.equal(pairOf("equipment","SCRAP")[1],"Mise au rebut");
 assert.equal(said("diet",null),"");
 const v=joined([said("meal","LUNCH"),"Ward A",""]," · ");
 assert.equal(lg(v,"en"),"Lunch · Ward A");
 assert.equal(lg(v,"fr"),"Déjeuner · Ward A");
});
test("a finished work order still shows the fault, not the findings",()=>{
 assert.equal(faultOf("Pump 4: no power","Fuse changed","Pump 4",true),"no power");
 assert.equal(faultOf("Pump 4: no power","No power since the morning","Pump 4",false),"No power since the morning");
});
test("the register reads the service's own names and asks no codes",()=>{
 const src=file("connections-18.ts");
 assert.ok(!/x\.(ward_code|meal_type|original_item_code)/.test(src));
 assert.ok(!src.includes("role code"));
 assert.ok(src.includes('"incident_escalation_roles"'));
 assert.ok(src.includes('settled:["OK"]'),"equipment in service is not waiting work");
 assert.ok(file("register/Workspace.tsx").includes("settled?.includes(r.state)"));
});
test("a programme line names the person of its case, not the reference",()=>{
 const list=[{id:"c1",value:"c1",patient:"p1",what:"",at:"2026-12-20",state:""},{id:"c2",value:"MAL-7",patient:"",what:"Cluster",at:"",state:""}];
 const name=p=>p==="p1"?"Ada T":"",day=d=>d.split("-").reverse().join("/");
 assert.equal(caseWords(list,"c1",name,day),"Ada T · 20/12/2026");
 assert.equal(caseWords(list,"MAL-7",name,day),"Cluster");
 assert.equal(caseWords(list,"other",name,day),null,"a case that was not read keeps its reference");
});
