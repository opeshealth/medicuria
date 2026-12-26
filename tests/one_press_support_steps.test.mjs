/** Second list of the support pages: a case is opened with a named disease, a malaria dose is on the child's record once, long lists tell their whole length, and the insurer's answer waits for the finance manager. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {already,cardAnswer,doseBody,malariaDoses,malariaName,onCard} from "../apps/web/lib/programmes/drawn/child-vaccines.ts";
import {diseaseField} from "../apps/web/lib/programmes/drawn/diseases.ts";
import {SPEC17} from "../apps/web/components/drawn-support/register/spec17.ts";
const web=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");

const line=(dose,day,more={})=>({recordId:"r"+dose+day,patientId:"p",vaccine:"RTS,S",doseNumber:dose,lot:"L1",givenOn:day,nextDueOn:null,givenElsewhere:false,note:null,reaction:null,errorReason:null,...more});
const form={f0:"p",f1:"2",f2:" LOT9 ",f3:"2026-12-24",f4:"",f5:""};
test("the child's record: malaria doses only, the last first, nothing entered in error",()=>{
 const card={items:[line(1,"2026-10-01"),line(2,"2026-11-01",{errorReason:"wrong child"}),line(1,"2026-09-01",{vaccine:"BCG"}),line(3,"2026-12-01")],atBirth:[],calendar:[]};
 assert.deepEqual(malariaDoses(card).map(x=>x.doseNumber),[3,1]);
 assert.equal(onCard(card,"2"),null);assert.equal(onCard(card,"1").givenOn,"2026-10-01");assert.equal(onCard(card,""),null);assert.equal(onCard(null,"1"),null);
 assert.equal(malariaName(card),"RTS,S");assert.equal(malariaName({items:[],atBirth:[],calendar:[{vaccine:"PALUDISME R21",doseNumber:1,dueAgeDays:180}]}),"PALUDISME R21");
});
test("one dose is written on the record once",()=>{
 const card={items:[line(2,"2026-12-24")],atBirth:[],calendar:[]},none={items:[],atBirth:[],calendar:[]};
 assert.equal(already(none,form,[]),"new");
 assert.equal(already(card,form,[]),"line");
 assert.equal(already({...card,items:[line(2,"2026-11-24")]},form,[]),"twice");
 assert.equal(already(none,form,[{patientRef:"p",v:{f1:"2"}}]),"twice");
 assert.equal(already(none,form,[{patientRef:"other",v:{f1:"2"}},{patientRef:"p",v:{f1:"1"}}]),"new");
 assert.deepEqual(doseBody(form,none),{vaccine:"MALARIA",doseNumber:2,givenOn:"2026-12-24",lot:"LOT9",givenElsewhere:false,nextDueOn:null,note:null});
 for(const k of ["f0","f1","f2","f3"])assert.equal(doseBody({...form,[k]:""},none),null,k);
});
test("the answer of the record: a refusal never looks saved, and a job without the right is told apart",()=>{
 assert.equal(cardAnswer({ok:true,status:201}),"saved");assert.equal(cardAnswer({ok:false,status:409,error:"already_recorded"}),"twice");
 assert.equal(cardAnswer({ok:false,status:403,error:"permission_denied"}),"apart");assert.equal(cardAnswer({ok:false,status:0,error:"offline"}),"failed");
 assert.match(web("components/programmes/drawn/ChildVaccineCard.tsx"),/This does not mean that no dose was given/);
});
test("a case is opened for an approved disease, never a guessed one",()=>{
 const all=[{code:"MALARIA",status:"ACTIVE",labelEn:"Malaria",labelFr:"Paludisme",programmes:["MAL"]},{code:"CHOLERA",status:"ACTIVE",labelEn:"Cholera",labelFr:"Choléra",programmes:[]},{code:"OLD",status:"DRAFT",labelEn:"Old"}];
 const a=diseaseField(all,"signals",{v:{f1:"choléra"}});
 assert.deepEqual(a.field.opts,["Cholera|Choléra","Malaria|Paludisme"]);assert.equal(a.codes[a.first],"CHOLERA");
 assert.equal(diseaseField(all,"signals",{v:{f1:"fever"}}).first,"");
 const lab=diseaseField(all,"labreview",{v:{}});assert.deepEqual(lab.field.opts,["Malaria|Paludisme"]);assert.equal(lab.codes[lab.first],"MALARIA");
 assert.equal(diseaseField([],"signals",{v:{}}).field,null);
});
test("long lists: the whole number is the service's, and Next is offered",()=>{
 const w=web("components/support-clinics/register/Workspace.tsx"),c=web("components/support-clinics/connections-18.ts");
 assert.match(w,/w\.firstOf\(read\.rows\.length,read\.total\)/);assert.match(w,/w\.next/);
 assert.equal((c.match(/list:env=>nutList</g)??[]).length,6);
 assert.match(web("components/programmes/drawn/Register.tsx"),/source\.next/);
});
test("15-I01: without the right there is no button, and the row names who is waited for",()=>{
 const t=web("components/drawn-support/register/connect-insurance.ts"),app=web("components/drawn-support/register/RegisterApp.tsx");
 assert.match(t,/Waiting for the finance manager/);assert.match(t,/En attente du responsable financier/);
 // Since V1300 of the insurance service the officer who asked chases the payer (tracking a0), and all three steps of a submission are the officer's.
 // Every step named there exists in the drawing: a renamed step would show its button again.
 for(const [id,steps] of [["preauth",["a1","a2"]],["tracking",["a1"]],["submissions",["a0","a1","a2"]]]){
  assert.match(t,new RegExp(" "+id+":\\{waits:\\{may:\"[a-zA-Z]+\",steps:"+JSON.stringify(steps).replace(/[[\]]/g,"\\$&")));
  const scr=SPEC17.screens[id]??Object.values(SPEC17.screens).find(s=>s.id===id);
  for(const s of steps)assert.ok(scr.acts.some(a=>a.id===s),id+"/"+s);
 }
 assert.match(app,/!waited\?\.steps\.includes\(a\.id\)/);
});
