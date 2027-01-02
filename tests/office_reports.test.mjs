// The figures of the office report pages: periods, comparisons, and the rule that a list the service cut is never shown as a total.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {arrivalsOf,boardArrivals} from "../apps/web/components/dashboards/triage/emergency/ed-arrivals.ts";
import {before,byMonth,change,csvText,mayBeCut,moneyDays,moneyOfPeriod,rangeOf,registerLine} from "../apps/web/lib/office-reports/figures.ts";
import {hrReport} from "../apps/web/lib/office-reports/hr.ts";

const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");
const own={preset:"custom",from:"2026-12-01",to:"2026-12-10"};
test("the period is made of hospital days, and the period before is as long",()=>{
 assert.deepEqual(rangeOf({preset:"today",from:"",to:""},"2026-12-27"),{from:"2026-12-27",to:"2026-12-27"});
 assert.deepEqual(rangeOf({preset:"week",from:"",to:""},"2026-12-27"),{from:"2026-12-21",to:"2026-12-27"});
 assert.deepEqual(rangeOf({preset:"month",from:"",to:""},"2026-12-27"),{from:"2026-12-01",to:"2026-12-27"});
 assert.deepEqual(rangeOf(own,"2026-12-27"),{from:"2026-12-01",to:"2026-12-10"});
 for(const bad of [{...own,from:""},{...own,from:"2026-12-11"},{...own,from:"2024-01-01"}])assert.equal(rangeOf(bad,"2026-12-27"),null);
 assert.equal(rangeOf({preset:"all",from:"",to:""},"2026-12-27"),null);
 assert.deepEqual(before({from:"2026-12-01",to:"2026-12-10"}),{from:"2026-11-21",to:"2026-11-30"});
});
test("a change from nothing has no percentage, and an unknown figure is not compared",()=>{
 assert.deepEqual(change(12,10),{was:10,pct:20});assert.deepEqual(change(3,0),{was:0,pct:null});assert.equal(change(3,null),null);
});
test("money is the service's day sums: deposits included, currencies apart, never compared further back than the service goes",()=>{
 const day=(d,amountMinor,receipts,depositsMinor)=>({day:d,amountMinor,receipts,depositsMinor});
 const answer={currencies:[{currency:"XAF",byDay:[day("2026-12-08",100,1,0),day("2026-12-09",200,1,50),day("2026-12-10",300,2,0),day("2026-12-11",999,9,0)]},{currency:"EUR",byDay:[day("2026-12-10",7,1,0)]}]};
 const [xaf,eur]=moneyOfPeriod(answer,{from:"2026-12-09",to:"2026-12-10"},true);
 assert.deepEqual([xaf.amountMinor,xaf.receipts,xaf.depositsMinor,xaf.was],[550,3,50,100]);assert.equal(eur.amountMinor,7);
 assert.equal(moneyOfPeriod(answer,{from:"2026-12-09",to:"2026-12-10"},false)[0].was,null);
 assert.deepEqual(moneyOfPeriod(null,{from:"2026-12-09",to:"2026-12-10"},true),[]);
 assert.deepEqual(moneyDays({from:"2026-12-01",to:"2026-12-27"},"2026-12-27"),{days:54,compared:true});
 assert.equal(moneyDays({from:"2026-01-10",to:"2026-12-27"},"2026-12-27").compared,false);
 assert.equal(moneyDays({from:"2025-01-01",to:"2025-01-31"},"2026-12-27"),null,"further back than the service adds up");
 assert.deepEqual(byMonth(xaf.days).map(x=>[x.day,x.amountMinor]),[["2026-12",550]]);
});
test("one currency: the page head alone prints and exports the money of the period",()=>{
 assert.match(read("components/office-reports/MoneyPeriod.tsx"),/bare=\{parts\.length===1\}/);assert.match(read("components/office-reports/OfficeReports.tsx"),/\{!bare&&<SheetActions/);
});
test("a register that may be cut is never compared, and rows without a date are said",()=>{
 const rows=[{state:"Open",day:"2026-12-05"},{state:"Closed",day:"2026-11-25"},{state:"Open",day:null}],r={from:"2026-12-01",to:"2026-12-10"};
 const l=registerLine({id:"a",name:"A",phase:"ready",rows,cut:false},r);assert.deepEqual([l.now,l.was,l.undated],[1,1,1]);
 assert.equal(registerLine({id:"a",name:"A",phase:"ready",rows,cut:true},r).was,null);
 assert.equal(registerLine({id:"a",name:"A",phase:"ready",rows,cut:false},null).now,3);
 assert.equal(mayBeCut(100),true);assert.equal(mayBeCut(37),false);
});
test("an exported cell cannot run as a formula, and a negative amount stays a number",()=>{
 const t=csvText([["=1+1","-250",'say "hi"']]);assert.ok(t.includes('"\'=1+1"')&&t.includes('"-250"')&&t.includes('"say ""hi"""'));
});
test("the HR report counts one period, for the hospital or one department",()=>{
 const x={people:[{dept:"Lab",left:false,hired:"2026-12-03"},{dept:"Ward",left:false,hired:null},{dept:"Lab",left:true,hired:"2020-01-01"}],exits:[{dept:"Lab",day:"2026-12-04",n:1}],
  leave:[{dept:"Ward",from:"2026-11-28",to:"2026-12-02"}],absences:[{dept:"Ward",day:"2026-11-25",n:1}],overtime:[{dept:"Lab",day:"2026-12-05",n:2.5}]};
 const r=hrReport(x,{from:"2026-12-01",to:"2026-12-10"});
 assert.deepEqual(r.now,{staff:2,joined:1,left:1,leave:1,absences:0,hours:2.5});assert.equal(r.was.absences,1);
 assert.deepEqual(r.lines.map(l=>l.dept),["Lab","Ward"]);assert.equal(hrReport(x,{from:"2026-12-01",to:"2026-12-10"},"Ward").now.staff,1);
});
test("every office report page offers a period and the same numbers in a table",()=>{
 for(const p of ["components/drawn-support/register/RegisterPages.tsx","components/identity-and-access/admin-it/Pages.tsx","components/programmes/drawn/Pages.tsx","components/support-clinics/register/Workspace.tsx"]){
  assert.match(read(p),/<RegisterReport /,p);assert.match(read(p),/useOfficePeriod\("all"\)/,p);}
 assert.match(read("components/hr/people/Reports.tsx"),/<HrPeriod /);assert.match(read("components/hr/pay/Misc.tsx"),/<PayMonths\/>/);
 assert.match(read("components/analytics/director/Reports.tsx"),/<ReportFigures w=\{w\}\/>/);assert.match(read("components/stock-office/StockReportTabs.tsx"),/<SheetTable sheet=\{sheet\}\/>/);
 const money=read("components/billing-and-cashier/cx/Reports.tsx");assert.match(money,/\{money\.node\}/);assert.doesNotMatch(money,/window\.print\(\)/,"Print gives the figures on the letterhead, not the screen");
 const words=read("components/office-reports/words.ts"),keys=s=>[...s.matchAll(/(?:^|[,{\s])([a-zA-Z]+):(?=["(])/g)].map(m=>m[1]).sort();
 const [en,fr]=words.split(/\n fr:/);assert.deepEqual(keys(en.split(/\n en:/)[1]),keys(fr));
});
test("today's emergency arrivals are the registrations of the statistics service, and an unread figure is never 0",()=>{
 const row=(dims,value,indicatorKey="triage.emergency_registrations")=>({indicatorKey,dims,value});
 assert.deepEqual(arrivalsOf([row({},"3"),row({category:"AMBULANCE"},"1"),row({category:"WALK_IN"},"2"),row({sex:"male"},"3"),row({},"9","triage.arrivals")]),{total:3,byMode:[["AMBULANCE",1],["WALK_IN",2]]});
 assert.equal(arrivalsOf([]),null);assert.deepEqual(arrivalsOf([row({},"0")]),{total:0,byMode:[]});
 assert.equal(boardArrivals({}),null);assert.equal(boardArrivals(undefined),null);assert.deepEqual(boardArrivals({WALK_IN:2}),{total:2,byMode:[["WALK_IN",2]]});
});
test("lists that show the same records are not added together, and a cut list says so on its card",()=>{
 const page=read("components/drawn-support/register/RegisterPages.tsx"),parts=read("components/office-reports/OfficeReports.tsx");
 assert.match(page,/<RegisterReport [^>]*\bshared\b/);assert.match(page,/cut:state\.cut\|\|undefined/);assert.match(page,/OW\[lang\]\.cutList/);
 assert.match(parts,/total:shared\?undefined:/);assert.match(parts,/\.\.\.\(shared\?\[\]:\[\{icon:Rows3/);
 assert.match(read("components/identity-and-access/admin-it/Pages.tsx"),/cut:data\.reads\[p\]\?\.cut/);assert.match(read("lib/identity-and-access/admin-it/bindings/fleet.ts"),/size:20\}\}\),20\)/);
});
test("vehicle names come from the vehicles, laboratory reasons from the full count, theatre figures wait for the cancelled cases",()=>{
 const use=read("components/office-reports/VehicleUse.tsx");assert.match(use,/transport\/board\?limit=100/);assert.doesNotMatch(use,/list\("items"\)/);
 const lab=read("components/lab/drawn/LabReagentsReports.tsx");assert.match(lab,/rows:pairs\(rows\(data\.rejectedReasons\)/);assert.match(lab,/note:cutNote\|\|undefined/);
 assert.match(read("components/surgery-and-theatre/TheatreRegisters.tsx"),/unreadOf\(opsRead\)\?\?unreadOf\(cancelRead\)/);
});
test("a register printed from a part of a list says so, and a destruction names its witness",async()=>{
 const {readFileSync}=await import("node:fs"),src=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const hr=src("apps/web/components/hr/people/Reports.tsx");
 assert.match(hr,/foot\(leave\.rows\.length,leave\.total\)/);assert.match(hr,/foot\(st\.rows\.length,st\.total\)/);assert.match(hr,/This register is not complete/);
 assert.match(src("apps/web/components/hr/people/ListPage.tsx"),/data\.capped\?t\(`This list is not complete/);
 const desk=src("apps/web/components/dashboards/office/ReceptionPages.tsx");
 assert.match(desk,/day\.day\.truncated\?\{note:/);assert.equal(desk.match(/registerSheet\(todaysArrivals\(ctx\.day\),[a-z.]+,ctx\.day\)/g)?.length,2);
 const money=src("apps/web/components/billing-and-cashier/cx/Reports.tsx");
 assert.match(money,/type:"find" as const,find:findAccount/);assert.match(money,/type:"find" as const,find:findInvoice/);assert.match(money,/Only the first 200 are shown\./);
 assert.match(src("services/operations-core/src/main/java/org/medicuria/operations/StockOfficeService.java"),/f\.form_kind='DESTRUCTION' AND f\.subject_id=d\.disposal_id/);
 assert.match(src("apps/web/components/stock-office/StockDetailPages.tsx"),/nameOf\(lines\[0\]\.witnessId\)/);
});
test("letters say only what is true, claims are asked for one patient, and an export carries the hospital's date",async()=>{
 const {readFileSync}=await import("node:fs"),src=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const file=src("apps/web/components/hr/people/StaffFile.tsx");
 assert.match(file,/const notEmployed=s\.status==="TERMINATED"\?/);assert.match(file,/refusal\(kind\)\?p\.fail\(refusal\(kind\)!\)/);assert.match(file,/has worked at this hospital as \$\{job\} since/);
 assert.match(src("apps/web/components/billing-and-cashier/cx/Accounts.tsx"),/useIns\(patientRefOf\(d\)\?"claims":null,\{limit:100,patientRef:str\(d\.patientRef\)\}\)/);
 assert.match(src("services/insurance-core/src/main/java/org/medicuria/insurance/InsuranceStore.java"),/medicuria_insurance\.claims WHERE cell_id=\? AND facility_id=\? AND patient_ref=\?/);
 const books=src("apps/web/components/billing-and-cashier/cx/Books.tsx");
 assert.match(books,/"ledger-export-"\+facilityToday\(\)/);assert.doesNotMatch(books,/download=[^;]*toISOString/);
 assert.match(src("apps/web/components/print/print-release.ts"),/kind\+"-"\+facilityToday\(\)/);
 const stock=src("apps/web/components/stock-office/StockReportTabs.tsx");
 assert.match(stock,/Number\(lost\.movementsWithoutCost\?\?0\)>0/);assert.match(stock,/uncosted>0&&/);
 assert.match(src("apps/web/components/hr/pay/docs.ts"),/m\(lang,run\.totalNet,c\)\]\]:\[\]/);
});
test("a register report prints the rows of the chosen period only, and says which period",()=>{
 const card=read("components/drawn-support/register/RegisterPages.tsx").split("function ReportCard(")[1].split("\n}\n")[0];
 assert.match(card,/inside=state\.rows\.filter\(x=>rowInPeriod\(x\.at,range\)\)/);
 assert.match(card,/rows:inside\.map\(x=>\[x\.id,/,"the paper has the rows counted on the card");assert.doesNotMatch(card,/rows:state\.rows\.map\(x=>\[x\.id/);
 assert.match(card,/filters:\[periodWords\(range,lang\)\]/);assert.match(card,/warnings:\[cut&&OW\[lang\]\.cutList\]/);
 assert.match(card,/disabled=\{state\.phase!=="ready"\|\|!inside\.length\}/,"no empty paper");
});
