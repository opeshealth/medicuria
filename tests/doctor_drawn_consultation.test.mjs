// The doctor's consultation as drawn (2-doctor.html <ONE>/<JRN>/<RES>), owner order 13 December 2026: total replacement.
// Source checks: every drawn word exists in English and French, the drawn screen imports no old consultation screen, every drawn
// action without a working service opens and works on screen and its final button says nothing was saved, and the copied drawing CSS keeps the AGENTS section 6 sizes.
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

test("drawn actions without a service are on: they open, work on screen and say nothing was saved",()=>{
 assert.doesNotMatch(ui,/disabledBtn|disabledWhy=\{why|recordLink\} disabled|id=\{ids\+"aw"\} className=\{d\.in\} disabled/,"no drawn control is left disabled with a reason");
 assert.match(ui,/onClick=\{\(\)=>void saveDraft\(true\)\.then\(\(\)=>onDocument\(\)\)\}><FileBadge/,"Document opens the drawn documents page");
 assert.match(ui,/onClick=\{\(\)=>setNc\("followUp"\)\}><CalendarPlus/,"Follow-up opens the drawn Book follow-up form");
 assert.match(ui,/<NotConnectedForm open=\{nc==="followUp"\}/);
 assert.match(ui,/<Picker kind="blood" t=\{t\} items=\{bloodItems\}/,"Blood picker is on");
 assert.match(ui,/if\(bloodSel\.length\)\{setBloodSel\(\[\]\);setToast\(NOT_CONNECTED\[lang\]\)/,"blood send says nothing was saved");
 assert.match(ui,/className=\{d\.recordLink\} onClick=\{\(\)=>\{void saveDraft\(true\);onRecordVitals\(\);\}\}/,"vitals Record opens the record's real vitals form");
 assert.match(screen,/startPanel=\{view==="record-vitals"\?"vitals":undefined\}/);
 assert.match(ui,/onClick=\{\(\)=>\{void saveDraft\(true\);onRecord\(\);\}\}><User aria-hidden="true"\/>\{t\.fullRecord\}/,"Full record opens the drawn record");
 assert.match(screen,/<DrawnPatientRecord patient=\{visit\.patient\}/);
 assert.doesNotMatch(screen,/M02-S04/,"follow-up never leaves for the old scheduling screen");
 const nc=read(DIR+"NotConnectedForm.tsx");
 assert.match(nc,/Not connected to the hospital system yet: nothing was saved\./);
 assert.match(nc,/Pas encore relié au système de l'hôpital : rien n'a été enregistré\./);
 const rec=read(DIR+"record/DrawnPatientRecord.tsx");
 assert.doesNotMatch(rec,/className=\{cx\(d\.sm,cls\)\} disabled|rowCtl\)\} disabled|className=\{d\.in\} disabled/,"record page: no drawn control left disabled");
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
