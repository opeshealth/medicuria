// The report pages of the care dashboards (27 December 2026): one period, the period before, and the same numbers on screen, on paper and in the file.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {changeWords,countDays,countRows,inPeriod,periodBefore,rangeWords,reportCsv,reportPaper,reportRange,totalRow} from "../apps/web/components/reports/report-model.ts";

const web="../apps/web/components/";
const read=p=>readFileSync(new URL(web+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const c=(preset,from="",to="")=>({preset,from,to});

test("a period and the one before it cover the same number of hospital days",()=>{
 const today="2026-12-27"; // a Sunday
 assert.deepEqual(reportRange(c("today"),today),{from:today,to:today});
 assert.deepEqual(reportRange(c("week"),today),{from:"2026-12-21",to:today});
 assert.deepEqual(reportRange(c("month"),today),{from:"2026-12-01",to:today});
 assert.equal(reportRange(c("own","2026-12-05","2026-12-01"),today),null);
 assert.equal(reportRange(c("all"),today),"all");
 assert.deepEqual(periodBefore(c("today"),{from:today,to:today}),{from:"2026-12-26",to:"2026-12-26"});
 assert.deepEqual(periodBefore(c("week"),{from:"2026-12-21",to:today}),{from:"2026-12-14",to:"2026-12-20"});
 assert.deepEqual(periodBefore(c("month"),{from:"2026-12-01",to:today}),{from:"2026-11-01",to:"2026-11-27"});
 // 1 to 30 March is compared with February, which is shorter
 assert.deepEqual(periodBefore(c("month"),{from:"2027-03-01",to:"2027-03-30"}),{from:"2027-02-01",to:"2027-02-28"});
 assert.deepEqual(periodBefore(c("own"),{from:"2026-12-10",to:"2026-12-12"}),{from:"2026-12-07",to:"2026-12-09"});
 assert.equal(periodBefore(c("all"),"all"),null);
});

test("a row without a day is counted only under All dates; empty days are counted as 0",()=>{
 assert.equal(inPeriod(null,{from:"2026-12-01",to:"2026-12-27"}),false);assert.equal(inPeriod(null,"all"),true);assert.equal(inPeriod("2026-12-01",null),false);
 const d=countDays(["2026-12-01","2026-12-03","2026-12-03",null],{from:"2026-12-01",to:"2026-12-04"});
 assert.equal(d.by,"day");assert.deepEqual(d.rows.map(r=>r.n),[1,0,2,0]);
 const w=countDays(["2026-10-01","2026-12-27"],{from:"2026-10-01",to:"2026-12-27"});
 assert.equal(w.by,"week");assert.equal(w.rows.reduce((n,r)=>n+r.n,0),2);
 assert.equal(countDays(["2026-01-01","2026-12-27"],"all").by,"month");
 assert.deepEqual(countRows(["b","a","b"],x=>x),[["b",2],["a",1]]);
});

test("changes and totals are never made up",()=>{
 assert.equal(changeWords(null,3),null);assert.equal(changeWords(3,null),null);
 assert.equal(changeWords(5,4).words,"+1 (25 %)");assert.equal(changeWords(2,0).words,"+2");
 assert.deepEqual(totalRow([["x","2","a"],["y","3","b"]],[1],"en"),["Total","5",""]);
 assert.equal(rangeWords("all","fr"),"Toutes les dates");
});

test("the paper, the file and the screen say the same, and an unread part is said",()=>{
 const doc={title:"Theatre report",period:"1 Dec 2026",file:"theatre",figures:[{key:"a",label:"Planned",value:null,before:2}],
  charts:[{key:"r",title:"Rooms",rows:[["=Room 1",3]]},{key:"u",title:"Cycles",rows:[],unread:"Could not be read."}],
  detail:{title:"List",head:["Room","Number"],rows:[["Room 1","3"]],total:["Total","3"]}};
 const csv=reportCsv(doc,"en");
 for(const x of ['"Planned";"—";"2"','"\'=Room 1";"3"','"Could not be read."','"Total";"3"'])assert.ok(csv.includes(x),x);
 const paper=reportPaper(doc,"en");
 assert.equal(paper.kind,"report");assert.equal(paper.period,doc.period);
 const detail=paper.sections.find(s=>s.title==="List");
 assert.deepEqual(detail.totals,[["Total","3"]]);assert.deepEqual(detail.rows,[["Room 1","3"]]);
 // A figure not read stays empty beside its earlier value, a chart comes with the table of its own numbers, and what was not read says so.
 assert.deepEqual(paper.sections[0].items[0],{label:"Planned",value:null,note:"Period before: 2"});
 const chart=paper.sections.findIndex(s=>s.type==="chart");
 assert.deepEqual(paper.sections[chart+1].rows,[["=Room 1",3]]);
 assert.ok(paper.sections.some(s=>s.title==="Cycles"&&s.text==="Could not be read."));
});

test("every care report page uses the one shared set of report parts",()=>{
 for(const f of ["surgery-and-theatre/TheatreRegisters.tsx","wards-maternity/WardScreens.tsx","imaging-drawn/ImagingDrawnPages.tsx","lab/drawn/LabReagentsReports.tsx","pharmacy/drawn/PharmacyDrawnPages.tsx",
  "dashboards/office/ReceptionPages.tsx","dashboards/nurse/NurseDashboard.tsx","dashboards/doctor/drawn/DoctorReports.tsx","dashboards/triage/emergency/EmergencyViews.tsx"])assert.match(read(f),/reports\/ReportParts"/,f);
});

test("reception counts today's arrivals with the service's own counts, not the carried-over list",()=>{
 const s=read("dashboards/office/ReceptionPages.tsx");
 assert.match(s,/<Donut rows=\{stateRows\(ctx\.day,t\)\}/);assert.match(s,/day\.day\.counts\?\.byStage/);
 assert.match(s,/a\.serviceDay===day\.day\.serviceDay/);
});

test("pharmacy shows the last day counted and keeps the ring at its drawn size",()=>{
 assert.match(read("pharmacy/drawn/PharmacyDrawnPages.tsx"),/Date\.parse\(s\(summary\.to\)\)-1/);
 assert.match(read("pharmacy/drawn/pharmacy-drawn-overrides.module.css"),/\.ph-ring\)>svg\{width:120px;height:120px\}/);
});
