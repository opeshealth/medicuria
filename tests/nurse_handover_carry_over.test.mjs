/** Ward handover and written handover: what the next nurse receives is of today, fits what the service accepts, and a refusal says what to do. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fillFromRecords,handoverRefusal,isWrittenNote,ownTodo} from "../apps/web/components/nursing/handover-records.mjs";
import {handoverBody} from "../apps/web/lib/nursing/carry-out.mjs";
const src=f=>readFileSync(new URL("../apps/web/components/nursing/"+f,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const words={lvLabel:"Condition",todoLabel:"To do",waitLabel:"Waiting for",shiftLabel:"Shift",generalLabel:"General message",eLong:"long"};
const none={reason:"Pneumonia",allergy:"none",rounds:[],doses:[],tasks:[]};
const common={receiver:"R",shift:"Day to Night",general:"Two beds free\nCall me if needed"};

test("yesterday's condition, shift, message and given doses are not handed over again; the nurse's own words are",()=>{
 const sent=handoverBody({patientId:"P",s:"s",b:"b",a:"a",r:"Check drain",lvText:"Unstable",td:"Change dressing (24 Dec 2026, 10:00)\nCall the family",pd:"Amoxicillin (24 Dec 2026, 18:00)\nblood result"},common,words);
 assert.equal(sent.ok,true);
 assert.equal(ownTodo(sent.body.recommendation),"Check drain\nTo do: Call the family\nblood result");
 assert.equal(ownTodo("Surveiller\nÉtat: Instable\nÀ faire: Pansement (24 déc. 2026, 10:00)\nÉquipe: Jour vers nuit"),"Surveiller");
 assert.equal(ownTodo("Équipe: appeler le chirurgien"),"Équipe: appeler le chirurgien","a sentence of the nurse stays");
 assert.equal(ownTodo(null),"");
});
test("what is filled in never makes the handover too long to send",()=>{
 const many=n=>Array.from({length:n},(_,i)=>({description:"Task number "+i,medicationDisplay:"Medicine number "+i,dueAt:"24 Dec 2026, 10:00",scheduledAt:"24 Dec 2026, 10:00",status:"DUE"}));
 for(const r of ["Watch the drain","x".repeat(500),"x".repeat(850)]){
  const got=fillFromRecords({r},{...none,tasks:many(50),doses:many(50)},"en",x=>x);
  const body=handoverBody({patientId:"P",...got,s:"s",b:"b",a:"a",r,lvText:"Unstable"},{...common,general:""},words);
  assert.equal(body.ok,true,"r of "+r.length);
 }
 assert.match(fillFromRecords({},{...none,tasks:many(50)},"en",x=>x).td,/…$/,"a shortened list says so");
});
test("the note that saving vital signs writes by itself does not hide the last real note",()=>{
 const rounds=[{recordedAt:"2026-12-24T12:00:00Z",note:"Vital signs measured",news2Score:3},{recordedAt:"2026-12-24T10:00:00Z",note:"Stop the drip tonight",news2Score:null}];
 const a=fillFromRecords({},{...none,rounds},"en",x=>x).a;
 assert.match(a,/Last NEWS2: 3/);assert.match(a,/Stop the drip tonight/);assert.doesNotMatch(a,/Vital signs measured/);
 const auto=readFileSync(new URL("../apps/web/lib/nursing/vital-round.ts",import.meta.url),"utf8").match(/note:lang==="fr"\?"([^"]+)":"([^"]+)"/);
 assert.ok(auto);assert.equal(isWrittenNote(auto[1]),false);assert.equal(isWrittenNote(auto[2]),false);
 assert.match(src("WardRoundNote.tsx"),/isWrittenNote\(x\.note\)/);
});
test("whole ward: the common sentence is sent once, and the page reads its lists again",()=>{
 const page=src("NurseHandoverRound.tsx");
 assert.match(page,/recommendation:rec,\.\.\./);assert.doesNotMatch(page,/slice\(0,1000\),recommendation:rec/);assert.match(page,/onSent\?\.\(\)/);
});
test("a handover already waiting is explained in both languages, and a missing shift is not called a missing role",()=>{
 assert.notEqual(handoverRefusal("handover_open_exists","en"),handoverRefusal("handover_open_exists","fr"));assert.equal(handoverRefusal("not_found","en"),"");
 for(const f of ["NurseWriteHandover.tsx","NurseHandoverRound.tsx","NursingWorkbench.tsx"])assert.match(src(f),/handoverRefusal\(r\.error/,f);
 assert.match(src("NursingWorkbench.tsx"),/r\.status===403&&!NOT_THE_ROLE\.includes\(r\.error\)/);
});
