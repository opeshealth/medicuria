// Nurse total replacement (3-nurse.html, 13 Dec 2026): Tasks and Handover are the drawn pages alone for a nurse, and the drawn
// New task card creates a task through the existing directed-task command. Source checks plus the pure request rule; synthetic only,
// not clinical acceptance.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import path from "node:path";
import ts from "typescript";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(path.join(root,p),"utf8");
const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
const bench=read("apps/web/components/nursing/NursingWorkbench.tsx");
const form=read("apps/web/components/nursing/NurseNewTask.tsx");
const list=read("apps/web/components/nursing/NurseTasksList.tsx");

test("a nurse's M10 pages (except the S01 worklist) open the drawn page alone",()=>{
 assert.match(page,/if\(nurse&&screen\.module==="M10"&&screenId!=="M10-S01"\)return <NursingWorkbench screen=\{screenId as NursingScreen\} drawnOnly\/>;/);
 // The nurse branch comes before the generic M10 route.
 assert.ok(page.indexOf("drawnOnly/>")<page.indexOf('if(screen.module==="M10")return <NursingWorkbench'));
});

test("drawnOnly hides the old task panel, care-plan review, task rules, patient strip and gated note",()=>{
 for(const guarded of [
  '{state==="gated"&&!drawnOnly&&<p className={styles.warning} role="note">{t.gated}</p>}', // launch test NW6: only when the service refused the module
  '{!drawnOnly&&view==="M10-S03"&&!locked&&<div className={styles.panel}>',
  '{!drawnOnly&&view==="M10-S05"&&!locked&&<div className={styles.panel}>',
  '{!drawnOnly&&view==="M10-S05"&&!locked&&<NursingTaskRules lang={lang}/>}',
  '{!drawnOnly&&!locked&&(ok(f.patient)||(view!=="M10-S03"&&view!=="M10-S04"))?<section'])assert.ok(bench.includes(guarded),guarded);
 // M10-S02 and M10-S05 open the drawn Tasks page; M10-S02 opens it with the New task card.
 assert.match(bench,/drawnOnly&&\(screen==="M10-S02"\|\|screen==="M10-S05"\)\?"M10-S03":screen/);
 assert.match(bench,/useState\(drawnOnly&&screen==="M10-S02"\)/);
 // The drawn list has no task panel to open for the nurse.
 assert.match(bench,/onOpen=\{drawnOnly\?undefined:/);
 assert.match(list,/onOpen\?:\(task:Json\)=>void/);
 assert.match(list,/\{!mineRow&&onOpen&&<button/);
});

test("New task is the drawn card: Patient, What to do, Give to, Due, then Cancel and Save, in English and French",()=>{
 const order=["t.patientOpt","t.what","t.to","t.due"].map(k=>form.indexOf("{"+k+"}<"));
 assert.ok(order.every(i=>i>0)&&order.every((v,i)=>i===0||v>order[i-1]),"fields in the drawn order");
 assert.ok(form.indexOf("{t.cancel}")>0&&form.indexOf("{t.cancel}")<form.indexOf(":t.assign}"),"Cancel before Save");
 const compiled=ts.transpileModule(form.slice(form.indexOf("export const NEW_TASK_TEXT"),form.indexOf("} as const;")+"} as const;".length),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const text=new Function(compiled.replace(/export const NEW_TASK_TEXT\s*=/,"return "))();
 assert.deepEqual(Object.keys(text.en).sort(),Object.keys(text.fr).sort());
 assert.equal(text.en.title,"New task");assert.equal(text.fr.title,"Nouvelle tâche");
 for(const k of Object.keys(text.en))assert.ok(text.fr[k]&&text.fr[k]!==text.en[k]||["patient","routine"].includes(k),"French for "+k);
});

test("Save goes through the existing directed-task command with one command id per intent and no invented clinical value",()=>{
 assert.match(form,/directedTaskRequest\(form\)/);
 assert.match(form,/nursingCall\("POST",req\.route,\{commandId:cmds\.id\("create",req\),\.\.\.req\.body\}\)/);
 assert.match(form,/cmds\.done\("create",req\)/);
 assert.match(form,/pri:"ROUTINE"/);
 // The category is the hospital's own active policy: one is used, several are asked for, none is refused in words.
 assert.match(form,/active\.length===1\?active\[0\]/);
 assert.match(form,/\{active\.length>1&&<label/);
 // Colours only through tokens.
 assert.doesNotMatch(read("apps/web/components/nursing/nurse-dw3.module.css").replace(/\/\*[\s\S]*?\*\//g,""),/#[0-9a-f]{3,6}\b/i);
});

test("To verify: the drawn row's Verify sends the task's own verify command (kept: checks a nurse's work)",()=>{
 assert.match(list,/\{tab==="verify"&&k==="verify"&&<button type="button" className=\{"button-primary "\+d2\.rowBtn\}[^>]*data-task-verify=""/);
 assert.match(list,/const act=async\(kind:"accept"\|"perform"\|"verify",task:Json\)=>/);
 assert.match(list,/nursingCall\("POST","tasks\/"\+str\(task\.taskId\)\.toLowerCase\(\)\+"\/"\+kind,\{commandId:cmds\.id\(kind,inputs\),expectedVersion:Number\(task\.version\)\}\)/);
 assert.match(list,/verify:"Verify",verifiedOk:"Saved\. The task is verified\."/);
 assert.match(list,/verify:"Vérifier",verifiedOk:"Enregistré\. La tâche est vérifiée\."/);
});
