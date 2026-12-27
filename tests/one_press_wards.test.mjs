/** Wards, nurses, maternity, theatre: the button that names an action opens the form of that patient. Read from the source; no browser, no service. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fillFromRecords,ownWords} from "../apps/web/components/nursing/handover-records.mjs";
const src=f=>readFileSync(new URL("../apps/web/components/"+f,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const rec=src("wards-maternity/InpatientRecord.tsx"),spec=src("wards-maternity/ward-record-spec.ts"),board=src("beds/BedBoard.tsx"),mat=src("wards-maternity/MaternityDrawn.tsx"),th=src("surgery-and-theatre/M14Workbench.tsx");
const round=src("nursing/WardRound.tsx"),note=src("nursing/WardRoundNote.tsx"),task=src("nursing/NurseNewTask.tsx"),home=src("dashboards/nurse/NurseDashboard.tsx");

test("ward round: opens on the first patient, the form ready, and goes on by one press; a worrying value stops it",()=>{
 assert.match(round,/if\(!a\)\{setBegin\(true\);return;\}/);assert.match(round,/startFirst=\{begin\}/);
 assert.match(round,/if\(stillDue\.length\)choose\(stillDue\[0\]\);else setNoteFirst\(true\);/);
 const saved=round.slice(round.indexOf("const recorded="),round.indexOf("const firstError="));
 assert.ok(saved.indexOf("if(look)return;")>0&&saved.indexOf("if(look)return;")<saved.indexOf("thenNext.current"),"the patient stays open when a value is worrying");
 assert.match(round,/w\.worrying\|\|w\.unread/);
});
test("round note: vital signs, medicines and last note above it; one command id per text; never under another person's name",()=>{
 assert.match(note,/"mar\/"\+patientId/);assert.match(note,/"stay-rounds\/"\+encounterId/);assert.match(note,/"rounds\/"\+wardId/);
 assert.match(note,/draft\.current\?\.key!==key/);
 assert.ok(note.indexOf('hands==="other"')<note.indexOf('"rounds/"+wardId'));
 assert.match(note,/painScore:null,news2Score:null/,"no value is made up");
});
test("task: the row opens the form with patient, ward, time and the one nurse on shift; what to do is asked",()=>{
 assert.match(home,/data-row-task=""/);assert.match(home,/initialEncounter=\{taskFor\}/);assert.match(round,/data-round-task=""/);
 assert.match(task,/due:nextHour\(/);assert.match(task,/if\(pick\.length===1\)/);assert.match(task,/"placement\/"\+f\.encounter/,"the read open to anyone who may read beds");assert.doesNotMatch(task,/nurse-assignments/);assert.match(task,/what:""/);
});
test("Give dose and Collect hand the dose and the sample over to the page that opens",()=>{
 assert.match(src("nursing/NurseMedicationRound.tsx"),/takeContext\(\)/);assert.match(src("nursing/NurseSamples.tsx"),/takeLabTask/);
 // The shell clears hand-overs when a navigation starts: the sample is handed over after that, or it would be lost.
 const at=home.indexOf('handoffLabTask("M11-S03"'),before=home.lastIndexOf("workspaceNavigationIntent(",at);
 assert.ok(at>0&&before>0&&at-before<200);
});
test("the ward record has the daily actions on every tab, and every one is a form the record knows",()=>{
 const cut=spec.indexOf("export const MAIN_ACTIONS"),forms=[...spec.slice(cut).matchAll(/\{form:"(\w+)"/g)].map(m=>m[1]);
 assert.deepEqual(forms,["vitals","give","note","transfer","dcplan"]);
 for(const f of [...forms,"dcok","taccept"])assert.match(spec.slice(0,cut),new RegExp('form:"'+f+'"'),f);
 assert.match(rec,/data-record-actions=""/);
});
test("a list button opens its form at once: authorise the discharge, accept the transfer, record the round",()=>{
 assert.match(src("beds/HandedInpatientRecord.tsx"),/get\("do"\)/);assert.match(rec,/act=\{kind==="transfers"\?"taccept":"dcok"\}/);
 assert.match(src("wards-maternity/WardsHome.tsx"),/act="note"/);
});
test("SpO2 is saved with the other vital signs, and the nurse says room air or oxygen",()=>{
 assert.match(rec,/SPO2_ON_OXYGEN.*SPO2_ROOM_AIR/);
 const air=spec.match(/\{name:"air"[^\n]*/)[0];
 assert.match(air,/required:true/);assert.doesNotMatch(air,/value:/,"never chosen beforehand");
 assert.doesNotMatch(rec,/it was NOT saved/);
});
test("a bed is given and changed in one form; a bed held for another patient is never proposed",()=>{
 for(const id of ["bb-as-ward","bb-as-bed","bb-mv-bed","bb-mv-ward","bb-rel-bed","tc-bed"])assert.match(board,new RegExp('id="'+id+'"'),id);
 assert.match(board,/!x\.assignmentId&&\(!x\.reservation\|\|x\.reservation\.encounterId\.toLowerCase\(\)===enc\)/);
});
test("labour reading, birth and notification open on the woman of the row",()=>{
 assert.match(mat,/setLabourSel\(x\.labourId\);openForm\("reading"\)/);assert.match(mat,/setLabourSel\(x\.labourId\);openForm\("birth"\)/);assert.match(mat,/openForm\("notify",b\.birthId\)/);
});
test("theatre: the ready case opens on the tab with Start; start and end keep their question; a person chooses the priority",()=>{
 assert.match(th,/caseRow\?\.state==="PRE_OP_VERIFIED"\?"who"/);assert.match(th,/ask\(t\.startTitle,t\.startBody/);assert.match(th,/ask\(t\.outcomeTitle,t\.outcomeBody/);
 assert.match(th,/<select name="priority" required defaultValue=\{fromCall\?"EMERGENCY":""\} onChange=\{e=>setBookPriority\(e\.target\.value\)\}>/); // the choice also decides whether a start time is offered
 assert.match(th,/if\(!bookOpen\)setFromCall\(false\)/,"only a booking opened from an emergency call");
});
test("ward manager: one press on a bed opens the assignment with that bed; the nurse is left to choose; others do not see it",()=>{
 const panel=src("beds/NurseAssignmentsPanel.tsx");
 assert.match(panel,/\[bed,setBed\]=useState\(initialBed\)/);assert.match(panel,/\[nurse,setNurse\]=useState\(""\)/);
 assert.match(home,/\{charge&&<button[^\n]*data-row-assign=""/);assert.match(home,/charge\?setAssignBed:undefined/);
 const ta=src("nursing/TaskAssignment.tsx");assert.match(ta,/priority:p\.priority\|\|"ROUTINE"/);assert.match(ta,/policies\.rows\?\.length===1/);
});
test("task list: Done is on the row at once",()=>{
 const list=src("nursing/NurseTasksList.tsx");
 assert.match(list,/\{mineRow&&can\.done&&<button/);assert.match(list,/\{mineRow&&can\.accept&&<button/);assert.match(list,/setNotDone\(\{task:x/);
});
test("dose workbench: goes on to the recording by itself only without a witness and only for a dose given now; checks and the last question stay",()=>{
 const w=src("dose-administration/DoseAdministrationWorkbench.tsx");
 assert.match(w,/if\(d\.witnessRequired===false&&!f\.occurredAt\)/);assert.match(w,/entryMode:x\.entryMode\|\|\(d\.late\?"":"REALTIME"\)/);
 assert.match(w,/ask\(\{title:t\("record"\)/);assert.match(w,/send\("check",f\.dose/);
});
test("caesarean, vaccine, vital signs: the row opens the form; indication, batch and identity are never made up",()=>{
 assert.match(src("wards-maternity/CaesareanCalls.tsx"),/\?urgent=1/);assert.match(mat,/act==="caesarean"/);
 assert.doesNotMatch(src("wards-maternity/maternity-forms.ts").match(/case "caesarean"[^\n]*/)[0],/value:/);
 const child=src("wards-maternity/ChildHealth.tsx");assert.match(child,/first=\{asked\?\?undefined\}/);assert.doesNotMatch(child.match(/name:"lot"[^\n]*/)[0],/value:/);
 assert.match(board,/act="vitals"/);assert.match(src("wards-maternity/WardsHome.tsx"),/act="vitals"/);
 assert.match(src("nutrition/Delivery.tsx"),/useState\(\{ref:"",method/,"the wristband is always read");
 assert.match(src("nutrition/Orders.tsx"),/priorOrders\.data\?\.of===formPatient/,"decided on this patient's own orders");
});
test("written handover: the records are quoted with their time, an unread one is named, and the nurse's own words are kept once",()=>{
 const records={reason:"Pneumonia",allergy:"Penicillin (!)",rounds:[{recordedAt:"2026-12-24T06:00:00Z",note:"Slept",news2Score:2},{recordedAt:"2026-12-24T10:00:00Z",note:"Short of breath",news2Score:null}],
  doses:[{medicationDisplay:"Amoxicillin",scheduledAt:"T1",status:"DUE"},{medicationDisplay:"Paracetamol",scheduledAt:"T0",status:"ADMINISTERED"}],tasks:[{description:"Change dressing",dueAt:"T2"}]};
 const one=fillFromRecords({s:"Wife visits at five",b:"",a:""},records,"en",x=>x);
 assert.equal(one.s,"In hospital for: Pneumonia\nWife visits at five");assert.equal(one.b,"Allergies: Penicillin (!)");
 assert.equal(one.a,"Last NEWS2: 2 (2026-12-24T06:00:00Z)\nLast round note: Short of breath (2026-12-24T10:00:00Z)");
 assert.equal(one.td,"Change dressing (T2)");assert.equal(one.pd,"Amoxicillin (T1)");assert.deepEqual(one.unread,[]);
 assert.equal(fillFromRecords(one,records,"en",x=>x).s,one.s,"never piles up");
 const down=fillFromRecords({},{reason:null,allergy:null,rounds:null,doses:null,tasks:null},"fr",x=>x);
 assert.equal(down.b,"Allergies: lecture impossible");assert.equal(down.unread.length,5);assert.equal(down.a,"");
 assert.equal(ownWords("Allergies: x\nTell the family"),"Tell the family");
 assert.ok(fillFromRecords({s:"x".repeat(2000)},records,"en",x=>x).s.length<=1000);
 const page=src("nursing/NurseWriteHandover.tsx");assert.match(page,/lv:""/,"the condition is the nurse's");assert.match(page,/touched\.current\.has/);
});
