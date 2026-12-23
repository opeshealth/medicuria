// Figures and words of drawn pages: nurse load, stores reports, HR reports, the latest emergency activity, and no file or address shown to staff.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),"..","apps","web");
const ts=createRequire(path.join(root,"package.json"))("typescript");
const read=p=>readFileSync(path.join(root,p),"utf8");
const anything=()=>new Proxy(()=>undefined,{get:()=>()=>undefined});
const load=p=>{const m={exports:{}};new Function("module","exports","require",ts.transpileModule(read(p),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m,m.exports,anything);return m.exports;};
test("load per nurse: a bed's own nurse counts before the ward's nurse, and ended assignments do not count",()=>{
 const {nurseLoad}=load("lib/beds/nurse-load.ts");
 assert.deepEqual(nurseLoad(["b1","b2","b3"],[{bedId:"B1",nurseId:"n1",running:true},{bedId:null,nurseId:"n2",running:true},{bedId:"b2",nurseId:"n3",running:false}]),[["n2",2],["n1",1]]);
});
test("stores reports: two currencies are never added together, and units are shown only when nothing has a cost",()=>{
 const r=load("components/stock-office/stock-report.ts"),write=(n,c)=>c?n+" "+c:String(n);
 assert.equal(r.sumLines([{valueMinor:5,currency:"XAF"},{valueMinor:7,currency:"XAF"},{valueMinor:2,currency:"EUR"},{valueMinor:null}],write),"12 XAF + 2 EUR");
 assert.deepEqual(r.issuedToDepartments({byDepartment:[{label:"A",units:2,valueMinor:null},{label:"B",units:9,valueMinor:null}]}),{valued:false,rows:[{label:"B",units:9,valueMinor:null},{label:"A",units:2,valueMinor:null}]});
 assert.equal(r.issuedToDepartments({byDepartment:[{label:"A",units:2,valueMinor:100}]}).valued,true);
});
test("HR reports: joined and left are counted in the year, hours are added by department, and no approved run means no cost",()=>{
 const h=load("lib/hr/people/report-figures.ts");
 assert.deepEqual(h.movedThisYear(["2026-02-01","2025-02-01"],["2026-06-30",undefined],"2026"),{joined:1,left:1});
 assert.deepEqual(h.hourTotals([["A","1.5"],["B","4"],["A","2"],["B",""],["C","x"]]),[["B",4],["A",3.5]]);
 assert.equal(h.staffCost({latestRun:null,byDepartment:[]}),null);
 assert.deepEqual(h.staffCost({latestRun:{periodStart:"2026-11-01",currency:"XAF"},byDepartment:[{name:"A",gross:"100.5"}]}),{rows:[["A",100.5]],month:"2026-11",currency:"XAF"});
});
test("latest emergency activity: the last step of each patient replaces the arrival, newest first",()=>{
 const {latestSteps}=load("components/dashboards/triage/emergency/ed-events.ts");
 const arrivals=[{caseId:"1",patientId:"a",arrivedAt:"2026-12-22T08:00:00Z"},{caseId:"2",patientId:"b",arrivedAt:"2026-12-22T09:00:00Z"}];
 const cases=[{caseId:"1",patientId:"a",stage:"TREATMENT",outcome:null,outcomeAt:null,lastAt:"2026-12-22T10:00:00Z"},{caseId:"2",patientId:"b",stage:null,outcome:null,outcomeAt:null,lastAt:"2026-12-22T11:00:00Z"},
  {caseId:"3",patientId:"c",stage:"LEAVING",outcome:"DISCHARGED",outcomeAt:"2026-12-22T09:30:00Z",lastAt:"2026-12-22T12:00:00Z"}];
 assert.deepEqual(latestSteps(arrivals,cases,5).map(x=>[x.caseId,x.stage,x.outcome]),[["1","TREATMENT",null],["3","LEAVING","DISCHARGED"],["2",null,null]]);
 assert.equal(latestSteps(arrivals,cases,1).length,1);
});
test("staff never see a file name, a service address or a permission code",()=>{
 for(const f of ["components/hr/people/Home.tsx","components/hr/people/Reports.tsx","components/hr/people/forms.ts"])assert.doesNotMatch(read(f),/contracts-needed|\.yaml/,f);
 assert.doesNotMatch(read("components/hr/people/blocks.tsx"),/c\?\.api/);
 assert.doesNotMatch(read("components/pharmacy/drawn/Pharmacy360.tsx"),/permission \(m21/);
 assert.doesNotMatch(read("lib/surgery-and-theatre/theatre-workflow.ts"),/m14 permission|permission m14/);
});
test("the drawn cards and buttons are on their pages",()=>{
 assert.match(read("components/surgery-and-theatre/M14Workbench.tsx"),/Handed over/);
 assert.match(read("components/dashboards/triage/emergency/EdScreens.tsx"),/Has arrived/);
 assert.match(read("components/wards-maternity/WardLists.tsx"),/Load per nurse/);
});
