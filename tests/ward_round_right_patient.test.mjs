// Ward round, repairs before going live (25 December 2026): a round names the stay the page showed, so it can never go into the record of the next
// patient in the bed; typed text stays when the patient leaves the bed; a reading held for a second person is seen; the transfer note is kept.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as wr from "../apps/web/components/nursing/ward-round.mjs";
import {serverMessage} from "../apps/web/lib/clinical/server-message.ts";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const A={bedId:"1",bed:"3",patientId:"a",encounterId:"ea"},B={bedId:"1",bed:"3",patientId:"b",encounterId:"eb"};

test("every page that records a round names the stay it showed",()=>{
 for(const f of ["components/nursing/WardRoundNote.tsx","lib/nursing/vital-round.ts","components/beds/WardRoundsPanel.tsx","components/wards-maternity/InpatientRecord.tsx"]){
  const s=read("apps/web/"+f),posts=s.split('"POST","rounds/"').slice(1);
  assert.ok(posts.length,f);for(const p of posts)assert.match(p.slice(0,420),/encounterId/,f);
 }
});
test("the service refuses a round for another occupant, and still takes one from an older page",()=>{
 const j=read("services/clinical-core/src/main/java/org/medicuria/facility/WardBoardJdbc.java"),h=read("services/clinical-core/src/main/java/org/medicuria/facility/BedOccupancyHttpHandler.java");
 assert.match(j,/round\.encounter\(\)!=null&&!round\.encounter\(\)\.equals\(encounter\)\)throw new BedOccupancyJdbc\.Refused\("bed_occupant_changed"\)/);
 assert.match(h,/"bed_occupant_changed"[^;]*->409/);
 const op=JSON.parse(read("contracts/openapi/medicuria-m04-bed-occupancy-v1.json")).paths["/api/v1/clinical/wards/{wardId}/rounds"].post,schema=op.requestBody.content["application/json"].schema;
 assert.equal(schema.properties.encounterId.format,"uuid");assert.ok(!schema.required.includes("encounterId"));assert.match(op.responses["409"].description,/bed_occupant_changed/);
});
test("the refusal says what happened, in English and French",()=>{
 assert.match(serverMessage("bed_occupant_changed","en"),/another patient.*Nothing was saved/s);
 assert.match(serverMessage("bed_occupant_changed","fr"),/autre patient.*Rien n’a été enregistré/s);
});
test("the open patient stays open when he leaves the bed; somebody else's bed is never taken over",()=>{
 let h=wr.bedInHand([A],"a",null);assert.deepEqual(h,{bed:A,left:false});
 h=wr.bedInHand([B],"a",h.bed);assert.deepEqual(h,{bed:A,left:true},"the bed now holds somebody else");
 h=wr.bedInHand([],"a",A);assert.deepEqual(h,{bed:A,left:true});
 const moved={...A,bedId:"2",bed:"4"};assert.deepEqual(wr.bedInHand([moved],"a",A),{bed:moved,left:false},"moved inside the ward");
 assert.deepEqual(wr.bedInHand([{...A,encounterId:"new"}],"a",A),{bed:A,left:true},"a new stay is not the one that was open");
 assert.deepEqual(wr.bedInHand([A],null,A),{bed:null,left:false});assert.deepEqual(wr.bedInHand([B],"a",null),{bed:null,left:false});
});
test("a held reading is not in the line of what was saved",()=>{
 const v={temp:"36.8",sbp:"120",dbp:"80",hr:"190",rr:"16",spo2:"97",avpu:"A",onO2:true};
 assert.deepEqual(wr.withoutHeld("vitals",v,["HEART_RATE"]),{...v,hr:""});
 assert.deepEqual(wr.withoutHeld("vitals",v,["SPO2_ON_OXYGEN","CONSCIOUSNESS_AVPU"]),{...v,spo2:"",avpu:""});
 assert.deepEqual(wr.withoutHeld("fluids",{oral:"200",urine:"350"},["URINE_OUTPUT"]),{oral:"200",urine:""});
 assert.equal(wr.withoutHeld("vitals",v,[]),v);
 // every code the round can send has its field
 for(const [k,x] of [["vitals",v],["vitals",{...v,onO2:false}],["pain",{score:"3"}],["oxygen",{device:"MASK",flow:"4",spo2:"92"}],["glucose",{value:"5"}],["fluids",{oral:"1",iv:"2",urine:"3",other:"4"}]])
  for(const e of wr.observationEntries(k,x).entries)assert.notDeepEqual(wr.withoutHeld(k,x,[e.code]),x,k+" "+e.code);
});
test("held words and a round that was not noted are shown, and the round does not go on",()=>{
 const s=read("apps/web/components/nursing/WardRound.tsx");
 assert.match(s,/w\.worrying\|\|w\.unread\|\|!!left/);assert.match(s,/status===toSee/);assert.match(s,/bedInHand\(/);
});
test("the transfer form is not made anew when the free beds arrive",()=>{
 const s=read("apps/web/components/wards-maternity/InpatientRecord.tsx");
 assert.doesNotMatch(s,/"-beds"/);assert.match(s,/freeBeds===null/);
});
test("text typed about a transfusion and not sent stops the round, as an unsaved note does",async()=>{
 const {registerHooks}=await import("node:module");
 registerHooks({resolve(spec,ctx,next){try{return next(spec,ctx);}catch(e){if(spec.startsWith("."))return next(spec+".ts",ctx);throw e;}}});
 const {transfusionTyped}=await import("../apps/web/lib/blood-bank/bedside.ts");
 const none={observation:"",volume:"",category:"",severity:"",onset:"",stopped:"",note:"",signs:[]},running={state:"ADMINISTERED",reservation:{reactionOpen:false}},open={state:"ADMINISTERED",reservation:{reactionOpen:true}};
 assert.equal(transfusionTyped(running,none),"");assert.equal(transfusionTyped(running,{...none,note:"  "}),"");
 for(const [k,v,id] of [["note","Shivering","tx-rxnote"],["category","ALLERGIC","tx-rxcat"],["severity","SEVERE","tx-rxsev"],["onset","2026-12-26T10:00","tx-rxon"],["stopped","yes","tx-rxstop"],["signs",["FEVER"],"tx-rxnote"],["volume","250","tx-vol"],["observation","Well","tx-obs"]])
  assert.equal(transfusionTyped(running,{...none,[k]:v}),id,k);
 assert.equal(transfusionTyped(null,{...none,note:"Shivering"}),"tx-rxnote","kept while the bags cannot be read");
 // Never asked to clear a field that is not shown.
 for(const u of ["none",{state:"ISSUED"},{...running,expired:true},open])assert.equal(transfusionTyped(u,{...none,note:"Shivering"}),"");
 assert.equal(transfusionTyped(open,{...none,observation:"Better"}),"tx-obs");
 const s=read("apps/web/components/nursing/WardRound.tsx"),leave=s.slice(s.indexOf(" const leave="),s.indexOf(" const onward="));
 assert.ok(leave.indexOf("bloodTyped.current")>0&&leave.indexOf("bloodTyped.current")<leave.indexOf("go();"));
 assert.match(s,/typed=\{bloodTyped\}/);assert.match(s,/onClick=\{leave\(onBack\)\}/);assert.match(s,/onNext=\{leave\(onward\)\}/);
 assert.equal(s.split("saveBlood:").length,3,"English and French");assert.match(s,/status===b\.saveBlood/);
 assert.match(read("apps/web/components/nursing/NurseTransfusion.tsx"),/if\(action==="REPORT_REACTION"\)\{setRxCategory\(""\)/,"a sent reaction no longer counts as typed");
});
test("pressing Blood again keeps the panel open while something typed there is not sent",()=>{
 const s=read("apps/web/components/nursing/WardRound.tsx"),at=s.lastIndexOf("onClick=",s.indexOf("data-nurse-tx-open")),press=s.slice(at,s.indexOf("data-nurse-tx-open"));
 const stop=press.indexOf("if(showTx&&bloodTyped.current)");
 assert.ok(stop>0&&press.indexOf("return;",stop)<press.indexOf("setShowTx("),"it stops before the panel closes");assert.match(press,/setStatus\(b\.saveBlood\)/);
});
