// Beds, stay outcomes and ward rounds: what belongs to one patient is never kept for the next one, and no measured value is filled in.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../apps/web/components/beds/"+f,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const part=(s,from,to)=>{const a=s.indexOf(from);assert.ok(a>=0,from);const b=s.indexOf(to,a);assert.ok(b>a,to);return s.slice(a,b);};

test("release bed: the wait for the cashier of the patient before is gone when the form opens again",()=>{
 const open=part(read("BedBoard.tsx"),"const openBedForm=","/** Free, in-service beds;");
 assert.match(open,/setClearanceBlocked\(null\)/);
 assert.match(open,/releaseReason:"DISCHARGED"/);
});
test("outcome of a stay: another stay clears the wait for the cashier and the words written for the one before",()=>{
 const s=read("AdtPanel.tsx");
 assert.match(part(s,"// A change of stay clears","// One command id per intent"),/setClearanceBlockedOutcome\(null\)/);
 assert.match(part(s,"const review=","const settle="),/p\.encounterId===f\.encounter\?\{\}:EMPTY_WORDS/);
});
test("consent evidence: a saved reference is emptied, so a second press does not save it twice",()=>{
 assert.match(part(read("AdtPanel.tsx"),"const consent=async","return <div"),/evidence:""/);
});
test("ward round: pain and NEWS2 start empty, are never the last score, and a new bed starts a new form",()=>{
 const s=read("WardRoundsPanel.tsx");
 assert.match(s,/\[painScore,setPainScore\]=useState\(""\)/);
 assert.doesNotMatch(s,/setNews2Score\([^)]*lastNews2/);
 const fresh=part(s,"const clearRound=","},[]);");
 for(const w of ["setPainScore(\"\")","setNews2Score(\"\")","setEscalationNeeded(false)","setNote(\"\")"])assert.ok(fresh.includes(w),w);
 assert.equal(s.split("clearRound();").length-1,4,"the three ways to another bed, and after saving");
 assert.match(s,/selectedBed\.lastRoundAt\?/);
});
test("the usual refusals of a bed or an outcome say what to do next, in both languages",()=>{
 const line=(s,code)=>s.split("\n").find(l=>l.trimStart().startsWith(code+":{en:"));
 for(const [file,codes] of [["BedBoard.tsx",["bed_occupied","encounter_already_placed","bed_out_of_service","same_bed","not_placed","encounter_not_active","already_released"]],
  ["AdtPanel.tsx",["outcome_exists","outcome_final","maker_checker_required","encounter_closed"]]]){
  const s=read(file);
  for(const code of codes)assert.match(line(s,code)??"",/\{en:"[^"]{20,}",fr:"[^"]{20,}"\}/,file+" "+code);
 }
 assert.match(read("AdtPanel.tsx"),/OUTCOME_REFUSED\[r\.error\]\?\.\[lang\]\?\?serverMessage/);
});
