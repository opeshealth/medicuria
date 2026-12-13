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
 assert.deepEqual(items.map(i=>i.en),["Samples","Worklist","Results","Patients","Test Catalog","Quality Control","Equipment","Reagents & Inventory","Reports","Team & Tasks","Settings","Stock requests"]);
 assert.equal(nav.drawn.R15.home.en,"Dashboard");
 for(const i of items.slice(0,2))assert.ok(!i.href&&i.ids.length,i.en+" opens its laboratory screen");
 for(const i of items.slice(2)){assert.match(i.href,/^\/workforce\/laboratory\/[a-z-]+$/,i.en);assert.equal(i.area,"M11",i.en);}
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
 assert.match(read(web+"components/lab/LabWorkbench.tsx"),/page\?<LabDrawnPage page=\{page\}\/>/);
});

test("no made-up figure: pages without a read keep the drawn place and say so",()=>{
 const pages=read(web+"components/lab/LabDrawnPages.tsx"),text=read(web+"components/lab/lab-pages-text.ts");
 for(const k of ["qcEmpty","eqEmpty","reagentsEmpty","reportEmpty","teamEmpty","stockEmpty"])assert.ok(pages.includes("t."+k),k);
 assert.equal((text.match(/Not available yet:/g)||[]).length,6);assert.equal((text.match(/Pas encore disponible :/g)||[]).length,6);
 assert.doesNotMatch(pages,/localStorage|sessionStorage|Math\.random/);
 assert.match(pages,/<b>—<\/b>/,"a drawn tile without a source shows a dash, never a number");
});

test("the laboratory pages style sheet: flat, drawn tokens only, every selector names a module class",()=>{
 const css=read(web+"components/lab/lab-pages.module.css").replace(/\/\*[\s\S]*?\*\//g,"");
 assert.doesNotMatch(css,/shadow|gradient|#[0-9a-fA-F]{3,6}\b/);
 for(const rule of css.replace(/@media[^{]*\{/g,"").split("}")){
  const selectors=rule.split("{")[0].trim();if(!selectors)continue;
  for(const sel of selectors.split(","))assert.match(sel.trim(),/\.[A-Za-z]/,"pure selector: "+sel);
 }
});

test("Results: the drawn chips filter on what the laboratory service returns, and nothing is written",()=>{
 const pages=read(web+"components/lab/LabDrawnPages.tsx"),text=read(web+"components/lab/lab-pages-text.ts");
 for(const route of ['"orders/status/PROCESSED"','"orders/status/VERIFIED"','"critical/open"','"orders/"+id+"/reports"'])assert.ok(pages.includes(route),route);
 assert.match(pages,/released\[s\(r\.orderId\)\]===false/,"To release: validated orders with no released report");
 assert.match(pages,/released\[s\(r\.orderId\)\]===true/,"Released: validated orders with a released report");
 assert.match(pages,/handoffCriticalNotification\(/,"Critical opens the critical result in memory, never in the address");
 assert.ok(text.includes('resultTabs:{validate:"To validate",release:"To release",released:"Released",critical:"Critical"}'));
 assert.ok(text.includes('resultTabs:{validate:"À valider",release:"À libérer",released:"Libérés",critical:"Critiques"}'));
 const results=pages.slice(pages.indexOf("function Results"),pages.indexOf("function Patients"));
 assert.doesNotMatch(results,/\bpost\b/,"the results page only reads");
});

test("Patients: the patients of the laboratory's own orders, opened by an in-memory hand-over",()=>{
 const pages=read(web+"components/lab/LabDrawnPages.tsx");
 const patients=pages.slice(pages.indexOf("function Patients"));
 assert.match(patients,/useLabList\("orders","orders"\)/);
 assert.match(patients,/setPatientHandoff\(id\)/);assert.doesNotMatch(patients,/patientId=/,"no patient reference in an address");
});

test("the drawn toolbars: Register sample opens the request, Scan is not faked, Print worklist uses the universal letterhead",()=>{
 const bench=read(web+"components/lab/LabWorkbench.tsx"),steps=read(web+"components/lab/LabSpecimenSteps.tsx"),print=read(web+"components/lab/LabWorklistPrint.tsx"),text=read(web+"components/lab/lab-text.ts");
 assert.match(bench,/href=\{screenPath\("M11-S02"\)\}><Plus aria-hidden="true"\/>\{t\.bar\.register\}/);
 assert.match(bench,/disabled title=\{t\.bar\.scanNotBuilt\}/);
 assert.match(steps,/<PrintWorklist list=\{list\}\/>/);
 for(const part of ["usePrintLetterhead(lang)","<PrintLetterhead ","<PrintFooter ","<PrintWatermark ","window.print()","createPortal("])assert.ok(print.includes(part),part);
 assert.ok(text.includes('print:"Print worklist"')&&text.includes('print:"Imprimer la file"'));
 assert.doesNotMatch(read(web+"components/lab/lab-print.css").replace(/\/\*[\s\S]*?\*\//g,""),/shadow|gradient/);
});

test("the home ring and KPI use the drawn words only where the data matches them",()=>{
 const home=read(web+"components/dashboards/diagnostics/DiagnosticsDashboard.tsx");
 assert.match(home,/\{key:"validated",en:"Released",fr:"Libérés",from:\[\]\}/,"Released has no source yet and shows a dash");
 assert.match(home,/\{key:"validate",en:"Validated",fr:"Validés",from:\["VERIFIED"\]\}/);
 assert.match(home,/\{key:"progress",en:"In progress",fr:"En cours",from:\["RECEIVED","PROCESSED"\]\}/);
 assert.match(home,/const n=x\.from\.length\?count\(x\.from\):null/);
});
