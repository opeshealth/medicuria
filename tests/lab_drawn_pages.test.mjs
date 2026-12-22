// The owner's approved laboratory drawing (6-laboratory.html, 13 December 2026, "a total replacement"): the drawn sidebar opens a
// laboratory page for every item, each page has English and French words, the style sheet is flat with pure module selectors and drawn
// tokens only, and pages without a backend say so instead of showing made-up figures.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const web="apps/web/";
const PAGES={results:"results",patients:"patients",catalog:"test-catalog",qc:"quality-control",equipment:"equipment",reagents:"reagents-and-inventory",reports:"reports",team:"team-and-tasks",settings:"settings",stock:"stock-requests"};

test("the laboratory sidebar is the drawn one: every item, in the drawn order, opens a page the laboratory work area holds",()=>{
 const nav=JSON.parse(read(web+"lib/app-shell/role-nav.json"));
 const items=nav.drawn.R15.sections.flatMap(s=>s.items);
 assert.deepEqual(items.map(i=>i.en),["Samples","Worklist","Results","Analyser results","Sent out tests","Patients","Test Catalog","Quality Control","Equipment","Reagents & Inventory","Reports","Team & Tasks","Settings","Stock requests"]);
 assert.equal(nav.drawn.R15.home.en,"Dashboard");
 for(const i of items.slice(0,2))assert.ok(!i.href&&i.ids.length,i.en+" opens its laboratory screen");
 for(const i of items.slice(2,-1)){assert.match(i.href,/^\/workforce\/laboratory\/[a-z-]+$/,i.en);assert.equal(i.area,"M11",i.en);}
  // Stock requests is the shared department page (drawings 1 to 6, SYNC-CONTRACT), as in the doctor, nurse and imaging drawn menus: the live /workforce/stock-requests, not the laboratory stub page.
  const stockReq=items.at(-1);assert.equal(stockReq.href,"/workforce/stock-requests",stockReq.en);assert.equal(stockReq.area,undefined,stockReq.en);
 assert.ok(items.find(i=>i.en==="Results").ids.includes("M11-S07"),"verification and release stays on the menu under Results");
 assert.equal(items.at(-1).icon,"Box");
 assert.match(read(web+"components/app-shell/AppShell.tsx"),/const DRAWN_ICONS:Record<string,LucideIcon>=\{[^}]*\bBox\b/);
});

test("each drawn laboratory page has its plain-word address, a server refusal and both languages",()=>{
 const text=read(web+"components/lab/lab-pages-text.ts");
 for(const [key,dir] of Object.entries(PAGES)){
  const file=web+"app/workforce/laboratory/"+dir+"/page.tsx";
  assert.ok(existsSync(new URL("../"+file,import.meta.url)),file);
  assert.match(read(file),new RegExp('<LabPageRoute page="'+key+'"/>'));
  assert.ok(text.includes('"/workforce/laboratory/'+dir+'"'),dir);
 }
 assert.match(read(web+"components/lab/LabPageRoute.tsx"),/redirect\("\/workforce\?refused=1"\)/);
 // Owner, 13 Dec 2026 ("a total swap"): the drawn pages have their own frame; the older laboratory workbench is never their frame.
 assert.match(read(web+"components/lab/LabPageRoute.tsx"),/<LabDrawnScreen page=\{page\}\/>/);
 assert.doesNotMatch(read(web+"components/lab/LabPageRoute.tsx"),/LabWorkbench/);
});

test("no made-up figure: pages without a read keep the drawn place and say so",()=>{
 const pages=read(web+"components/lab/LabDrawnPages.tsx"),text=read(web+"components/lab/lab-pages-text.ts");
 const qc=read(web+"components/lab/drawn/LabQualityEquipment.tsx"),rr=read(web+"components/lab/drawn/LabReagentsReports.tsx"),team=read(web+"components/lab/drawn/LabTeamSettings.tsx");
 assert.match(qc,/qc-runs/,"quality control reads and records real runs");assert.match(qc,/analyzers/,"equipment reads the analyzer register");
 assert.match(rr,/reports\//,"reports read the laboratory aggregates");assert.match(team,/rosters\//,"team reads the published roster");
 assert.equal((text.match(/Not available yet:/g)||[]).length,7);assert.equal((text.match(/Pas encore disponible :/g)||[]).length,7);
 assert.doesNotMatch(pages+qc+rr+team,/localStorage|sessionStorage|Math\.random/);
 assert.match(pages+rr,/—/,"a drawn tile without a source shows a dash, never a number");
});

test("the laboratory overrides sheet (after the drawing's own, Dw6): flat, tokens only, every selector names a module class",()=>{
 const css=read(web+"components/lab/lab-drawn-overrides.module.css").replace(/\/\*[\s\S]*?\*\//g,"");
 assert.doesNotMatch(css,/shadow|gradient|#[0-9a-fA-F]{3,6}\b/);
 for(const rule of css.replace(/@media[^{]*\{/g,"").split("}")){
  const selectors=rule.split("{")[0].trim();if(!selectors)continue;
  for(const sel of selectors.split(/,(?![^(]*\))/))assert.match(sel.trim(),/\.[A-Za-z]/,"pure selector: "+sel);
 }
});

test("Results: the drawn chips filter on what the laboratory service returns, and nothing is written",()=>{
 const pages=read(web+"components/lab/LabDrawnPages.tsx"),text=read(web+"components/lab/lab-pages-text.ts");
 for(const route of ['"orders/status/PROCESSED"','"orders/status/VERIFIED"','"critical/open"'])assert.ok(pages.includes(route),route);
 assert.match(pages,/s\(r\.releasedAt\)!==""/,"released or not is read from the order list, not with one request per order");
 assert.match(pages,/released\[s\(r\.orderId\)\]===false/,"To release: validated orders with no released report");
 assert.match(pages,/released\[s\(r\.orderId\)\]===true/,"Released: validated orders with a released report");
 assert.match(pages,/openCritical\(/,"Critical opens the critical result in the drawn panel, never in the address");
 assert.ok(text.includes('resultTabs:{validate:"To validate",release:"To release",released:"Released",critical:"Critical"}'));
 assert.ok(text.includes('resultTabs:{validate:"À valider",release:"À libérer",released:"Libérés",critical:"Critiques"}'));
 const results=pages.slice(pages.indexOf("function Results"),pages.indexOf("function Patients"));
 assert.match(read(web+"components/lab/drawn/LabDrawnFrame.tsx"),/\{awaiting&&!blocked&&<section[^>]*>\s*<ExpectedResultWorklist lang=\{lang\}\/>/,"the awaited follow-up opens from the drawn Results page");
 assert.match(results,/critical\/sweep/,"escalate overdue posts the sweep command");
});

test("Patients: the patients of the laboratory's own orders, opened in the drawn patient panel",()=>{
 const pages=read(web+"components/lab/LabDrawnPages.tsx");
 const patients=pages.slice(pages.indexOf("function Patients"));
 assert.match(patients,/useLabList\("orders","orders"\)/);
 assert.match(patients,/openPatient\(id\)/);assert.doesNotMatch(patients,/[?&]patientId=/,"no patient reference in an address");
});

test("the drawn toolbars: Register sample opens the request, Scan is not faked, Print worklist uses the universal letterhead",()=>{
 const bench=read(web+"components/lab/LabWorkbench.tsx"),steps=read(web+"components/lab/LabSpecimenSteps.tsx"),print=read(web+"components/lab/LabWorklistPrint.tsx"),text=read(web+"components/lab/lab-text.ts");
 assert.match(bench,/href=\{screenPath\("M11-S02"\)\}><Plus aria-hidden="true"\/>\{t\.bar\.register\}/);
 assert.match(bench,/disabled title=\{t\.bar\.scanNotBuilt\}/);
 assert.match(steps,/<PrintWorklist list=\{list\}\/>/);
 for(const part of ["usePrintLetterhead(lang,!!(openedAt||printedAt))","<PrintLetterhead ","<PrintFooter ","<PrintWatermark ","createPortal(","<LabPaperPreview "])assert.ok(print.includes(part),part);
 // Record before print: the release is recorded (copy number, QR) and printWithRelease then opens the browser print; no bare window.print().
 assert.match(print,/printWithRelease\(\{documentKind:"LAB_WORKLIST"/);assert.doesNotMatch(print,/window\.print\(\)/);
 assert.match(read(web+"components/print/print-release.ts"),/export async function printWithRelease[\s\S]*?recordPrintRelease\([\s\S]*?publish\(rel\)[\s\S]*?\(nativePrint\?\?window\.print\)\.call\(window\)/);
 assert.ok(text.includes('print:"Print worklist"')&&text.includes('print:"Imprimer la liste de travail"'));
 assert.doesNotMatch(read(web+"components/lab/lab-print.css").replace(/\/\*[\s\S]*?\*\//g,""),/shadow|gradient/);
});

test("the home ring and KPI use the drawn words only where the data matches them",()=>{
 const home=read(web+"components/dashboards/diagnostics/DiagnosticsDashboard.tsx");
 assert.match(home,/\{key:"validated",en:"Released",fr:"Libérés",from:\[\]\}/,"Released is counted from releasedAt, not from a status");
 assert.match(home,/const released=\(\)=>known\(verified\?\.phase\?\?"loading"\)\?ordersOf\("VERIFIED"\)\.filter\(r=>typeof r\.releasedAt==="string"&&r\.releasedAt!==""\)\.length:null/,"Released: verified orders whose report is released; a dash while unknown");
 assert.match(home,/\{key:"validate",en:"Validated",fr:"Validés",from:\["VERIFIED"\]\}/);
 assert.match(home,/\{key:"progress",en:"In progress",fr:"En cours",from:\["RECEIVED","PROCESSED"\]\}/);
 assert.match(home,/const n=x\.key==="validated"\?released\(\):x\.from\.length\?count\(x\.from\):null/);
});

// Updated 2026-12-13 (owner: "do exactly as I asked"): the words, chips and toolbars of every drawn laboratory page, and the drawn wordmark.
test("exact drawing: Samples and Worklist chips with their buttons on the same row and the flow under it",()=>{
 const kit=read(web+"components/lab/lab-kit.tsx"),bench=read(web+"components/lab/LabWorkbench.tsx"),steps=read(web+"components/lab/LabSpecimenSteps.tsx"),text=read(web+"components/lab/lab-text.ts");
 assert.match(kit,/<div className=\{css\.drawnRow\}><TabList [\s\S]*?\{tools&&<div className=\{css\.drawnTools\}>\{tools\}<\/div>\}<\/div>\s*\{after\}/);
 assert.match(bench,/\{key:"all",label:t\.tabs\.all,statuses:\["REQUESTED","ACCEPTED","RECOLLECT_REQUIRED","COLLECTED"\]\}/,"All: everything before the bench, as drawn");
 assert.match(bench,/\{key:"received",label:t\.tabs\.received,statuses:\["RECEIVED","PROCESSED","VERIFIED"\]\}/);
 assert.match(bench,/after=\{<LabFlow step=\{DRAWN\["M11-S01"\]\.step\}\/>\}/);
 assert.match(steps,/<BenchList id="lab-bench" drawn tools=\{<PrintWorklist list=\{list\}\/>\} after=\{<LabFlow step=\{3\}\/>\}/);
 assert.match(kit,/priorities:\["STAT","ASAP","URGENT"\]/,"STAT and urgent");
 for(const w of ['enterDrawn:"To enter"','validateDrawn:"To validate"','statUrgent:"STAT and urgent"','enterDrawn:"À saisir"','validateDrawn:"À valider"','statUrgent:"STAT et urgents"'])assert.ok(text.includes(w),w);
});
test("exact drawing: test catalog, reports and team toolbars and words",()=>{
 const pages=read(web+"components/lab/LabDrawnPages.tsx"),text=read(web+"components/lab/lab-pages-text.ts");
 assert.ok(text.includes('catalogTabs:{tests:"Tests",sampleTypes:"Sample types",ranges:"Reference ranges",'),"drawn tab order first");
 assert.ok(text.includes('catalog:"Everything the laboratory can do. A change is proposed with its source and approved by a second person."'));
 assert.ok(text.includes('reports:"Pick a report and a period. Every report can be printed or exported."'));
 assert.match(pages,/\{t\.proposeTest\}/);assert.match(pages,/aria-label=\{t\.findTest\}/,"catalog search filters tests and ranges");
 const rr=read(web+"components/lab/drawn/LabReagentsReports.tsx"),team=read(web+"components/lab/drawn/LabTeamSettings.tsx");
 assert.match(rr,/reports\//,"reports read real aggregates for the period");assert.match(rr,/t\.reportTiles\[0\]/,"report tiles are drawn from the read totals");
 assert.match(team,/aria-label=\{t\.setShift\}/,"set-a-shift is a working form on the draft roster");
});
// Updated 2026-12-22 (owner: one shell): the laboratory has the same bar and logo as everybody; only its search, with the scan button, is its own.
test("the laboratory uses the one bar, with its own search and scan box",()=>{
 const nav=JSON.parse(read(web+"lib/app-shell/role-nav.json"));
 assert.equal(nav.drawn.R15.brand,undefined);assert.equal(nav.drawn.R15.bar.sideLogo,undefined);
 assert.ok(nav.drawn.R15.bar.search.fr&&nav.drawn.R15.bar.scanEvent);
 assert.match(read(web+"components/app-shell/AppShell.tsx"),/ownBar=drawnBar\?\.sideLogo\?drawnBar:null/);
});
test("exact drawing: the home KPI words and the dashes where no read exists",()=>{
 const home=read(web+"components/dashboards/diagnostics/DiagnosticsDashboard.tsx");
 for(const w of ['title:w("Pending (time)","En attente (durée)"),sub:w("Since receipt","Depuis la réception")','<small>{w("Samples","Échantillons")}</small>','w("Expiring within 30 days","Expire sous 30 jours")'])assert.ok(home.includes(w),w);
 assert.equal((home.match(/sub:w\("Today","Aujourd’hui"\)/g)||[]).length,2);
 assert.doesNotMatch(home,/"Validated orders"|"Before receipt"|"On the bench"/);
});
// Findings LAB-06 to LAB-16 of the comparison with the drawing (22 December 2026).
test("a list with nothing to show stands in a white card, and refused, failed, loading and empty read differently",()=>{
 const bits=read(web+"components/lab/lab-drawn-bits.tsx"),css=read(web+"components/lab/lab-drawn-overrides.module.css");
 assert.match(bits,/LINE_ICON=\{empty:Inbox,loading:Clock3,failed:TriangleAlert,denied:Lock\}/);
 assert.match(css,/\.lineCard\{background:var\(--surface\);border:1px solid var\(--border\)/);
 for(const f of ["components/lab/LabDrawnPages.tsx","components/lab/drawn/LabQualityEquipment.tsx","components/lab/drawn/LabReagentsReports.tsx","components/lab/drawn/LabTeamSettings.tsx","components/lab/drawn/LabAnalyserSendout.tsx"])
  assert.doesNotMatch(read(web+f),/<EmptyLine>\{[^}]*(?:lt\.loading|listFailedTitle)/,f+": a failed or unread list is not drawn as an empty one");
});
test("Reagents: every dated lot is read, and a refused stores read is said, on the page and in the report",()=>{
 const bits=read(web+"components/lab/lab-drawn-bits.tsx"),page=read(web+"components/lab/drawn/LabReagentsReports.tsx"),words=read(web+"components/lab/lab-pages-text.ts");
 assert.match(bits,/withinDays="\+ALL_DATED_LOTS_DAYS/);
 assert.equal((page.match(/problem==="denied"/g)||[]).length,2);
 for(const k of ["rgDenied","rgFailedRead","rgLowUnread","rgPartial","rgUndated","rgNoStock"])assert.equal((words.match(new RegExp("\\b"+k+":","g"))||[]).length,2,k+" in English and French");
});
test("what the drawing does not draw stays reachable under More",()=>{
 const eq=read(web+"components/lab/drawn/LabQualityEquipment.tsx"),team=read(web+"components/lab/drawn/LabTeamSettings.tsx");
 assert.match(eq,/<LabHeadMore items=\{\[\{key:"register"/);assert.match(eq,/<LabMore items=\{more\}/);assert.match(eq,/key:"runs"/);
 assert.match(team,/key:"ward"/);assert.doesNotMatch(team,/"Laboratory tasks"\}<\/h3>/);
 for(const f of ["components/lab/lab-pages-text.ts","components/lab/lab-text.ts"])assert.doesNotMatch(read(web+f),/"[^"\n]* analyzers?\b[^"\n]*"/,f+": analyser");
});
test("the catalog and the reports draw their critical chip red, and Reports opens on the hospital's day",()=>{
 const pages=read(web+"components/lab/LabDrawnPages.tsx"),reports=read(web+"components/lab/drawn/LabReagentsReports.tsx");
 assert.match(pages,/k==="critical"\?css\.chip\+" "\+css\.chipCrit/);assert.match(reports,/i===4\?css\.chip\+" "\+css\.chipCrit/);
 assert.match(reports,/periodDays\(period,facilityToday\(\)\)/);
});
