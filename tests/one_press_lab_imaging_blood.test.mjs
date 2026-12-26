/** One press opens the form of the chosen sample, examination or blood bag; the checks that protect the patient stay. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {clearUnit,handOffUnit,peekUnit} from "../apps/web/components/blood-bank/unit-handoff.ts";

const read=p=>readFileSync(new URL("../apps/web/components/"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const UNIT="11111111-2222-4333-8444-555555555555";

test("a blood bag is handed to one page only, for one minute, and never as free text",()=>{
 assert.equal(handOffUnit("M15-S04",UNIT,1000),true);
 assert.equal(peekUnit("M15-S03",1000),"","another page does not get it");
 assert.equal(peekUnit("M15-S04",61000),UNIT);
 assert.equal(peekUnit("M15-S04",61001),"","it expires");
 clearUnit();assert.equal(peekUnit("M15-S04",1000),"");
 assert.equal(handOffUnit("M15-S04","BAG 12",1000),false);assert.equal(peekUnit("M15-S04",1000),"");
});

test("the blood home hands over the bag, not an address nobody reads",()=>{
 const home=read("dashboards/diagnostics/DiagnosticsDashboard.tsx");
 assert.match(home,/screen=\{g\.issue\} onNavigate=\{\(\)=>handOffUnit\(g\.issue,r\.unitId\)\}/);
 assert.doesNotMatch(home,/params=\{\{unit:/);
});

test("a bag issued from the home is still compared with the bag and patient numbers read by the person",()=>{
 const src=read("blood-bank/BloodBankWorkbench.tsx"),issue=src.slice(src.indexOf(" const issue=async"),src.indexOf(" const issue=async")+1700);
 assert.match(issue,/held\.bag\.trim\(\)\.toUpperCase\(\)!==sel\.unitRef\.toUpperCase\(\)/);
 assert.match(issue,/!patient\|\|patient!==res\?\.patientRef\?\.toLowerCase\(\)/);
 assert.ok(issue.indexOf("check.patientWrong")<issue.lastIndexOf('act("ISSUE"'),"compared before anything is sent");
 assert.match(src,/useState\(\{bag:"",patient:""\}\)/,"neither number is filled in");
});

test("an imaging button carries its order to the page where the form is",()=>{
 const pages=read("imaging-drawn/ImagingDrawnPages.tsx");
 assert.match(pages,/label=\{step\.label\} onClick=\{\(\)=>carry\(o\.id\)\}/);
 assert.match(pages,/const id=takeCarried\(\);if\(id\)\{setSel\(id\);setAsked\(id\);\}/);
});

test("signing saves the text first, stops when it was not saved, and asks again only for a critical finding",()=>{
 const src=read("imaging/ImagingWorkbench.tsx"),sign=src.slice(src.indexOf(" const submitDraft=async"),src.indexOf(" const verify=async"));
 assert.match(sign,/if\(f\.critical&&!\(await ask\(/);
 assert.match(sign,/await saveText\(detail\);\n  if\(!saved\|\|selected\.current!==detail\.requestId\)return;/);
 assert.match(sign,/expectedRowVersion:saved\.row/);
});

test("the scan form fills in the time and the only machine, never the identity check",()=>{
 const src=read("imaging/ImagingWorkbench.tsx");
 assert.match(src,/performed:facilityNowInput\(\)/);assert.match(src,/usable\.length===1&&usable\[0\]!\.stateCode==="IN_SERVICE"/);
 assert.doesNotMatch(src,/identity:true/);
});

test("the quick actions of the laboratory open the form when one sample waits",()=>{
 assert.match(read("dashboards/diagnostics/DiagnosticsDashboard.tsx"),/if\(one\.length===1\)return <Fragment key=\{label\}>\{nextStep\(one\[0\]!/);
 assert.match(read("lab/drawn/LabDrawnFrame.tsx"),/kind:"order",id:task\.order,bench:page!=="samples"/);
});
