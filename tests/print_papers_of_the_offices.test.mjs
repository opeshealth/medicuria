// The papers of the offices on the one print engine: payslip, returns, reports, printable lists and records. What is on the paper is the report itself,
// in order, with its totals, its places to sign and the record of its print.
// Run: node --test tests/print_papers_of_the_offices.test.mjs   (Node 22.18+ strips TypeScript types natively)
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {docFromSections,withTotals} from "../apps/web/components/print/print-adapters.ts";
import {listPaper} from "../apps/web/components/print-lists/paper.ts";
const web=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");

test("amounts stand in a table, sums at its foot, places to sign as signatures, and a sentence is a text",()=>{
 const d=docFromSections({title:"Payslip",sections:[{heading:"Earnings",amounts:["Item","Amount"],rows:[["Base","250 000 XAF"]]},{heading:"Totals",sums:true,rows:[["Gross","250 000 XAF"],["Net","240 000 XAF"]]},
  {heading:"Statement",rows:[["We certify that the person above is employed by this hospital.",""]]},{heading:"Signatures",toSign:true,rows:[["Prepared by",null]]}]});
 assert.deepEqual(d.sections.map(s=>s.type),["table","totals","text"]);
 assert.deepEqual(d.sections[0].rows,[["Base","250 000 XAF"]]);assert.equal(d.sections[0].columns[1].align,"right");
 assert.deepEqual(d.sections[1].rows.map(r=>!!r.strong),[false,true]);assert.deepEqual(d.signs,[{label:"Prepared by"}]);
});
test("the last lines that begin with Total are the totals of a table; a table without them stays as it is",()=>{
 const t={type:"table",columns:["#","Name","Amount"],rows:[["1","A","5"],["2","B","7"],["","Total","12"]]};
 assert.deepEqual(withTotals(t).totals,[["","Total","12"]]);assert.equal(withTotals(t).rows.length,2);
 const plain={...t,rows:t.rows.slice(0,2)};assert.equal(withTotals(plain),plain);
});
test("a printable list keeps its groups, its numbering, its colours in words and its reference",()=>{
 const cols=[{label:["Name","Nom"]},{label:["State","État"],nowrap:true}];
 const d=listPaper({sheet:{cols,sections:[{title:"A",rows:[["x",{text:"Free",tone:"normal"}]]},{title:"B",rows:[["y",null]]}],legend:[{tone:"normal",text:"Free"}],notes:["n"]},title:"Beds",id:"bed-list",reference:"BED-20261227-0800-01",date:"d",lang:"fr",signs:true});
 const t=d.sections.find(s=>s.type==="table");
 assert.deepEqual(t.rows.map(r=>r[0]),[1,2]);assert.deepEqual(t.groups,[{before:0,label:"A (1)"},{before:1,label:"B (1)"}]);assert.equal(t.columns[1].label,"Nom");
 assert.equal(t.rows[0][2].tone,"normal");assert.equal(t.rows[1][2],"–");assert.equal(d.signs,"standard");assert.deepEqual([d.record.kind,d.record.ref],["LIST_BED_LIST","BED-20261227-0800-01"]);
});
test("no page of the offices prints by itself: no print window, no paper style of its own",()=>{
 for(const f of ["components/print-lists/PrintListPage.tsx","components/analytics/SheetPreview.tsx","components/statistics/StatPrint.tsx","components/stock-office/StockDetailPages.tsx","components/hr/HrPrint.tsx","components/hr/StaffBadge.tsx","components/office-reports/OfficeReports.tsx","components/reports/ReportParts.tsx","components/StoresControlPanel.tsx"]){
  const s=web(f);assert.doesNotMatch(s,/window\.print|printWithRelease|printElement|PrintLetterhead/,f);assert.match(s,/print\/PrintPreview"|print\/PrintPage"/,f);}
 for(const f of ["components/print-lists/print-lists.css","components/analytics/analytics.module.css","components/statistics/statistics.module.css"])assert.doesNotMatch(web(f),/@page|data-list-print|printCopy/,f);
 // A paper that names no patient (an order to a supplier) keeps its copy number and its check code.
 assert.doesNotMatch(web("components/print/print-engine.ts"),/doc\.business&&waits/);
});
test("staff papers carry the confidentiality line; a stock paper has one language and only a number as its number",()=>{
 for(const f of ["components/hr/HrPrint.tsx","components/hr/people/Frame.tsx"])assert.doesNotMatch(web(f),/business:true/,f);
 const stock=web("components/stock-office/StockDetailPages.tsx");assert.match(stock,/title: name, number: number \|\| null/);assert.doesNotMatch(stock,/number=\{stockRecordName/);
});
test("the reports of the offices open with the key figures of their page",()=>{
 for(const f of ["HrPeriod","PayMonths"])assert.match(web("components/office-reports/"+f+".tsx"),/paperFigures\(/,f);
 for(const f of ["components/office-reports/VehicleUse.tsx","components/stock-office/StockReportTabs.tsx","components/transport/TransportActionsPanel.tsx"])assert.match(web(f),/figures:/,f);
});
test("every sheet can carry its check code in letters, and a last sheet with a few lines is saved",()=>{
 const s=web("components/print/print-engine.ts");assert.match(s,/data-release-code/);assert.match(s,/close\.pages<first\.pages/);
});
