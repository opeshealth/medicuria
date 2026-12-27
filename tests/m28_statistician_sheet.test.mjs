// Statistician preview, print and export: the pure sheet functions and the static rules of the screens.
// Run: node --test tests/m28_statistician_sheet.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const root=join(dirname(fileURLToPath(import.meta.url)),"..");
const web=join(root,"apps/web");
const {safeCell,sheetCsv,sheetFilename}=await import(pathToFileURL(join(web,"lib/analytics/sheet.mjs")).href);
const read=p=>readFileSync(join(web,p),"utf8");

test("a cell that a spreadsheet would run as a formula is neutralised, a number is not",()=>{
 assert.equal(safeCell("=SUM(A1)"),"'=SUM(A1)");
 assert.equal(safeCell("+33 1"),"'+33 1");
 assert.equal(safeCell("@cmd"),"'@cmd");
 assert.equal(safeCell("-12.5"),"-12.5");
 assert.equal(safeCell("-12,5"),"-12,5");
 assert.equal(safeCell("-1+1"),"'-1+1");
 assert.equal(safeCell(null),"");
 assert.equal(safeCell(42),"42");
});

test("the CSV carries title, period, notes, header and rows, quoted where needed",()=>{
 const csv=sheetCsv({title:"Activity, monthly",period:"01/11/2026 to 30/11/2026",facility:"Demo Hospital",generated:"Prepared 08/12/2026",notes:["Hidden groups are not zero."],
  columns:["Indicator","Value","State"],rows:[["Admissions","120","Available"],["Deaths \"in ward\"","","Hidden"],["=evil","5","Available"]]});
 assert.ok(csv.startsWith("﻿"));
 const lines=csv.slice(1).split("\r\n");
 assert.equal(lines[0],'"Activity, monthly"');
 assert.equal(lines[1],"01/11/2026 to 30/11/2026");
 assert.equal(lines[2],"Demo Hospital");
 assert.equal(lines[4],"Hidden groups are not zero.");
 assert.equal(lines[5],"");
 assert.equal(lines[6],"Indicator,Value,State");
 assert.equal(lines[7],"Admissions,120,Available");
 assert.equal(lines[8],'"Deaths ""in ward""",,Hidden');
 assert.equal(lines[9],"'=evil,5,Available");
 assert.equal(lines.at(-1),"");
});

test("a hidden figure is exported as an empty cell with its state, never as zero",()=>{
 const csv=sheetCsv({title:"t",period:"p",notes:[],columns:["a","b"],rows:[["x",""]]});
 assert.ok(!/,0\r\n/.test(csv));
});

test("file names are plain ASCII with the day",()=>{
 assert.equal(sheetFilename("Tableau de bord des opérations","2026-12-08"),"tableau-de-bord-des-operations-2026-12-08.csv");
 assert.equal(sheetFilename("  ","x"),"report.csv");
 assert.equal(sheetFilename("../../etc/passwd","2026-01-02T10:00:00Z"),"etc-passwd-2026-01-02.csv");
});

test("dashboard and reports offer preview, print and export through the shared preview",()=>{
 for(const f of ["components/analytics/Dashboard.tsx","components/analytics/Reports.tsx","components/analytics/Analytics.tsx"]){
  const src=read(f);
  assert.ok(src.includes("SheetActions"),f+": uses the shared actions");
  assert.ok(!/window\.print\(\)/.test(src),f+": printing goes through the preview, not the whole page");
 }
 const preview=read("components/analytics/SheetPreview.tsx");
 assert.ok(preview.includes("showModal"),"a real modal dialog");
 assert.ok(preview.includes("createPortal"),"rendered beside the page so print shows only the sheet");
 assert.ok(preview.includes("sheetCsv")&&preview.includes("sheetFilename"));
 assert.ok(preview.includes("data-m28-print")&&read("app/globals.css").includes("data-m28-print"),"printing shows the in-flow copy alone");
 assert.ok(preview.includes("csvRows"),"the file carries plain values, not display text");
});

// 2026-12-19 drawn-only demo sign-in: the page lists the drawn job cards; the old single-step "statistician" card is kept as an
// account (the job's home and menu come from it) but is no longer offered. The statistician signs in through the drawn job card.
test("the statistician signs in through the drawn job card, which opens the analytics home",()=>{
 const src=read("lib/demo-login.mjs");
 assert.match(src,/role\("statistician","analyticsviewer",home\("M28"\),"R38S","Statistician","Statisticien"\)/);
 const drawn=JSON.parse(read("lib/demo-signin-drawn-roles.json"));
 const offered=drawn.drawings.flatMap(d=>d.roles);
 assert.ok(offered.includes("job-statistician"),"the drawn job card is offered");
 assert.ok(!offered.includes("statistician"),"the old single-step card is not offered");
 const card=JSON.parse(read("lib/job-cards.json")).find(c=>c.id==="job-statistician");
 assert.deepEqual([card.persona,card.area,card.menu,card.like,card.second],["jobstatistician","M28","JOB-STATISTICIAN","statistician",false]);
 const open=JSON.parse(read("lib/demo-signin-departments.json")).departments.flatMap(d=>d.roles);
 assert.ok(open.includes("job-statistician")&&!open.includes("statistician"),"the open list offers the job card too");
 assert.ok(read("app/login/page.tsx").includes("signInDepartments("),"the page lists the departments");
});

test("a direct print or export is described to the audit trail by fixed words and a row count only",async()=>{
 const {outputRecord}=await import(pathToFileURL(join(web,"lib/analytics/sheet.mjs")).href);
 const base={title:"Secret title",period:"p",day:"2026-12-01",columns:["a"],rows:[["1"],["2"]],notes:[]};
 assert.deepEqual(outputRecord({...base,record:{subject:"DASHBOARD"}},"PRINT"),{kind:"PRINT",subject:"DASHBOARD",rows:2});
 assert.deepEqual(outputRecord({...base,csvRows:[["1"],["2"],["3"]],record:{subject:"RUN",runId:"00fc7ee9-e48f-4baf-aeea-19e18d8aca2a"}},"EXPORT_CSV"),
  {kind:"EXPORT_CSV",subject:"RUN",runId:"00fc7ee9-e48f-4baf-aeea-19e18d8aca2a",rows:3});
 assert.deepEqual(outputRecord({...base,record:{subject:"METRIC_VALUES",domain:"FINANCIAL",periodStart:"2026-12-01",periodEnd:"2026-12-08"}},"PRINT"),
  {kind:"PRINT",subject:"METRIC_VALUES",domain:"FINANCIAL",periodStart:"2026-12-01",periodEnd:"2026-12-08",rows:2});
 assert.equal(JSON.stringify(outputRecord({...base,record:{subject:"DASHBOARD"}},"PRINT")).includes("Secret"),false);
 assert.throws(()=>outputRecord(base,"PRINT"),/record/);
 assert.throws(()=>outputRecord({...base,record:{subject:"DASHBOARD"}},"PDF"),/kind/);
});

test("the browser may reach the audit route, and every sheet is recorded before it is printed or saved",async()=>{
 const {isAllowed}=await import(pathToFileURL(join(web,"lib/analytics/proxy-policy.ts")).href);
 assert.equal(isAllowed("POST","outputs"),true);
 assert.equal(isAllowed("GET","outputs"),false);
 const preview=read("components/analytics/SheetPreview.tsx");
 // No print window and no file without the record: both go through the one function that records first.
 assert.equal((preview.match(/window\.print\(\)|printWithRelease\(/g)??[]).length,1,"one print, through the universal print release");
 assert.equal((preview.match(/\bsave\(/g)??[]).length,2);
 assert.match(preview,/async function recorded\(/);
 assert.match(preview,/call\("POST","outputs"/);
 const sheets=read("components/analytics/sheets.ts");
 assert.equal((sheets.match(/record:\{subject:/g)??[]).length,3);
});
