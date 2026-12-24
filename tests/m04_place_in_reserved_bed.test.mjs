// Bed board, "Place the patient in this bed": the service answers bed_not_proposed when the bed was not first reserved for the admission.
// One press reserves the bed and places the patient. A bed held for another visit is refused, and a reservation made by a press whose
// placing is then refused is released again; never after a lost reply, and never a reservation that was there before.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {heldForAnother,oneAtATime,placeInBed} from "../apps/web/lib/beds/place-in-bed.mjs";

const OK={ok:true,status:200,code:""},NOT={ok:false,status:409,code:"bed_not_proposed"};
const no=(status,code)=>({ok:false,status,code});
const run=async(answers,{why="",held=false,releaseWhy=""}={})=>{
 const steps=[];
 const out=await placeInBed({
  held:async()=>held,
  place:async()=>{steps.push("place");return answers.shift();},
  reserve:async()=>{steps.push("reserve");return why?{why}:{why:"",revision:8};},
  release:async revision=>{steps.push("release@"+revision);return releaseWhy;}});
 return {steps,out};
};

test("a bed already reserved for the admission is given at once",async()=>{
 const r=await run([OK]);assert.deepEqual(r.steps,["place"]);assert.equal(r.out.ok,true);assert.equal(r.out.reservation,"");
});
test("a bed not yet reserved is reserved, then given, in the same press",async()=>{
 const r=await run([NOT,OK]);assert.deepEqual(r.steps,["place","reserve","place"]);assert.equal(r.out.ok,true);assert.equal(r.out.reservation,"");
});
test("a refused reservation places nobody, releases nothing and gives its own reason",async()=>{
 const r=await run([NOT],{why:"A bed is already reserved for this admission."});
 assert.deepEqual(r.steps,["place","reserve"]);assert.equal(r.out.ok,false);assert.equal(r.out.why,"A bed is already reserved for this admission.");
});
test("a bed held for another visit is neither reserved nor given",async()=>{
 const r=await run([OK],{held:true});assert.deepEqual(r.steps,[]);assert.equal(r.out.ok,false);assert.equal(r.out.code,"bed_reserved");
 const bed={reservation:{encounterId:"AAAA",patientId:"p"}};
 assert.equal(heldForAnother(bed,"bbbb"),true);assert.equal(heldForAnother(bed,"aaaa"),false,"the same visit goes on, whatever the letter case");
 assert.equal(heldForAnother({reservation:null},"bbbb"),false);assert.equal(heldForAnother({},"bbbb"),false);assert.equal(heldForAnother(null,"bbbb"),false);
});
test("a refusal after this press reserved the bed releases that reservation, once, at the revision it made",async()=>{
 for(const a of [no(409,"bed_not_clean"),no(409,"bed_occupied"),no(403,"ward_privilege_required"),NOT]){
  const r=await run([NOT,a]);assert.deepEqual(r.steps,["place","reserve","place","release@8"],a.code);
  assert.equal(r.out.ok,false);assert.equal(r.out.code,a.code);assert.equal(r.out.reservation,"released");
 }
});
test("a release that fails says the bed is still reserved",async()=>{
 const r=await run([NOT,no(409,"bed_not_clean")],{releaseWhy:"refused"});assert.equal(r.out.reservation,"kept");assert.equal(r.out.code,"bed_not_clean");
});
test("a lost reply, a server fault or an ended sign-in never releases the reservation",async()=>{
 for(const a of [no(0,"unavailable"),no(500,"x"),no(503,"unavailable"),no(401,"sign_in"),no(408,"x"),no(429,"x")]){
  const r=await run([NOT,a]);assert.deepEqual(r.steps,["place","reserve","place"],String(a.status));assert.equal(r.out.reservation,"kept");
 }
});
test("a reservation that was there before this press is never released",async()=>{
 for(const a of [no(409,"bed_not_clean"),no(409,"bed_occupied"),no(0,"unavailable")]){
  const r=await run([a]);assert.deepEqual(r.steps,["place"]);assert.equal(r.out.reservation,"");assert.equal(r.out.code,a.code);
 }
});
test("a double press runs once; the next press runs again, also after a failure",async()=>{
 const once=oneAtATime();let runs=0,open;const gate=new Promise(r=>{open=r;});
 const a=once(async()=>{runs++;await gate;}),b=once(async()=>{runs++;});
 await b;assert.equal(runs,1);open();await a;
 await assert.rejects(once(async()=>{runs++;throw new Error("x");}));
 await once(async()=>{runs++;});assert.equal(runs,3);
});

const board=readFileSync("apps/web/components/beds/BedBoard.tsx","utf8");
const part=(from,to)=>{const a=board.indexOf(from),b=board.indexOf(to,a);assert.ok(a>0&&b>a,from);return board.slice(a,b);};
test("the bed board places through it, with one command id per intent and one press at a time",()=>{
 const assign=part("const assign=","const release=");
 assert.match(assign,/placeInBed\(/);assert.match(assign,/reserveBed\(/);assert.match(assign,/commandFor\(intent\)/);assert.match(assign,/oncePressed\.current\(/);
 assert.match(part("const reserve=","const assign="),/oncePressed\.current\(/);
 assert.doesNotMatch(board,/commandId:uuidV4\(\)/);
});
test("a bed held for an admission is shown as reserved, is not counted as free, and is refused to another visit",()=>{
 assert.match(part("const stateOf=","\n"),/reservation\?t\.reservedState/);
 assert.match(part("const bedKind=","\n"),/reservation\?"reserved"/);
 assert.match(board,/reservedState:"Reserved"/);assert.match(board,/reservedState:"Réservé"/);
 assert.match(part("const assignWhy=","\n"),/heldElsewhere/);assert.match(part("const transferWhy=","\n"),/heldElsewhere/);
 // The board is read again before anything is written: the bed may have been reserved since the page was opened.
 assert.match(part("const assign=","const release="),/held:/);
});
test("no right to reserve names who can; a bed reserved elsewhere can be released from the board",()=>{
 const reserve=part("const reserveBed=","const reserve=");
 assert.match(reserve,/r\.status===403\)return \{why:t\.whoReserves\}/);
 assert.match(board,/whoReserves:"[^"]*doctor or the ward manager/);assert.match(board,/whoReserves:"[^"]*médecin ou le responsable du service/);
 const free=part("const releaseReservation=","const release=");
 assert.match(free,/encounter\.release_bed_proposal/);assert.match(free,/await ask\(/);assert.match(free,/releaseElsewhere=\(\)=>releaseReservation\(/);assert.match(free,/status===403\?t\.whoReserves/);
});
test("a bed held for another patient can be released on the board by whoever has the right, so a forgotten reservation blocks nobody for good",()=>{
 const free=part("const releaseReservation=","const release=");
 assert.match(free,/oncePressed\.current\(/);assert.match(free,/reservation\.patientId/);assert.match(free,/releaseReservation\(/);
 assert.equal(board.match(/onClick=\{\(\)=>void releaseHeld\(\)\}/g)?.length,2,"in the bed's sheet and in the form that refuses the bed");
});
test("the doctor's Inpatients page places through the same rules, with one command id per intent",()=>{
 const page=readFileSync("apps/web/components/dashboards/doctor/drawn/DoctorInpatients.tsx","utf8");
 const a=page.indexOf("const bedAssign="),b=page.indexOf("const bedReserve=",a),c=page.indexOf("const freshBoards=",b);
 const assign=page.slice(a,b);assert.ok(a>0&&b>a&&c>b);
 assert.match(assign,/placeInBed\(/);assert.match(assign,/held:/);assert.match(assign,/encounter\.release_bed_proposal/);
 assert.match(assign,/commandId:encounters\.id\(key\)/);assert.match(assign,/encounters\.done\(key\)/);assert.doesNotMatch(assign,/uuidV4\(\)/);
 assert.match(assign,/adtCommand\(patient,encounter,"encounter\.release_bed_proposal",\{\},encounters,revision\)/,"only the reservation made in this press");
 assert.match(page.slice(b,c),/await heldNow\(/);assert.match(page,/const heldNow=[^]{0,700}heldForAnother\(/);
});
