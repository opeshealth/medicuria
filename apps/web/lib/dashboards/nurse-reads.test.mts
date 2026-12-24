/**
 * The nurse's home asks only for the lists it shows, reads patients together, and never shows an unread allergy list as "none".
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {SOURCES,allergiesOf,allergiesUrl,parserFor,readsForPage,sourcesFor} from "./nurse.mjs";
import {readWardChecksTogether} from "../../components/nursing/ward-round.mjs";
import {readNamesTogether} from "../registry/names-together.ts";

const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const thirty=Array.from({length:30},(_,i)=>id(i+1));

test("the nurse home asks for the lists it shows and no other: ten reads with its bed board, orders and samples",()=>{
 const home=readsForPage("home","M10",true);
 const reads=home.lists.length+(home.board?1:0)+(home.due?2:0);
 assert.equal(reads,10);
 assert.equal(home.ward,false,"no ward tasks and no allergy reads on the home");
 for(const k of ["census","throughput","encounters","verify","consultQueue","myAssignments","rosters"])assert.ok(!home.lists.includes(k as never),k);
});
test("each page has its own lists; the ward manager's ward page keeps every one of its lists",()=>{
 assert.deepEqual(readsForPage("ward","M10",true).lists,["occupancy","handovers"]);
 assert.deepEqual(readsForPage("ward","M04",false).lists,sourcesFor("M04"));
 assert.equal(readsForPage("ward","M04",false).ward,true);
 for(const p of ["orders","samples","patientrecord"])assert.deepEqual(readsForPage(p,"M10",true),{lists:[],board:false,ward:false,due:false});
 for(const p of ["home","workday","reports","vitals","incidents","team"])for(const k of readsForPage(p,"M10",true).lists)assert.ok(Object.hasOwn(SOURCES,k),k);
});
test("thirty patients: their allergies, ward checks and names are one read each",async()=>{
 const url=allergiesUrl(thirty);assert.ok(url);assert.equal(url!.split(",").length,30);
 let checks=0;
 const plans=await readWardChecksTogether((async(_m:string,route:string,_b:unknown,query?:string)=>{checks++;assert.equal(route,"ward-checks");
  return {ok:true,status:200,data:{items:query!.slice("encounters=".length).split(",").map((e,i)=>i===0?{encounterId:e,wardChecks:null,code:"not_found"}:{encounterId:e,wardChecks:{version:1,admissionReason:"x",checks:[]},code:null})}};}) as never,thirty);
 assert.equal(checks,1);assert.equal(Object.keys(plans!).length,30);
 assert.equal(plans![thirty[0]].phase,"notFound","a stay that could not be read is never an empty check list");assert.equal(plans![thirty[1]].phase,"ready");
 let names=0;
 await readNamesTogether(thirty,()=>{},{get:async()=>{names++;return {status:200,body:{items:thirty.map(patientId=>({patientId,legalName:"Synthetic"}))}};}});
 assert.equal(names,1);
});
test("an allergy list that could not be read is said and never shown as none; an unknown answer falls back",()=>{
 const m=allergiesOf(200,{items:[{patientId:id(1),summary:{assessmentState:"HAS_ALLERGIES",entries:[{substance:{display:"Penicillin"},criticality:"high"}]},code:null},{patientId:id(2),summary:null,code:"unavailable"},{patientId:id(3),summary:null,code:"not_found"}]});
 assert.equal(m!.get(id(1))!.phase,"ready");assert.equal(m!.get(id(2))!.phase,"unavailable");assert.equal(m!.get(id(3))!.phase,"denied");
 assert.equal(allergiesOf(404,{code:"not_found"}),null);assert.equal(allergiesOf(200,{}),null);
});
test("a due dose names its stay, and a task who gave it",()=>{
 const d=parserFor("doses")({items:[{doseId:id(1),patientId:id(2),encounterId:id(3)}]}) as {encounterId:string}[];assert.equal(d[0].encounterId,id(3));
 const t=parserFor("myTasks")({tasks:[{taskId:id(1),assignedBy:"staff-1",status:"ASSIGNED"}]}) as {assignedBy:string}[];assert.equal(t[0].assignedBy,"staff-1");
});
