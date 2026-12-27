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
 assert.deepEqual(items.map(i=>i.en),["Samples","Worklist","Results","Analyser results","Sent out tests","Patients","Test Catalog","Quality Control","Equipment","Reagents & Inventory","Reports","Team & Tasks","Settings","Stock requests","Stock requests"]);
 assert.equal(nav.drawn.R15.home.en,"Dashboard");
 for(const i of items.slice(0,2))assert.ok(!i.href&&i.ids.length,i.en+" opens its laboratory screen");
 for(const i of items.slice(2,-2)){assert.match(i.href,/^\/workforce\/laboratory\/[a-z-]+$/,i.en);assert.equal(i.area,"M11",i.en);}
  // Stock requests is the shared department page (drawings 1 to 6, SYNC-CONTRACT), as in the doctor, nurse and imaging drawn menus: the live /workforce/stock-requests, not the laboratory stub page.
  // Where the hospital chose the laboratory's own page (lab.stockRequestsPage), the second line stands in its place; never both.
  const stockReq=items.at(-2),own=items.at(-1);assert.deepEqual([stockReq.setting.hideWhen,own.setting.showWhen,own.href],["LABORATORY","LABORATORY","/workforce/laboratory/stock-requests"]);
assert.equal(stockReq.href,"/workforce/stock-requests",stockReq.en);assert.equal(stockReq.area,undefined,stockReq.en);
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

test("the drawn toolbars: Register sample opens the request, Scan opens the real scan panel, Print worklist uses the universal letterhead",()=>{
 const flow=read(web+"components/lab/drawn/LabFlow.tsx"),print=read(web+"components/lab/LabWorklistPrint.tsx"),text=read(web+"components/lab/lab-text.ts");
 assert.match(flow,/onClick=\{\(\)=>openRegister\(\)\}><Plus aria-hidden="true"\/>/);assert.match(flow,/onClick=\{openScan\}><QrCode/);
 assert.match(flow,/<PrintWorklist list=\{bench\} className=\{pages\.chip\}\/>/);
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
 const flow=read(web+"components/lab/drawn/LabFlow.tsx");
 assert.match(flow,/key:"all",en:"All",fr:"Tout",match:r=>\["REQUESTED","ACCEPTED","RECOLLECT_REQUIRED","COLLECTED"\]/,"All: everything before the bench, as drawn");
 assert.match(flow,/key:"received",en:"Received",fr:"Reçu",match:r=>\["RECEIVED","PROCESSED","VERIFIED"\]/);
 assert.match(flow,/<Flow now=\{1\}\/>/);assert.match(flow,/<Flow now=\{3\}\/>/);
 for(const w of ['en:"To enter",fr:"À saisir"','en:"To validate",fr:"À valider"','en:"STAT and urgent",fr:"STAT et urgents"'])assert.ok(flow.includes(w),w);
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

// 22 December 2026 (owner: the old look goes, for every role): the drawn pages are the only laboratory screens.
test("the older laboratory screens are gone, and every role opens the drawn pages under its own rights",async()=>{
 for(const f of ["LabWorkbench","LabSpecimenSteps","LabResultSteps","LabPatientTask","LabSettings"])assert.ok(!existsSync(new URL("../"+web+"components/lab/"+f+".tsx",import.meta.url)),f);
 const page=read(web+"app/workforce/clinical/[screenId]/page.tsx"),route=read(web+"components/lab/LabPageRoute.tsx");
 assert.doesNotMatch(page+read(web+"app/workforce/clinical/[screenId]/screens.tsx"),/LabWorkbench/);
 assert.match(page,/<LabDrawnScreen key=\{screenId\} page=\{labStepPage\(screenId\)\?\?"samples"\} start=\{screenId==="M11-S02"\?"register":undefined\}\/>/);
 assert.match(page,/existing=\{<LabViewerScope [^>]*><LabDrawnScreen page="results"\/>/,"a result opened from the doctor's inbox");
 assert.ok(page.indexOf('if(access==="role"||access==="off")redirect(')<page.indexOf('if(screen.module==="M11"){'),"the access check runs first");
 assert.match(route,/labViewer\(dashboardProfile\(shell\.roleProfile\),shell\.statuses\)/);
 const ts=await import("typescript").then(m=>m.default??m);
 const js=ts.transpileModule(read(web+"components/lab/lab-drawn-route.ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const {labStepPage,labViewer}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
 assert.deepEqual(["M11-S01","M11-S02","M11-S03","M11-S04","M11-S05","M11-S06","M11-S07","M11-S08","M11-S09","M12-S01"].map(labStepPage),["samples","samples","samples","samples","worklist","worklist","results","results","results",null]);
 assert.deepEqual(labViewer("R15",{M05:"ready",M08:"ready"}),{office:false,next:[]},"the laboratory sees its drawing alone");
 assert.deepEqual(labViewer("R01",{M05:"ready",M08:"ready",M12:"off",M02:"role"}),{office:true,next:["M05-S01","M08-S03","M05-S02"]},"no link to a work area the person cannot open");
});
test("nothing the older screens did is lost: record page, patient view, request, cancel, corrections, notes, forms and next steps",()=>{
 const flow=read(web+"components/lab/drawn/LabFlow.tsx"),frame=read(web+"components/lab/drawn/LabDrawnFrame.tsx"),pages=read(web+"components/lab/LabDrawnPages.tsx");
 // The order's record page, and the patient handed over from a chart or a list.
 assert.match(flow,/<RecordLink href=\{recordPath\("labOrder",/);
 assert.match(frame,/takeActivePatient\(\)/);assert.match(frame,/setStep\(\{kind:"patient",id:patient\.patient\}\)/);
 for(const key of ["register","scan","order"])assert.ok(frame.includes('"'+key+'"'),key);
 assert.match(frame,/query\.delete\(k\)/,"an order reference does not stay in the address");
 // The request: several tests, the visit, the reason, the collection instructions, every priority, a confirmation for the clinician.
 const request=flow.slice(flow.indexOf("export function RegisterPanel"));
 for(const part of ["<EncounterPicker ","orderReason(indication,copied,300)","indication:reasonText","collectionConstraints:constraints.trim()",'["ROUTINE","URGENT","ASAP","STAT"]',"{encounterId}),priority,tests,","office&&!await confirm(","announceQueueChanged()","t.needEncounter"])assert.ok(request.includes(part),part);
 // Steps: cancel before and after collection, the bedside instructions, entry again while nobody validated, one value at a time.
 assert.match(flow,/mayOrder&&order\.status==="REQUESTED"&&<CancelOrder/);
 assert.equal((flow.match(/<CollectionNote order=\{order\}\/>/g)||[]).length,2,"at acceptance and at collection");
 assert.match(flow,/mayEnter=mayAddLines\(order/);assert.match(flow,/"Include this result","Inclure ce résultat"/);
 assert.match(flow,/id="le-pick"/,"the sample is chosen when several are on the bench");
 // Notes on the sign-off, the critical acknowledgement and the corrected report; another reason and another unit for a correction.
 assert.match(flow,/"\/acknowledge",signNote\.trim\(\)\?\{note:signNote\.trim\(\)\}:\{\}/);
 assert.match(flow,/readBackConfirmed:true,\.\.\.told,\.\.\.\(note\.trim\(\)/);assert.match(flow,/reasonCode:why,\.\.\.\(note\.trim\(\)/);
 assert.match(flow,/<option value="OTHER">/);assert.match(flow,/id="la-unit"/);
 // The hospital forms, the next clinical steps, both events after a validation or a release, the last overdue check, the offered tests.
 assert.match(flow,/labLabelPath\(id\)/);assert.match(flow,/labPrintPath\(id\)/);
 for(const screen of ["M05-S01","M08-S03","M12-S02","M05-S02","M02-S02"])assert.ok(flow.includes('["'+screen+'"'),screen);
 assert.match(flow,/new Event\(LAB_RESULTS_CHANGED\)\);announceQueueChanged\(\);/);assert.equal((flow.match(/announceLabResults\(\);/g)||[]).length,4);
 assert.match(pages,/"critical\/sweep\/last",true/);assert.match(pages,/<OfferedLabPicker /);assert.match(flow,/t\.rangesMissing/);
});
// 22 December 2026 (owner): the laboratory sees, changes, prints and exports its tests with ranges and prices.
test("the test catalog: scientist proposes, manager approves, and the list prints and exports",()=>{
 const pages=read(web+"components/lab/LabDrawnPages.tsx"),out=read(web+"components/lab/LabTestListOutput.tsx"),jobs=read("deploy/synthetic/init/job-accounts.catalog");
 const members=job=>jobs.split("\n").find(l=>l.startsWith(job+"|")).split("|")[2].split(/[,;]/);
 assert.ok(members("joblaboratoryscientist").includes("labconfigmaker"));assert.ok(!members("joblaboratoryscientist").includes("labconfigchecker"));
 assert.ok(members("joblaboratorymanager").includes("labconfigchecker"));
 assert.match(pages,/r\.proposedByMe&&r\.ownProposalAllowed!==true\?[^:]+:!may\.review\?/,"no approve button on the own proposal, nor without the right");
 assert.match(pages,/"\/retirement",\{sourceRef:body\.sourceRef\}/,"a new unit removes the range in the old one");
 assert.match(read(web+"components/print/ListOutput.tsx"),/<PrintLetterhead model=\{model\}/);assert.match(out,/documentKind="LAB_TEST_LIST"/);
 assert.match(out,/\.\.\.\(prices\?\["prices" as const\]:\[\]\)/,"no price column without the billing right");
});

// 27 December 2026 (owner: a button that is missing is added, and only for the job that may use it).
test("the laboratory's buttons are complete and follow the rights the service asks for",()=>{
 const pages=read(web+"components/lab/LabDrawnPages.tsx"),flow=read(web+"components/lab/drawn/LabFlow.tsx"),eq=read(web+"components/lab/drawn/LabQualityEquipment.tsx"),out=read(web+"components/lab/drawn/LabAnalyserSendout.tsx");
 // The button of the ranges and of the critical limits proposes one of those.
 assert.match(pages,/tab==="ranges"\?"REFERENCE_INTERVAL":tab==="critical"\?"CRITICAL_LIMIT"/);
 // The patient's panel registers a paper request for that patient.
 assert.match(flow,/!office&&mayRegister&&uuid\.test\(id\)&&/);assert.match(flow,/openRegister\(\{patient:id,encounter:null\}\)/);
 // The daily control plan: offered only when the service says so, and it sends the version that was read.
 assert.match(eq,/plan\?\.canChangePlan===true&&analyzers\.length/);assert.match(eq,/post\("qc-plan",\{analyzerCode:form\.code,controlLevel:form\.level,daily:form\.daily==="yes",expectedVersion:Number\(line\?\.version\?\?0\)/);
 const java=n=>read("services/clinical-core/src/main/java/org/medicuria/laboratory/"+n+".java");
 assert.match(java("LabQcPlanService"),/k\.guard\(a, "lab:config_propose"\)/);
 for(const right of ["lab:result_enter","lab:config_propose"])assert.ok(eq.includes('may("'+right+'")'),right);
 for(const right of ["lab:specimen","lab:result_enter","lab:verify","lab:config_review","lab:config_propose"])assert.ok(out.includes('"'+right+'"')&&java("LabSendoutService").includes('"'+right+'"'),right);
});
