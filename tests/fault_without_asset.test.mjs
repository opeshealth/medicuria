// Launch test of 28 December 2026, EQ1: a fault of a room or of a thing that is not a registered machine (a leaking tap, a broken light) can be
// reported from "Report a fault". The operations service already keeps such a fault as an M23 FACILITY_REQUEST (place and description, no asset);
// the web form now offers it. Source-text checks; line ends are normalised because CI reads the files on Linux.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const root=new URL("../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8").replace(/\r\n/g,"\n");
const c=read("apps/web/components/support-clinics/connections-18.ts"),http=read("apps/web/components/support-clinics/register/http.ts");
const catalog=read("services/operations-core/src/main/java/org/medicuria/operations/domain/ModuleCatalog.java");

test("EQ1: the asset list always offers \"not in the equipment list\", in English and French, and a place can be written",()=>{
 assert.match(c,/const NOT_LISTED=\["Not in the equipment list \(room, tap, light, door\)","Hors liste des équipements \(salle, robinet, lampe, porte\)"\] as const;/);
 assert.match(c,/fd\("f0","Asset","Équipement","select",true,\[\.\.\.assetsIn,NOT_LISTED\]\)/);
 assert.match(c,/fd\("place","Place \(room, ward\) when it is not in the list","Lieu \(salle, service\) si hors liste","text",false\)/);
 assert.ok(!c.includes("add the machine in the equipment register first"),"the form no longer sends the person away when the register is empty");
});

test("EQ1: without an asset the place and the description are required, and a facility request is sent, never a work order without a machine",()=>{
 const create=c.slice(c.indexOf("if(v.f0===NOT_LISTED[0]){"),c.indexOf("const a=opsPick.get(v.f0??\"\");"));
 assert.ok(create.length>0);
 assert.match(create,/if\(!refOf\(v\.place\?\?""\)\)return bad\("fault_place_required"\);/);
 assert.match(create,/if\(!trim\(v\.f1\)\)return bad\("invalid_work_order"\);/);
 assert.match(create,/recordType:"FACILITY_REQUEST"/);
 assert.match(create,/locationRef:v\.place,description:v\.f1/);
 assert.ok(!create.includes("assetRef"));
 for(const k of ["fault_place_required","fault_kind_required","fault_work_required"])assert.match(http,new RegExp("  "+k+":\\[\"[^\"]+\",\"[^\"]+\"\\],"),k+" is said in both languages");
});

test("EQ1: such a fault stands in the same list and has its own steps; the steps of a machine repair are not offered on it",()=>{
 assert.match(c,/all\.filter\(i=>i\.recordType==="WORK_ORDER"\|\|isFault\(i\)\)/);
 assert.match(c,/const NOT_FOR_FAULT=\["a1","a2","a4","a5","part","cost","paper"\],ONLY_FOR_FAULT=\["close","reopen","cancel"\];/);
 assert.match(c,/without:NOT_FOR_FAULT/);assert.match(c,/without:ONLY_FOR_FAULT/);
 for(const step of ["TRIAGE_REQUEST","ASSIGN_REQUEST","RESOLVE_REQUEST","CLOSE_REQUEST","REOPEN_REQUEST","CANCEL_REQUEST"]){
  assert.ok(c.includes("\""+step+"\""),step+" is sent by the web");
  assert.ok(catalog.includes("\""+step+"\""),step+" is a step of the service");
 }
 // Closing is the second person's step: said on the form, enforced by the service (check).
 assert.match(c,/faultStep\("close","Close the fault","Clore la panne","check","PENDING","DONE",true\)/);
 assert.match(catalog,/check\("FACILITY_RESOLVED","CLOSE_REQUEST","FACILITY_CLOSED","m23:maintenance"\)/);
});

test("EQ1: every state of a facility request has a state of the drawing",()=>{
 const states=[...catalog.matchAll(/"(FACILITY_[A-Z]+)"/g)].map(m=>m[1]).filter(x=>x!=="FACILITY_REQUEST");
 assert.ok(states.length>=6);
 const map=c.match(/const FAULT_STATE:Record<string,string>=\{([^}]+)\}/)[1];
 for(const s of new Set(states))assert.ok(map.includes(s+":"),s);
});
