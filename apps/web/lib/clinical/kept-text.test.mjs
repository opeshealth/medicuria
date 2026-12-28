// The discharge summary, and every typed text, is kept whole or refused with a sentence. Before, 4000 characters were accepted and 2000 kept.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DISCHARGE_PLAN_MAX,STAY_REASON_MAX,dischargePlan,dischargeSummaryRoom,leftNear,leftWords,linesTooLong,shortCopy,tooLong,wholeLines} from "./kept-text.mjs";

const parts={summaryLabel:"Summary for the patient",conditionLabel:"Condition",condition:"Improved",followLabel:"Follow-up date",follow:"2026-12-31"};
test("a summary as long as the room is kept whole, and one more character is refused",()=>{
 const room=dischargeSummaryRoom(parts),full="x".repeat(room-1)+"Z";
 const plan=dischargePlan({...parts,summary:full});
 assert.equal(plan.length,DISCHARGE_PLAN_MAX);
 assert.ok(plan.includes(full)&&plan.endsWith("Follow-up date: 2026-12-31"));
 assert.equal(tooLong("en","Summary",full,room),"");
 assert.match(tooLong("en","Summary",full+"x",room),/^Summary: 1 character too many \(\d+ at most\)\. Nothing was saved/);
 assert.match(tooLong("fr","Résumé",full+"xy",room),/^Résumé : 2 caractères de trop/);
});
test("without a follow-up date the summary has more room, and no empty line is written",()=>{
 assert.ok(dischargeSummaryRoom({...parts,follow:""})>dischargeSummaryRoom(parts));
 assert.equal(dischargePlan({...parts,follow:"",summary:" Rest. "}),"Summary for the patient: Rest.\nCondition: Improved");
});
test("the characters left are said in both languages",()=>{
 assert.equal(leftWords("en",9,10),"1 character left");assert.equal(leftWords("en",0,10),"10 characters left");
 assert.equal(leftWords("en",12,10),"2 characters too many: shorten the text.");
 assert.equal(leftWords("fr",8,10),"2 caractères restants");assert.equal(leftWords("fr",11,10),"1 caractère de trop : raccourcissez le texte.");
});
test("a list box says too many lines, or which line is too long",()=>{
 assert.equal(linesTooLong("en","To do","a\n\n b ",2,5),"");
 assert.match(linesTooLong("en","To do","a\nb\nc",2,5),/^To do: 3 lines, 2 at most/);
 assert.match(linesTooLong("fr","À faire","a\nbbbbbb",2,5),/^À faire, ligne 2 : 1 caractère de trop/);
});
test("the discharge form of the doctor cuts nothing and refuses before it asks for the signature",()=>{
 const src=readFileSync(new URL("../../components/dashboards/doctor/drawn/DoctorInpatients.tsx",import.meta.url),"utf8");
 const sign=src.slice(src.indexOf("const signDischarge="),src.indexOf("const bedBusyRef="));
 assert.ok(!/\.slice\(0/.test(sign));
 assert.ok(sign.indexOf("tooLong(")>0&&sign.indexOf("tooLong(")<sign.indexOf("confirmAccessible("));
 assert.ok(src.includes('id="ip-ds-left"'));
});
test("the counter appears near the limit and after it, not before",()=>{
 assert.equal(leftNear("en",3000,DISCHARGE_PLAN_MAX),"");
 assert.equal(leftNear("en",4086,DISCHARGE_PLAN_MAX),"10 characters left");
 assert.match(leftNear("fr",4098,DISCHARGE_PLAN_MAX),/^2 caractères de trop/);
});
test("a copy that does not fit says where the whole text is, in both languages, and never shows half a word",()=>{
 assert.equal(shortCopy("en"," Improved: well ",STAY_REASON_MAX,"plan"),"Improved: well");
 const whole="x".repeat(STAY_REASON_MAX);assert.equal(shortCopy("en",whole,STAY_REASON_MAX,"plan"),whole);
 const text="Amoxicillin 500 mg ".repeat(60),en=shortCopy("en",text,STAY_REASON_MAX,"plan"),fr=shortCopy("fr",text,STAY_REASON_MAX,"note");
 assert.ok(en.length<=STAY_REASON_MAX&&fr.length<=STAY_REASON_MAX);
 assert.match(en,/ (Amoxicillin|500|mg) … \[whole text in the discharge plan\]$/);
 assert.match(fr,/ (Amoxicillin|500|mg) … \[texte entier dans la note de sortie\]$/);
});
test("proposed handover lines are whole, and the last line says how many are missing",()=>{
 assert.equal(wholeLines("en",["- a","- b"],50),"- a\n- b");
 const lines=Array.from({length:30},(_,i)=>"- task "+i+" "+"y".repeat(60)),out=wholeLines("en",lines,950),rows=out.split("\n");
 assert.ok(out.length<=950);
 assert.deepEqual(rows.slice(0,-1),lines.slice(0,rows.length-1));
 assert.equal(rows.at(-1),`… and ${30-(rows.length-1)} more: see the task list.`);
 assert.match(wholeLines("fr",lines,950),/ de plus : voir la liste des tâches\.$/);
});
