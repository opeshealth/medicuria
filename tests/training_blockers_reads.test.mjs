/**
 * Slow or failed reads on the home pages are named for what they are: never a code as a patient's name, never "no connection" for a
 * refusal, never zero for "not known".
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {nameState} from "../apps/web/lib/dashboards/doctor.mjs";
import {deskReadPhase} from "../apps/web/lib/dashboards/reception-read.mjs";
import {stillReading} from "../apps/web/lib/dashboards/report-reading.mjs";
import {inDayCount,priorityCounts} from "../apps/web/lib/dashboards/nurse-day.mjs";
import {readTwice} from "../apps/web/lib/read-again.mjs";
import {readAllPages} from "../apps/web/lib/pharmacy/formulary-pages.mjs";
import {setTimeout as delay} from "node:timers/promises";

const web=f=>readFileSync(new URL("../apps/web/"+f,import.meta.url),"utf8");

test("T9: a critical result names the patient, or says the name is being read or could not be read, never a code as the name",()=>{
 assert.deepEqual(nameState({name:"Synthetic Amina",provisional:false,dateOfBirth:null},true),{state:"named",name:"Synthetic Amina"});
 assert.deepEqual(nameState(undefined,true),{state:"reading",name:null});
 assert.deepEqual(nameState(undefined,false),{state:"unread",name:null},"no patient register for this session: nothing is on its way");
 assert.deepEqual(nameState("denied",true),{state:"unread",name:null});
 assert.deepEqual(nameState("unavailable",true),{state:"unread",name:null});
 assert.deepEqual(nameState({name:null,provisional:true,dateOfBirth:null},true),{state:"unrecorded",name:null});
});

test("T5: an account without a staff record is told so, it is not told there is no connection",()=>{
 assert.deepEqual(deskReadPhase(409,"staff_record_not_linked"),{phase:"unlinked"});
 assert.deepEqual(deskReadPhase(409,"version_conflict"),{phase:"failed"});
 assert.deepEqual(deskReadPhase(401,""),{phase:"denied",signedOut:true});
 assert.deepEqual(deskReadPhase(403,"permission_denied"),{phase:"denied",signedOut:false});
 assert.deepEqual(deskReadPhase(503,"hr_unavailable"),{phase:"failed"});
 assert.deepEqual(deskReadPhase(0,""),{phase:"failed"});
});

test("T3: one slow list never keeps the whole report away",()=>{
 assert.equal(stillReading(["ready","reading"],false,false),true);
 assert.equal(stillReading(["ready","ready"],true,false),true);
 assert.equal(stillReading(["ready","reading"],true,true),false,"past the limit the sheet is shown");
 assert.equal(stillReading(["ready","off","failed","denied"],false,false),false);
});

test("T11: without the hospital's day limits a count is unknown, never 0",()=>{
 const rows=[{caseId:"a",arrivedAt:"2026-12-22T08:00:00Z"},{caseId:"a",arrivedAt:"2026-12-22T08:00:00Z"},{caseId:"b",arrivedAt:"2026-12-10T08:00:00Z"}];
 assert.equal(inDayCount(rows,"",""),null);
 assert.equal(inDayCount(rows,"2026-12-21T23:00:00.000Z","2026-12-22T23:00:00.000Z"),1);
});

test("T11: priorities are counted also when the hospital has no approved priority names yet",()=>{
 const rows=[{priorityCode:"P1"},{priorityCode:"P1"},{priorityCode:null,emergency:true},{priorityCode:null}];
 assert.deepEqual(priorityCounts(rows,[],"en"),[["P1",2],["EMERGENCY",1]]);
 assert.deepEqual(priorityCounts(rows,[{code:"P1",labelEn:"Immediate",labelFr:"Immédiat"}],"fr"),[["Immédiat",2],["EMERGENCY",1]]);
});

test("T12: a read that got no answer is asked once more; a refusal is not",async()=>{
 let n=0;const lost=await readTwice(async()=>++n===1?{status:0,body:null}:{status:200,body:{tasks:[]}},{wait:0});
 assert.equal(n,2);assert.equal(lost.status,200);
 n=0;assert.equal((await readTwice(async()=>{n++;return {status:403,body:null};},{wait:0})).status,403);assert.equal(n,1);
 n=0;await readTwice(async()=>{n++;return {status:0,body:null};},{wait:0,stopped:()=>true});assert.equal(n,1,"a page that was left asks nothing more");
});

test("T13: every page of the medicines list is read, a few at a time, and a lost page does not lose the other names",async()=>{
 const all=Array.from({length:950},(_,i)=>({id:String(i)}));let busy=0,most=0;
 const page=async p=>{busy++;most=Math.max(most,busy);await delay(2);busy--;return {items:all.slice(p*100,p*100+100),total:all.length};};
 const whole=await readAllPages(page);
 assert.equal(whole.complete,true);assert.equal(whole.items.length,950);assert.ok(most>1&&most<=4,"at most 4 at once, was "+most);
 const lost=await readAllPages(async p=>p===3?null:page(p));
 assert.equal(lost.complete,false);assert.equal(lost.items.length,850);
 assert.deepEqual(await readAllPages(async()=>null),{items:[],complete:false});
 const noTotal=await readAllPages(async p=>({items:all.slice(p*100,p*100+100)}));
 assert.equal(noTotal.items.length,950);assert.equal(noTotal.complete,true);
});

test("T13: the pharmacy home reads the same whole list as the pharmacy pages",()=>{
 const home=web("components/dashboards/diagnostics/DiagnosticsDashboard.tsx");
 assert.ok(!home.includes("formulary?status=APPROVED&size=100"));
 assert.match(home,/useMedicineNames.*from "\.\.\/\.\.\/pharmacy\/drawn\/data"/);
});

test("T14, T15: the laboratory's empty lists speak of the laboratory, in both languages",()=>{
 const text=web("components/lab/lab-pages-text.ts");
 assert.ok(!text.includes("No nursing task is assigned to you")&&!text.includes("Aucune tâche de soins ne vous est assignée"));
 assert.ok(!text.includes("No laboratory stock lot could be read")&&!text.includes("Aucun lot de stock du laboratoire n'a pu être lu"));
});
