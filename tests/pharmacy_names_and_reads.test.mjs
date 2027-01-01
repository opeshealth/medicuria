// Pharmacy training faults (22 December 2026): a medicine without a name still says which medicine it is (T13), and a read that failed
// asks again by itself and keeps saying it could not be read, never "empty" (T35).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {medicineLabel} from "../apps/web/lib/pharmacy/medicine-names.mjs";
import {keepReading,mayReadAgain,nextReadDelay} from "../apps/web/lib/pharmacy/keep-reading.mjs";
const web="apps/web/",read=p=>readFileSync(new URL("../"+web+p,import.meta.url),"utf8");
const A="6F1C2A3B-1D2E-4F50-8A1B-1234567890AB",B="77AA2A3B-1D2E-4F50-8A1B-1234567890AB";

test("a medicine found in the list shows its name, whatever the case of its code",()=>{
 assert.equal(medicineLabel({[A.toLowerCase()]:"Testamol 500 mg"},A,"ready","en"),"Testamol 500 mg");
});
test("a medicine whose name cannot be found shows its code and says so; two of them stay apart",()=>{
 for(const lang of ["en","fr"])for(const state of ["reading","ready","failed","refused"]){
  const a=medicineLabel({},A,state,lang),b=medicineLabel({},B,state,lang);
  assert.match(a,/^Code 6F1C2A3B ?: \S/,lang+" "+state);assert.notEqual(a,b);assert.doesNotMatch(a,/…$/);
 }
 assert.notEqual(medicineLabel({},A,"ready","en"),medicineLabel({},A,"failed","en"),"not in the list is not the same as not read");
 assert.notEqual(medicineLabel({},A,"ready","en"),medicineLabel({},A,"ready","fr"));
});
test("a plain product code is shown as it is; no code is a dash",()=>{
 assert.equal(medicineLabel({},"TEST_500","ready","en"),"TEST_500");assert.equal(medicineLabel({},null,"ready","en"),"—");
});

test("only an outage is read again; a refusal is an answer",()=>{
 for(const [status,error] of [[0,"pharmacy_unavailable"],[502,""],[503,"invalid_response"],[504,""],[500,""],[429,""]])assert.equal(mayReadAgain(status,error),true,String(status));
 for(const [status,error] of [[401,""],[403,"permission_denied"],[404,""],[400,""],[503,"module_not_authorized"],[503,"cell_not_integrated"]])assert.equal(mayReadAgain(status,error),false,status+error);
 assert.ok(nextReadDelay(0)<=5000);assert.ok(nextReadDelay(50)<=30000&&nextReadDelay(50)>=nextReadDelay(0));
});
test("a failed read says so, asks again until it answers, and stops when the page is left",async()=>{
 const seen=[],waits=[];let next;const schedule=(f,ms)=>{next=f;waits.push(ms);return 1;};
 const answers=[null,null,["row"]];
 keepReading(async()=>answers.shift(),{mayRetry:()=>true,onValue:v=>seen.push(v),onFailed:()=>seen.push("failed"),schedule,cancel:()=>{}});
 await new Promise(r=>setImmediate(r));await next();await next();
 assert.deepEqual(seen,["failed","failed",["row"]]);assert.equal(waits.length,2);
 const refused=[];keepReading(async()=>null,{mayRetry:()=>false,onValue:()=>{},onFailed:()=>refused.push(1),schedule:()=>assert.fail("a refusal is not asked again"),cancel:()=>{}});
 await new Promise(r=>setImmediate(r));assert.equal(refused.length,1);
 let cancelled=false;const stop=keepReading(async()=>null,{mayRetry:()=>true,onValue:()=>{},onFailed:()=>{},schedule:()=>7,cancel:id=>{cancelled=id===7;}});
 await new Promise(r=>setImmediate(r));stop();assert.equal(cancelled,true);
});

test("the pharmacy lists tell a failed read from an empty one, and both page families ask again",()=>{
 const kit=read("components/pharmacy/drawn/kit.tsx"),pages=read("components/pharmacy/drawn/PharmacyDrawnPages.tsx"),detail=read("components/pharmacy/PharmacyDetailPages.tsx");
 assert.match(kit,/keepReading</);assert.match(detail,/keepReading</);
 assert.match(kit,/given==="failed"/,"the list has its own words for a failed read");
 assert.doesNotMatch(pages,/<List rows=\{(?:exceptions|rows)\} keyOf=\{[ec]=>/,"the raw read reaches the list, so a failure is not shown as loading");
});
test("the pharmacy home: medicine names come from the whole list and the page is laid out at its size before it is seen",()=>{
 const home=read("components/dashboards/diagnostics/DiagnosticsDashboard.tsx"),css=read("components/dashboards/diagnostics/pharmacy-home.module.css");
 assert.match(home,/function useDrawnZoom[\s\S]{0,400}useLayoutEffect/);
 assert.match(css,/container-type:inline-size/);// Owner, 28 December 2026: the page is no longer zoomed to the window; the cards take the width of the home (.phFit) and any zoom is held at 1.
 assert.doesNotMatch(css,/zoom:clamp/);assert.match(css,/\.phCanvas\{grid-template-columns:repeat\(24,minmax\(0,1fr\)\);width:auto;height:auto;zoom:1!important\}/);
 assert.match(css,/\.phHome \.phQuick \.phQTile:nth-child\(n\)\{width:auto/,"equal tiles where nothing is drawn");
});
