// Review of the emergency and consultation screens, 27 December 2026: a list or a file never keeps what belonged to another one, a paper that holds
// part of a list says so, the steps of a visit are named in words, and an entry the registry cannot keep is refused in words, never dropped.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const root=new URL("../",import.meta.url),read=p=>readFileSync(new URL("apps/web/components/"+p,root),"utf8");
const ts=createRequire(new URL("apps/web/package.json",root))("typescript");
const ED="dashboards/triage/emergency/",shell=read(ED+"EmergencyWorkspace.tsx"),lists=read(ED+"EdScreens.tsx"),file=read(ED+"EdCase.tsx");
/** One arrow function of the page, run by itself with what it reads. */
const arrow=(source,start,scope)=>{const at=source.indexOf(start);assert.ok(at>0,start);const line=source.slice(at,source.indexOf(";\n",at.valueOf())+1||undefined).split(/\r?\n/)[0].replace(/^const \w+=/,"").replace(/;$/,"");
 return new Function(...Object.keys(scope),"return "+ts.transpileModule("("+line+")",{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText.trim().replace(/;$/,""))(...Object.values(scope));};

test("each patient has a file of its own and each list its own filter",()=>{
 assert.match(shell,/<CaseView key=\{caseId\} caseId=\{caseId\}\/>/);
 assert.match(shell,/<ListView key=\{view\} kind=\{view\}\/>/);
});
test("a printed list or handover says what is missing from it",()=>{
 assert.match(lists,/warnings:paperGaps\.length\?paperGaps:undefined/);
 assert.match(lists,/label=\{t\.printList\} disabled=\{!live\|\|!!queueState\}/);
 assert.match(lists,/warnings:h\.patientsNotShown>0\?\[hiddenWords\(h\.patientsNotShown\)\]:undefined/);
});
test("the steps of a visit are named in words, never by their code",()=>{
 const said=arrow(file,"const codeSaid=",{tr:(_e,f)=>f,fr:true,evWord:(w,c)=>w[c]??c,OUTCOME_WORDS:{ADMITTED:"Hospitalisé"},ed:{priorityName:c=>c==="P2"?"Très urgent":null}});
 assert.equal(said({kind:"OUTCOME_CONFIRMED",code:"ADMITTED"}),"Hospitalisé");
 assert.equal(said({kind:"ESCALATION",code:"DOCTOR"}),"Médecin urgentiste");
 assert.equal(said({kind:"SECOND_OPINION",code:"P2"}),"Très urgent");
 assert.equal(said({kind:"OBS_BED",code:"OBS-1"}),"OBS-1");
});
test("the priority in force stands beside the newest readings, on the page and on the triage sheet",()=>{
 assert.match(read(ED+"ed-file.ts"),/sort\(\(x,y\)=>y\[0\]\.localeCompare\(x\[0\]\)\)/); // newest first
 assert.equal(file.match(/i===0\?priorityNow:/g)?.length,2);
 assert.doesNotMatch(file,/i===groups\.length-1\?\(row\.emergency/);
});
test("an age or a language the registry cannot keep is refused in words; the outcome paper is that of the outcome in force",()=>{
 assert.match(file,/if\(age!==undefined&&idd\?\.dateOfBirth\)return tr\(/);
 assert.match(file,/if\(v\.language==="Other"\)return tr\(/);
 assert.match(file,/outcomeEv\.code===state\.outcome&&!isDeath/);
});
test("no paper of a consultation is printed while the patient's name is still being read",()=>{
 assert.match(read("encounters/ConsultationRecord.tsx"),/disabled=\{!identity\|\|!!identity\.loading/);
 assert.match(read("consultation/ConsultationOverview.tsx"),/nameReading:!identity\|\|!!identity\.loading/);
 assert.match(read("consultation/ConsultationDrawers.tsx"),/disabled=\{!mayPrint\|\|patient\.nameReading\}/);
});
