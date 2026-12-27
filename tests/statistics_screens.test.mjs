// Hospital statistician screens: dictionaries, look rules, the record-before-hand-over rule, honesty about missing figures, and the period arithmetic.
// Run: node --test tests/statistics_screens.test.mjs   (Node 22.18+ strips TypeScript types natively)
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const root=join(dirname(fileURLToPath(import.meta.url)),"..");
const dir=join(root,"apps/web/components/statistics");
const files=readdirSync(dir);
const read=f=>readFileSync(join(dir,f),"utf8");
const code=files.filter(f=>/\.tsx?$/.test(f));
const imp=f=>import(pathToFileURL(join(dir,f)).href);
const i18n=await imp("i18n.ts");
const periods=await imp("periods.ts");
const template=JSON.parse(readFileSync(join(root,"apps/web/lib/statistics/rma-template.draft.json"),"utf8"));
/** Key families chosen at run time ("status."+status): every member is defined, none is named in the source. */
const FAMILIES=["status.","route.","freq.","type.","area.","dim.","value.","period.","prep.fit."];

test("English and French hold exactly the same keys, none empty, with the same placeholders",()=>{
 const en=Object.keys(i18n.dictionaries.en).sort(),fr=Object.keys(i18n.dictionaries.fr).sort();
 assert.deepEqual(fr,en);
 const holes=s=>(s.match(/\{\w+\}/g)??[]).sort().join();
 for(const k of en){
  assert.ok(i18n.dictionaries.en[k].trim()&&i18n.dictionaries.fr[k].trim(),`empty ${k}`);
  assert.equal(holes(i18n.dictionaries.fr[k]),holes(i18n.dictionaries.en[k]),`placeholders of ${k}`);
 }
 assert.notEqual(i18n.dictionaries.fr["title.dashboard"],i18n.dictionaries.en["title.dashboard"]);
 assert.equal(i18n.tr("fr","doc.revisionNo",{n:2}),"Révision 2");
 assert.equal(i18n.tr("en","period.tooLong",{n:366}),"A period can be at most 366 days.");
});

test("every key a screen names exists, and every key is used",()=>{
 const keys=new Set(Object.keys(i18n.dictionaries.en));
 const all=code.filter(f=>f!=="i18n.ts").map(read).join("\n");
 const named=new Set([...all.matchAll(/"([a-z]+\.[A-Za-z0-9_.]*[A-Za-z0-9_])"/g)].map(m=>m[1]).filter(k=>/^(title|intro|common|state|err|period|fig|nc|doc|out|print|book|dash|head|due|areas|att|paper|prep|rep|arch)\./.test(k)));
 for(const k of named)if(!FAMILIES.some(f=>k===f.slice(0,-1)))assert.ok(keys.has(k),`unknown key ${k}`);
 for(const k of keys)if(!FAMILIES.some(f=>k.startsWith(f)))assert.ok(named.has(k),`key ${k} is not used by any screen`);
});

test("the look rules hold in every file: no literal colours, shadows, gradients, clipping or animation",()=>{
 for(const f of files){
  const src=read(f);
  assert.doesNotMatch(src,/#[0-9a-fA-F]{3,8}\b/,`${f}: hex colour`);
  assert.doesNotMatch(src,/\brgba?\(|\bhsla?\(/,`${f}: literal colour`);
  assert.doesNotMatch(src,/box-shadow|boxShadow|text-shadow/,`${f}: shadow`);
  assert.doesNotMatch(src,/gradient/i,`${f}: gradient`);
  assert.doesNotMatch(src,/overflow\s*:\s*["']?hidden/,`${f}: overflow hidden`);
  assert.doesNotMatch(src,/\banimation(-[a-z]+)?\s*:|\btransition(-[a-z]+)?\s*:|@keyframes|animate[A-Z(]/,`${f}: animation`);
 }
 const css=read("statistics.module.css");
 assert.doesNotMatch(css.replace(/@page[^}]*\{[^{}]*\{[^}]*\}[^}]*\}/g,"").replace(/\/\*[\s\S]*?\*\//g,"").replace(/\b1px\b|\b1pt\b|-1px|min-width:768px/g,""),/\d(px|pt|mm)\b/,"sizes come from tokens");
 assert.match(css,/@page stat-document\{size:A4/);
 assert.match(css,/counter\(page\)/);
});

test("the five screens are exported under their names, as client components without props",()=>{
 const screens={StatDashboard:"M28-S21",StatAreas:"M28-S22",StatAttention:"M28-S23",StatReports:"M28-S24",StatArchive:"M28-S25"};
 for(const [name,id] of Object.entries(screens)){
  const src=read(name+".tsx");
  assert.match(src,/^"use client";/,name);
  assert.match(src,new RegExp(`export function ${name}\\(\\)\\{return <StatProvider screen="${id}">`),name);
  assert.doesNotMatch(src,/export default/,name);
 }
});

test("a printout or a file is recorded before it is handed over, and only two files hand anything over",()=>{
 const handing=code.filter(f=>/window\.print\(|printWithRelease\(|createObjectURL|\.download=/.test(read(f)));
 assert.deepEqual(handing.sort(),["StatPrint.tsx","download.ts"]);
 const download=read("download.ts");
 assert.match(download,/await recordOutput\(\{kind,\.\.\.s\}\)/);
 const saved=download.slice(download.indexOf("export async function recordedDownload"));
 assert.ok(saved.indexOf("await recordAll(kind,subjects)")>0&&saved.indexOf("await recordAll(kind,subjects)")<saved.indexOf("if(!done.ok)return done;"));
 assert.ok(saved.indexOf("if(!done.ok)return done;")<saved.indexOf("save(file.name"),"nothing is saved after a refusal");
 assert.equal((download.match(/\bsave\(/g)??[]).length,2,"save is called from recordedDownload only");
 const print=read("StatPrint.tsx");
 // The print window opens through the universal print release (it records the copy), only after the audit record answered yes.
 assert.equal((print.match(/window\.print\(|printWithRelease\(/g)??[]).length,1);
 assert.match(print,/const done=await recordAll\("PRINT",doc\.subjects\);[\s\S]{0,80}if\(done\.ok\)void printWithRelease\(\{documentKind:"STATISTICS_REPORT"[^}]*\}\);else setNote\(/);
 assert.match(print,/recordedDownload\(kind,doc\.subjects/);
 // An empty document is not handed over, and both languages say that nothing was printed or saved.
 assert.match(download,/if\(subjects\.length===0\)return \{ok:false,failure:null\};/);
 assert.match(i18n.dictionaries.en["out.refused"],/nothing was printed or saved/);
 assert.match(i18n.dictionaries.fr["out.refused"],/rien n'a été imprimé ni exporté/);
 // The screens that print or export do it through these two files, with subjects that say what is handed over.
 for(const f of ["StatAreas.tsx","StatDashboard.tsx"])assert.match(read(f),/subjects:areaSubjects\(/,f);
 assert.match(read("ReportView.tsx"),/\[\{subject:"STAT_REPORT"(?: as const)?,reportId:x\.id,rows:rows\.length\}\]/);
 assert.match(print,/print\.pdfHint/);
});

test("screen, printout and files are made from the same flat rows, with the digest on each",()=>{
 for(const f of ["StatAreas.tsx","StatDashboard.tsx","StatAttention.tsx","PrepareReport.tsx"])assert.match(read(f),/flatRows\(data\.responses,facility,lang\)/,f);
 const download=read("download.ts");
 assert.match(download,/statCsv\(rows,\{lang:/);assert.match(download,/tableCells\(rows,lang\)/);assert.match(download,/xlsxBytes\(/);
 // The files say the status and the note in the words of the screen and the printout: one function each, and no file writes a code.
 for(const f of ["FigureTable.tsx","StatPrint.tsx"]){assert.match(read(f),/statusLabel\(r\.status,lang\)/,f);assert.match(read(f),/noteLabel\(r\.note,lang\)/,f);}
 const lib=readFileSync(join(root,"apps/web/lib/statistics/table.mjs"),"utf8");
 assert.match(lib,/c==="status"\?statusWords\(r\.status,lang\):c==="note"\?noteLabel\(r\.note,lang\)/);
 assert.match(download,/digest\(rows\)\.slice\(0,12\)/);
 for(const f of ["StatAreas.tsx","StatPrint.tsx","ReportView.tsx","PrepareReport.tsx"])assert.match(read(f),/shortDigest\(/,f);
 // A stored report shows, prints and exports what was stored; it reads the services again only to refresh a draft or open a revision.
 const view=read("ReportView.tsx");
 assert.match(view,/Array\.isArray\(x\?\.content\?\.rows\)\?x\.content\.rows:\[\]/);
 assert.doesNotMatch(view,/flatRows\(|useAreaData\(|loadArea\(/);
});

test("a missing figure is never shown as zero",()=>{
 for(const f of code){
  const src=read(f);
  assert.doesNotMatch(src,/(\?\?|\|\|)\s*["']?0["']?\s*[,;)}\]]/,`${f}: zero fallback`);
  assert.doesNotMatch(src,/Number\(\s*r(ow)?\.(value|numerator|denominator)/,`${f}: figure turned into a number`);
 }
 const table=read("FigureTable.tsx");
 assert.match(table,/displayValue\(r,lang\)/);assert.match(table,/statusLabel\(r\.status,lang\)/);assert.match(table,/reasonLabel\(r\.note,lang\)/);
 assert.match(read("StatPrint.tsx"),/displayValue\(r,lang\)/);
 assert.match(read("StatDashboard.tsx"),/statusLabel\(rows\.some\(/);
 // The figures screens hold no patient identifier. The one exception is the patient-records screen: it shows the patients behind a figure
 // to an authorised user (capability statistics:detail), after a reason, and the service audits every read. Its words file goes with it.
 const RECORDS=new Set(["StatRecords.tsx","i18n-records.ts"]);
 for(const f of code.filter(x=>!RECORDS.has(x)))assert.doesNotMatch(read(f),/patientId|patientName|recordNumber|\bmrn\b/i,f);
 for(const f of RECORDS)assert.ok(code.includes(f),`${f} is named as the records exception but does not exist`);
});

test("the draft note of the RMA template is on screen and on paper, in both languages",()=>{
 assert.equal(template.official,false);
 assert.match(template.note.en,/^Draft layout for configuration\. Not the official/);
 const print=read("StatPrint.tsx");
 assert.match(print,/RMA_TEMPLATE\.note\.en/);assert.match(print,/RMA_TEMPLATE\.note\.fr/);
 assert.match(print,/\{doc\.rma&&<RmaNote\/>\}/);
 // The note opens the RMA on screen, directly or inside the provider of the form layout assigned to it.
 for(const f of ["ReportView.tsx","PrepareReport.tsx"])assert.match(read(f),/rma&&<(?:|RmaLayout\.Provider [^>]*)><RmaNote\/>/,f);
 assert.match(read("documents.ts"),/buildRma\(RMA_TEMPLATE,/);
});

test("signing and sending ask for confirmation, and refusals are shown",()=>{
 const view=read("ReportView.tsx");
 for(const step of ["ready","approve","giveBack","submit","acknowledge","revise","refresh"])
  assert.match(view,new RegExp(`const ${step}=async\\(\\)=>\\{[\\s\\S]{0,120}?await confirm\\(`),step);
 assert.match(view,/text\.trim\(\)\.length<10/);
 assert.match(view,/<ActionAlert failure=\{fail\}>/);
 assert.match(i18n.dictionaries.en["rep.submitExplain"],/does not transmit/);
 assert.match(i18n.dictionaries.en["rep.independent"],/different person from the preparer approves, unless the hospital settings/);
 assert.equal(i18n.dictionaries.en["err.forbidden"],"Your account is not allowed to do this.");
 assert.equal(i18n.dictionaries.en["err.moduleOff"],"This module is not switched on at this hospital.");
 const ui=read("ui.tsx");
 assert.match(ui,/isModuleDisabled\(f\)/);assert.match(ui,/stale_version:"err\.stale"/);assert.match(ui,/report_exists:"err\.reportExists"/);
 const attention=read("StatAttention.tsx");
 assert.ok((attention.match(/await ask\(/g)??[]).length>=3);
 assert.match(attention,/paper\.label/);
});

test("periods: presets, strict report periods and the 366-day limit",()=>{
 const day="2026-12-08";   // a Tuesday
 assert.deepEqual(periods.presetRange("today",day),{from:day,to:day});
 assert.deepEqual(periods.presetRange("yesterday",day),{from:"2026-12-07",to:"2026-12-07"});
 assert.deepEqual(periods.presetRange("thisWeek",day),{from:"2026-12-07",to:day});
 assert.deepEqual(periods.presetRange("lastWeek",day),{from:"2026-11-30",to:"2026-12-06"});
 assert.deepEqual(periods.presetRange("thisMonth",day),{from:"2026-12-01",to:day});
 assert.deepEqual(periods.presetRange("lastMonth",day),{from:"2026-11-01",to:"2026-11-30"});
 assert.deepEqual(periods.presetRange("thisQuarter",day),{from:"2026-10-01",to:day});
 assert.deepEqual(periods.presetRange("thisYear",day),{from:"2026-01-01",to:day});
 assert.equal(periods.presetRange("custom",day),null);
 assert.equal(periods.presetRange("today",""),null);
 assert.deepEqual(periods.presetRange("lastMonth","2027-01-15"),{from:"2026-12-01",to:"2026-12-31"});
 assert.deepEqual(periods.periodOf("WEEKLY","2026-12-13"),{from:"2026-12-07",to:"2026-12-13"});
 assert.deepEqual(periods.periodOf("MONTHLY","2028-02-10"),{from:"2028-02-01",to:"2028-02-29"});
 assert.deepEqual(periods.periodOf("QUARTERLY",day),{from:"2026-10-01",to:"2026-12-31"});
 assert.deepEqual(periods.periodOf("ANNUAL",day),{from:"2026-01-01",to:"2026-12-31"});
 assert.deepEqual(periods.lastCompleted("MONTHLY",day),{from:"2026-11-01",to:"2026-11-30"});
 assert.deepEqual(periods.lastCompleted("DAILY",day),{from:"2026-12-07",to:"2026-12-07"});
 assert.deepEqual(periods.lastCompleted("QUARTERLY",day),{from:"2026-07-01",to:"2026-09-30"});
 assert.equal(periods.fitsFrequency("WEEKLY",{from:"2026-12-07",to:"2026-12-13"}),true);
 assert.equal(periods.fitsFrequency("WEEKLY",{from:"2026-12-08",to:"2026-12-14"}),false);
 assert.equal(periods.fitsFrequency("MONTHLY",{from:"2026-11-01",to:"2026-11-29"}),false);
 assert.equal(periods.daysIn({from:"2026-01-01",to:"2026-12-31"}),365);
 assert.equal(periods.rangeError({from:"2028-01-01",to:"2028-12-31"}),null);          // 366 days
 assert.equal(periods.rangeError({from:"2026-01-01",to:"2027-01-02"}),"long");
 assert.equal(periods.rangeError({from:"2026-02-02",to:"2026-02-01"}),"order");
 assert.equal(periods.rangeError({from:"2026-02-30",to:"2026-03-01"}),"invalid");
 assert.equal(periods.rangeError({from:"",to:"2026-03-01"}),"invalid");
 assert.equal(periods.todayIn("Africa/Douala",new Date("2026-12-08T23:30:00Z")),"2026-12-09");
 assert.equal(periods.todayIn("UTC",new Date("2026-12-08T23:30:00Z")),"2026-12-08");
 assert.match(periods.todayIn("Not/AZone",new Date("2026-12-08T12:00:00Z")),/^2026-12-0[789]$/);
});

test("accessibility of the shared parts: labelled controls, a real dialog, tabs from the kit, status in words",()=>{
 const print=read("StatPrint.tsx");
 assert.match(print,/<dialog ref=\{ref\}[^>]*aria-labelledby="stat-print-h"/);assert.match(print,/showModal\(\)/);assert.match(print,/trigger\.current\?\.focus\(\)/);
 for(const f of ["StatAttention.tsx","StatReports.tsx","StatArchive.tsx"]){assert.match(read(f),/<TabList /,f);assert.match(read(f),/<TabPanel /,f);}
 for(const f of code.filter(x=>x.endsWith(".tsx"))){
  const src=read(f);
  assert.doesNotMatch(src,/<div[^>]*onClick=/,`${f}: click on a div`);
  assert.doesNotMatch(src,/window\.(confirm|alert|prompt)\(/,f);
  for(const m of src.matchAll(/<(input|select|textarea)\b[^>]*\bid=\{?"?([\w+"-]+)/g))assert.ok(src.includes("htmlFor=")||src.includes("<Field "),`${f}: ${m[2]} has no label`);
 }
 assert.match(read("StatDashboard.tsx"),/<TriangleAlert aria-hidden="true"\/>\{t\("due\.overdue"\)\}/);
 assert.match(read("statistics.module.css"),/\.figures tbody td::before\{content:attr\(data-label\)/);
});

test("the dashboard: a cross table by ward and clinic, a summary of what is due, and a definite state for every area",()=>{
 const table=read("DepartmentTable.tsx"),dash=read("StatDashboard.tsx"),css=read("statistics.module.css");
 // One row per ward or clinic and the service's own total; a cell is displayValue or a dash that says so, never a sum made here and never a zero.
 for(const k of ["opening_census","admissions","transfers_in","transfers_out","exits","deaths","closing_census","occupied_bed_days","available_bed_days","bed_occupancy_rate"])assert.ok(table.includes(`"inpatient.${k}"`),k);
 for(const k of ["visits_queued","consultations_started","consultations_completed","removed_before_consultation"])assert.ok(table.includes(`"outpatient.${k}"`),k);
 assert.match(table,/displayValue\(row,lang\)/);assert.match(table,/t\("dash\.noCell"\)/);assert.match(table,/<tr role="row" data-total>/);
 assert.doesNotMatch(table,/reduce\(|parseFloat|parseInt|Number\(/,"no figure is added up on the screen");
 assert.match(table,/title=\{c\.label\}><span aria-hidden="true">\{c\.short\}<\/span><span className="visually-hidden">\{c\.label\}<\/span>/);
 assert.match(css,/\.crossWrap\{[^}]*overflow-x:auto[^}]*border:1px solid var\(--border\)/);
 assert.match(dash,/<DepartmentActivity rows=\{rows\} states=\{data\.states\} onRetry=\{data\.retry\}\/>/);assert.doesNotMatch(dash,/<FigureTable/);
 // Reports due: one line per report type, then the five most urgent, then the link to the reports screen.
 assert.match(dash,/const DUE_SHOWN=5;/);assert.match(dash,/t\("dash\.dueSummary",/);assert.match(dash,/due\.slice\(0,DUE_SHOWN\)/);assert.match(dash,/<a [^>]*href=\{screenHref\("M28-S24"\)\}[^>]*>\{t\("dash\.openReports"\)\}/);
 // Data requiring attention: an area still being read is named, and no read can stay unanswered.
 assert.doesNotMatch(dash,/data\.loading&&<Busy\/>/);assert.match(dash,/s\.phase==="loading"\?<span className=\{styles\.quiet\}>\{t\("state\.loadingShort"\)\}/);
 assert.doesNotMatch(read("StatAttention.tsx"),/range&&data\.loading&&<Busy\/>/);
 const hook=read("useAreaData.ts");
 assert.match(hook,/setTimeout\(\(\)=>settle\(\{area,phase:"failed",failure:UNANSWERED\}\),DEADLINE_MS\)/);
 assert.match(hook,/setTimeout\(\(\)=>settle\(none\),DEADLINE_MS\)/);
});

test("words: once and n times, the due list in pages, and no word broken inside a table",()=>{
 assert.equal(i18n.tr("en","rep.once"),"Once");assert.equal(i18n.tr("fr","rep.once"),"1 fois");
 assert.equal(i18n.tr("en","rep.times",{n:2}),"2 times");assert.equal(i18n.tr("fr","rep.times",{n:2}),"2 fois");
 assert.match(read("ui.tsx"),/n===1\?t\("rep\.once"\):t\("rep\.times",\{n\}\)/);
 for(const f of ["StatArchive.tsx","ReportView.tsx"]){assert.match(read(f),/timesWords\(t,/,f);assert.doesNotMatch(read(f),/t\("rep\.times"/,f);}
 const reports=read("StatReports.tsx");
 assert.match(reports,/const DUE_PAGE=15;/);assert.match(reports,/<option value="">\{t\("arch\.allTypes"\)\}<\/option>/);assert.match(reports,/dueListed\.slice\(0,dueShown\)/);
 for(const f of ["StatReports.tsx","StatDashboard.tsx"])assert.match(read(f),/<DueZoneNote zone=\{calendar\.data\.zone\}\/>/,f);
 const css=read("statistics.module.css");
 assert.doesNotMatch(css,/overflow-wrap:anywhere[^}]*\}\s*\.figures tbody th::before/,"table cells wrap between words");
 assert.match(css,/\.figures thead th\{[^}]*overflow-wrap:normal/);assert.match(css,/\.figures \[data-num\]\{text-align:end;white-space:nowrap\}/);
 assert.match(css,/\.statusCell>span:first-of-type\{white-space:nowrap\}/);assert.match(css,/\.doc \.docTable th\{overflow-wrap:normal/);
 assert.equal((read("StatPrint.tsx").match(/styles\.docTable/g)??[]).length,3);
});

test("plurals follow the number in both languages, and French keeps its own rule for zero and one",()=>{
 const {tr}=i18n;
 assert.equal(tr("en","dash.records",{n:1}),"1 record");assert.equal(tr("en","dash.records",{n:0}),"0 records");assert.equal(tr("en","dash.records",{n:3}),"3 records");
 assert.equal(tr("fr","dash.records",{n:0}),"0 enregistrement");assert.equal(tr("fr","dash.records",{n:1}),"1 enregistrement");assert.equal(tr("fr","dash.records",{n:2}),"2 enregistrements");
 assert.equal(tr("fr","att.records",{n:1}),"1 enregistrement");
 assert.equal(tr("en","dash.moreDue",{n:1}),"1 more is waiting.");assert.equal(tr("en","dash.moreDue",{n:4}),"4 more are waiting.");
 assert.equal(tr("fr","dash.dueSummary",{open:1,started:0,overdue:2,day:"x"}),"1 non commencé, 0 en cours, 2 en retard, le plus ancien\u00a0: x");
 assert.equal(tr("fr","dash.dueSummary",{open:3,started:0,overdue:2,day:"x"}),"3 non commencés, 0 en cours, 2 en retard, le plus ancien\u00a0: x");
 assert.match(tr("fr","dash.attentionPartial",{n:1,areas:2}),/^1 enregistrement est à vérifier .* 2 domaines n'ont pas pu être lus\.$/);
 assert.match(tr("en","dash.attentionPartial",{n:2,areas:1}),/^2 records need attention .* 1 area could not be read\.$/);
 assert.equal(tr("fr","arch.caption",{n:1}),"1 rapport");assert.equal(tr("en","rep.changesCaption",{n:1}),"1 figure differs from the version before");
 // No plural mark is ever left on screen, with or without a number.
 for(const lang of ["en","fr"])for(const k of Object.keys(i18n.dictionaries[lang])){
  assert.doesNotMatch(tr(lang,k,{n:2}),/\[\[|\]\]/,k);assert.doesNotMatch(tr(lang,k),/\[\[|\]\]/,k);
 }
});

test("French: hospital words, accents, no English left over, and no punctuation mark left alone at the start of a line",()=>{
 const fr=i18n.dictionaries.fr,en=i18n.dictionaries.en;
 assert.equal(fr["type.RMA_MONTHLY"],"Rapport mensuel d'activités (RMA)");
 assert.equal(fr["head.occupancy"],"Taux d'occupation des lits");
 assert.equal(fr["dash.colDeaths"],"Décès");
 assert.equal(fr["nc.title"],"Non saisi dans MEDICURIA");assert.equal(fr["book.notCaptured"],"Non saisi");
 assert.equal(fr["book.facility"],"Formation sanitaire");assert.equal(fr["dim.facility"],"Formation sanitaire");
 // The ward and the unit of measure are not the same word.
 assert.notEqual(fr["dim.ward"],fr["dim.unit"]);assert.notEqual(fr["dash.ward"],fr["dim.unit"]);
 // Only words that are the same in both languages may be written the same.
 const SAME=new Set(["fig.total","paper.value","paper.service","paper.note","dim.service","dim.code","dim.date","head.admissions","book.title","dash.ratio","areas.caption",
  "print.signatures","print.signature","print.date","att.tabCorrections"]);
 for(const k of Object.keys(fr)){
  if(fr[k]===en[k])assert.ok(SAME.has(k),k+" is the same in French and English: "+fr[k]);
  assert.doesNotMatch(fr[k].replace(/\{\w+\}/g,""),/(?<!\p{L})(the|and|not|with|from|records?|reports?|wards?)(?!\p{L})/iu,`${k}: English word`);
  assert.doesNotMatch(fr[k],/ [:;?!»%]|« /,`${k}: a French punctuation mark needs a no-break space`);
  assert.doesNotMatch(fr[k],/\.\.\./,`${k}: three dots instead of an ellipsis`);
 }
 assert.equal(i18n.tr("fr","common.colon"),"\u00a0: ");
});

test("phone and tablet: a table becomes a table only where its own frame is wide enough, tabs wrap, and controls are thumb-sized",()=>{
 const css=read("statistics.module.css");
 // The frame of a table is the measure, not the window: beside the sidebar at 768 a table that does not fit stays stacked, labelled rows.
 assert.match(css,/\.figureWrap\{[^}]*container:statfigures\/inline-size/);assert.match(css,/\.crossWrap\{[^}]*container:statcross\/inline-size/);
 assert.match(css,/@container statfigures \(min-width:40rem\)\{/);assert.match(css,/@container statcross \(min-width:60rem\)\{/);
 assert.doesNotMatch(css.slice(0,css.indexOf("@page stat-document")),/@media\(min-width:768px\)\{\s*\.facts|\.figures tbody tr\{display:table-row[^}]*\}[^@]*@media/);
 assert.match(css,/\.figures\{[^}]*font-variant-numeric:tabular-nums/);
 assert.match(css,/\.figures tbody th,\.figures tbody td\{[^}]*overflow-wrap:break-word[^}]*hyphens:auto/);
 assert.match(css,/\.statTabs>button\{[^}]*min-block-size:var\(--control-height\)[^}]*white-space:normal/);
 assert.match(css,/\.rowLink\{[^}]*min-block-size:var\(--control-height\)/);
 assert.match(css,/\.fieldBody :is\(select,input,textarea\)\{font-size:var\(--type-body\)/);
 assert.match(css,/@media\(max-width:30rem\)\{[^@]*\.pageActions>\*\{flex:1 1 100%/);
 // A fixed width is a width property with a length; the min-width and max-width of a media or container query are breakpoints, not widths.
 assert.doesNotMatch(css,/(?<![\w-])width\s*:\s*\d+(px|rem|em)\b/,"no fixed width");
 assert.match(read("StatAttention.tsx"),/<TabList [^>]*className=\{styles\.statTabs\}/);
 for(const f of ["PeriodPicker.tsx","StatAreas.tsx"])assert.match(read(f),/\$\{an\.field\} \$\{styles\.fieldBody\}/,f);
});

test("accessibility: table roles survive stacking, status has an icon and a word, changes are announced, headings are in order",()=>{
 const table=read("DepartmentTable.tsx"),ui=read("ui.tsx"),attention=read("StatAttention.tsx");
 assert.match(table,/<table role="table"/);assert.match(table,/<caption className="visually-hidden">/);
 for(const role of ["rowgroup","row","columnheader","rowheader","cell"])assert.ok(table.includes(`role="${role}"`),role);
 assert.match(table,/<th role="columnheader" scope="col"/);assert.match(table,/<th role="rowheader" scope="row"/);
 // A workflow status is a word with an icon; the colour only supports them.
 assert.match(ui,/<Badge tone=\{TONES\[code\]\} icon=\{ICONS\[code\]\?\?CircleDashed\}>/);
 for(const s of ["NOT_STARTED","DRAFT","READY","APPROVED","SUBMITTED","ACKNOWLEDGED","RETURNED","SUPERSEDED","OPEN","RESOLVED","WITHDRAWN","ENTERED","REVIEWED","REJECTED"]){
  assert.ok(new RegExp(`\\b${s}:[A-Z]\\w+`).test(ui.slice(ui.indexOf("const ICONS"),ui.indexOf("export function StatusBadge"))),`icon of ${s}`);
  assert.ok(i18n.has("status."+s),s);
 }
 // One polite live region per screen, always mounted, says when the figures are being read and when they are on screen.
 assert.match(ui,/export function Announce\(\{children\}:\{children:ReactNode\}\)\{return <p className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">/);
 for(const f of ["StatDashboard.tsx","StatAreas.tsx","StatAttention.tsx"]){
  assert.equal((read(f).match(/<Announce>/g)??[]).length,1,f);
  assert.match(read(f),/state\.figuresReady/,f);
  assert.equal((read(f).match(/<h1\b/g)??[]).length,0,f+": the one h1 is PageHead's");
 }
 assert.equal((ui.match(/<h1\b/g)??[]).length,1);
 // A form in a tab is a section of the page: its title is an h2, never an h3 without an h2 above it.
 assert.match(attention,/<h2 id="att-raise-h"/);assert.match(attention,/<h2 id="paper-form-h"/);assert.doesNotMatch(attention,/<h3/);
 // A submit that cannot be used yet says why.
 assert.equal((attention.match(/aria-describedby=\{ready\?undefined:"[a-z-]+-why"\}/g)??[]).length,2);
 assert.equal((attention.match(/t\("att\.fillRequired"\)/g)??[]).length,2);
 // The period error is announced and tied to both dates.
 const picker=read("PeriodPicker.tsx");
 assert.match(picker,/<p id=\{id\+"-error"\} className="field-error" role="alert">/);
 assert.match(picker,/<fieldset className=\{styles\.dates\}/);assert.match(picker,/<legend className="visually-hidden">/);
});
