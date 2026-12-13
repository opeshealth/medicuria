// The doctor's consultation as drawn (2-doctor.html <ONE>/<JRN>/<RES>), owner order 13 December 2026: total replacement.
// Source checks: every drawn word exists in English and French, the drawn screen imports no old consultation screen, every drawn
// action without a working service is disabled with a screen-reader reason, and the copied drawing CSS keeps the AGENTS section 6 sizes.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=rel=>readFileSync(path.join(root,rel),"utf8").replace(/\r\n/g,"\n");
const DIR="apps/web/components/doctor-drawn/";
const ui=read(DIR+"consultation/DrawnConsultation.tsx"),screen=read(DIR+"consultation/DrawnConsultationScreen.tsx"),resume=read(DIR+"consultation/ResumeDialog.tsx");
const words=read(DIR+"consultation/consultation-words.ts"),css=read(DIR+"drawing.module.css");

test("every drawn word has an English and a French text",()=>{
 const block=name=>{const at=words.indexOf(name+":{");assert.ok(at>0,name);let depth=0,i=words.indexOf("{",at);const start=i;
  for(;i<words.length;i++){if(words[i]==="{")depth++;else if(words[i]==="}"&&--depth===0)break;}return words.slice(start,i);};
 const keys=b=>[...b.matchAll(/(?:^|[,{\n])\s*([A-Za-z0-9]+):/g)].map(m=>m[1]).sort();
 assert.deepEqual(keys(block("fr")),keys(block("en")),"same keys in both languages");
 for(const k of ["signFinish","attendNext","resumeTitle","whyNoRecord","whyNoBlood","whyNoRefer","whyNoDocument","whyNoFollowUp","whyNoVitals"])
  assert.match(block("fr"),new RegExp("\\b"+k+":"),k+" in French");
});

test("the drawn consultation renders no old consultation screen, tab or wrapper",()=>{
 for(const src of [ui,screen,resume]){
  assert.doesNotMatch(src,/from "[^"]*\/(EncounterOverview|ConsultationOverview|NoteWorkbench|TabbedScreenStack|DrawnMore|QueueTriageRecord)"/);
  assert.doesNotMatch(src,/<ConsultationDrawers\b|<DrawnFirst\b|<TabbedScreenStack\b/);
 }
 assert.match(ui,/import d from "\.\.\/drawing\.module\.css";/,"styled only by the copied drawing CSS");
 assert.doesNotMatch(ui,/page-kit\.module\.css|doctor\.module\.css|kit\.module\.css/);
});

test("drawn actions without a service are disabled with a reason read by screen readers",()=>{
 for(const k of ["doc","fu"])assert.match(ui,new RegExp('disabledBtn\\("'+k+'"'),k);
 assert.match(ui,/onClick=\{\(\)=>\{void saveDraft\(true\);onRecord\(\);\}\}><User aria-hidden="true"\/>\{t\.fullRecord\}/,"Full record opens the drawn record");
 assert.match(screen,/<DrawnPatientRecord patient=\{visit\.patient\}/);
 assert.match(ui,/disabled aria-describedby=\{ids\+key\}>/);
 assert.match(ui,/<Picker kind="blood"[^\n]*disabledWhy=\{why\.blood\}/,"Blood stays drawn, disabled");
 assert.match(ui,/className=\{d\.recordLink\} disabled aria-describedby=\{ids\+"vitals"\}/);
 assert.doesNotMatch(ui,/Show results arriving|Montrer l.arrivée/,"the drawing's simulator button is not built: no fake data");
});

test("safety stays: prescription refusals use the one CriticalAlert, signing never claims a signature it does not have",()=>{
 assert.match(ui,/<CriticalAlerts label=\{t\.rxAlert\}>/);
 assert.match(ui,/notSentText\(res\.reason,lang==="fr"\)/,"the medication service's own reason (allergy, interaction, dose)");
 assert.match(ui,/done\.signed\?\(done\.rx\?t\.signed:t\.signedNoRx\):/,"Signed only when the note is truly signed");
 assert.match(screen,/sendQueueCommand\(command,body=>postQueueAction\(command\.entryId,body\)\)/,"Attend next uses the queue's START command");
});

test("copied drawing CSS keeps 44px desktop and 48px phone controls (AGENTS section 6)",()=>{
 assert.match(css,/\.sm\{[^}]*min-height:44px/);
 assert.match(css,/@media \(max-width:859px\)\{[\s\S]*min-height:48px/);
 assert.doesNotMatch(css,/box-shadow:(?!none)/,"flat: no shadows");
});
