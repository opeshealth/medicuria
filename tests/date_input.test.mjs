// The platform's date box: the hospital's date format is shown and typed, the stored value never changes shape, and no screen goes back to the
// browser's own box (which shows 12/22/2026 on an English PC).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import path from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),web=path.join(root,"apps/web");
const d=await import(pathToFileURL(path.join(web,"lib/date-input.ts")).href);
const DMY={dateFormat:"DD/MM/YYYY",timeFormat:"24H"},MDY={dateFormat:"MM/DD/YYYY",timeFormat:"12H"},YMD={dateFormat:"YYYY-MM-DD",timeFormat:"24H"};

test("the box shows the hospital's format, day first by default",()=>{
 assert.equal(d.dateInputText("2026-12-22","date",DMY),"22/12/2026");
 assert.equal(d.dateInputText("2026-12-22","date",{}),"22/12/2026","no setting read yet: day first");
 assert.equal(d.dateInputText("2026-12-22","date",MDY),"12/22/2026");
 assert.equal(d.dateInputText("2026-12-22","date",YMD),"2026-12-22");
 assert.equal(d.dateInputText("2026-12-22T14:05","datetime-local",DMY),"22/12/2026 14:05");
 assert.equal(d.dateInputText("2026-12-22T14:05:09","datetime-local",DMY),"22/12/2026 14:05:09");
 assert.equal(d.dateInputText("2026-12-22T00:05","datetime-local",MDY),"12/22/2026 12:05 AM");
 for(const v of ["",null,undefined,"nonsense"])assert.equal(d.dateInputText(v,"date",DMY),"");
});
test("what is typed becomes the same stored value as before",()=>{
 for(const v of ["22/12/2026","22.12.2026","22-12-2026","22 12 2026","22122026","2026-12-22"," 22/12/2026 "])assert.equal(d.readDateInput(v,"date",DMY),"2026-12-22",v);
 assert.equal(d.readDateInput("3/4/2026","date",DMY),"2026-04-03","3 April, never 4 March");
 assert.equal(d.readDateInput("3/4/2026","date",MDY),"2026-03-04");
 for(const v of ["","22/12","22/12/26","31/02/2026","12/22/2026","22/12/2026 x","0/1/2026"])assert.equal(d.readDateInput(v,"date",DMY),null,v);
 assert.equal(d.readDateInput("29/02/2028","date",DMY),"2028-02-29");
 for(const v of ["22/12/2026 14:05","22/12/2026 14h05","2026-12-22T14:05"])assert.equal(d.readDateInput(v,"datetime-local",DMY),"2026-12-22T14:05",v);
 assert.equal(d.readDateInput("22/12/2026 2:05 pm","datetime-local",DMY),"2026-12-22T14:05");
 for(const v of ["22/12/2026","22/12/2026 25:00","22/12/2026 14:60","22/12/2026 14:05 pm"])assert.equal(d.readDateInput(v,"datetime-local",DMY),null,v);
 for(const f of [DMY,MDY,YMD])for(const v of ["2026-01-02T00:00","2026-12-31T23:59","2026-06-07T12:30:15"])assert.equal(d.readDateInput(d.dateInputText(v,"datetime-local",f),"datetime-local",f),v);
});
test("digits alone are enough on a phone keypad, and deleting is not fought",()=>{
 const type=(digits,kind,f)=>[...digits].reduce((t,c)=>d.typeDateInput(t,t+c,kind,f),"");
 assert.equal(type("22122026","date",DMY),"22/12/2026");assert.equal(type("20261222","date",YMD),"2026-12-22");
 assert.equal(type("221220261405","datetime-local",DMY),"22/12/2026 14:05");
 assert.equal(type("22/12/2026","date",DMY),"22/12/2026","typing the separators too gives them once");
 assert.equal(d.typeDateInput("22/","22","date",DMY),"22");
});
test("the words under the box are in the reader's language",()=>{
 assert.equal(d.dateInputPlaceholder("date",DMY,"en"),"DD/MM/YYYY");assert.equal(d.dateInputPlaceholder("date",DMY,"fr"),"JJ/MM/AAAA");
 assert.match(d.dateProblemWords({why:"format"},"date",DMY,"en"),/not a valid date.*22\/12\/2026/);assert.match(d.dateProblemWords({why:"format"},"date",DMY,"fr"),/pas valable.*22\/12\/2026/);
 assert.deepEqual(d.dateOutside("2026-12-21","2026-12-22"),{why:"min",limit:"2026-12-22"});assert.deepEqual(d.dateOutside("2026-12-23",undefined,"2026-12-22"),{why:"max",limit:"2026-12-22"});
 assert.equal(d.dateOutside("2026-12-22","2026-12-22","2026-12-22"),null);assert.equal(d.dateOutside("","2026-12-22"),null);
 assert.match(d.dateProblemWords({why:"max",limit:"2026-12-22"},"date",DMY,"fr"),/jusqu’au 22\/12\/2026/);
});
test("no screen uses the browser's own date box",()=>{
 // Laid invisibly over a drawn day button that already writes the day in words.
 const OVERLAY=new Set(["components/dashboards/doctor/DoctorDashboard.tsx","components/dashboards/doctor/drawn/GenericDrawn.tsx","components/ui/DateInput.tsx"]);
 const bad=[];
 const walk=dir=>{for(const e of readdirSync(path.join(web,dir),{withFileTypes:true})){
  const p=dir+"/"+e.name;
  if(e.isDirectory()){if(p!=="app/ui")walk(p);continue;}
  if(!e.name.endsWith(".tsx")||OVERLAY.has(p))continue;
  const text=readFileSync(path.join(web,p),"utf8");
  for(const m of text.matchAll(/<input\b(?:=>|[^>])*?type=(?:"(?:date|datetime-local)"|\{[^}]*"(?:date|datetime-local)"[^}]*\})/g))bad.push(p+":"+text.slice(0,m.index).split("\n").length);
 }};
 walk("components");walk("app");
 assert.deepEqual(bad,[],"use components/ui/DateInput");
});
