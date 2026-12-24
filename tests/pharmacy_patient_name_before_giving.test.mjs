// A medicine is never given under a title without the patient's name (demo fault of 22 December 2026).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {rememberPatientNumbers} from "../apps/web/lib/registry/patient-number.mjs";
import {holdForName,patientNameOf,patientTitle} from "../apps/web/lib/pharmacy/patient-name.mjs";
const web="../apps/web/components/",read=p=>readFileSync(new URL(web+p,import.meta.url),"utf8");
const ID="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

test("the registry's answer decides: a name, no name recorded, refused, or not read",()=>{
 assert.deepEqual(patientNameOf({legalName:" Test Patient "}),{state:"known",name:"Test Patient"});
 assert.deepEqual(patientNameOf({legalName:null}),{state:"unrecorded",name:""});
 assert.deepEqual(patientNameOf(null),{state:"refused",name:""});assert.deepEqual(patientNameOf(undefined),{state:"failed",name:""});
});
test("the give button waits until the name is known, and says why",()=>{
 globalThis.window??={};rememberPatientNumbers({patientId:ID,patientNumber:"SPH-0000123"});delete globalThis.window;
 for(const lang of ["en","fr"]){
  const w=["reading","failed","refused"].map(s=>holdForName(s,lang));
  assert.ok(w.every(Boolean));assert.equal(new Set(w).size,3);
  // An unidentified emergency patient has no name to wait for: the title says so and care is not stopped.
  assert.equal(holdForName("known",lang),"");assert.equal(holdForName("unrecorded",lang),"");
  assert.equal(patientTitle({state:"known",name:"Test Patient"},ID,lang),"Test Patient · SPH-0000123");
  for(const state of ["reading","failed","refused","unrecorded"]){const t=patientTitle({state,name:""},ID,lang);assert.match(t,/\p{L}{4,}.* · SPH-0000123$/u);}
 }
});
test("every step of the dispense drawer holds for the name, and the title follows it",()=>{
 const d=read("pharmacy/drawn/dispense.tsx"),rx=read("pharmacy/drawn/RxDrawers.tsx"),pages=read("pharmacy/drawn/PharmacyDrawnPages.tsx");
 assert.equal(d.match(/if\(nameHold\)return setErr\(nameHold\);/g)?.length,3,"give, second check and hand over");
 assert.equal(d.match(/off=\{nameHold\|\|/g)?.length,4,"the three buttons and the printed instructions");
 assert.match(rx,/<PatientOf r=\{r\}\/>/);assert.doesNotMatch(rx,/const who=nameOf/);
 assert.match(pages,/title:<>\{drawerTitle\(st,say\)\} · <PatientOf r=\{r\}\/><\/>/);
});
test("the queue pills of the pharmacy home use the shared 14px type below the drawn page",()=>{
 const css=read("dashboards/diagnostics/pharmacy-home.module.css"),small=css.slice(css.indexOf("@media(max-width:1199px)"));
 // Four classes: globals.css sets the drawn .pill with three classes and one element, and that rule won over a lighter one on 23 December.
 for(const pill of ["pillP","pillS","pillA"])assert.match(small,new RegExp("\\.phHome (?:\\."+pill+"){3,}[,{][^}]*font-size:var\\(--type-helper\\)"),pill);
});
