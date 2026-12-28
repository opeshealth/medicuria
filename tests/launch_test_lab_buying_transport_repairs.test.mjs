// Launch test of 28 December 2026: the laboratory desk (L1, L2, L3, LM2, LM3), the buying desk (PR1, PR2), the transport desk (TR1, TR3)
// and the maintenance desk (EQ1, EQ2). Source-text checks, in the convention of the tests beside this one.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const web=new URL("../apps/web/",import.meta.url);
const read=p=>readFileSync(new URL(p,web),"utf8");
const flow=read("components/lab/drawn/LabFlow.tsx"),pages=read("components/lab/LabDrawnPages.tsx"),bits=read("components/lab/lab-drawn-bits.tsx");

test("L1: result entry says in red, on each line and once above the button, that a line has no critical limit",()=>{
 assert.match(flow,/get<\{versions:Row\[\]\}>\("config\/CRITICAL_LIMIT",true\)/,"the limits in force are read with the form");
 assert.match(flow,/noLimit=\(l:Line\)=>kind==="QUANTITY"&&limits!==null&&!limits\.has\(l\.key\)/,"only a number, and only when the limits were read");
 assert.match(flow,/noLimit\(l\)&&<small className=\{pages\.red\} data-no-critical-limit=""/);
 assert.match(flow,/lines\.some\(noLimit\)&&<div role="note"><W tone="r"/);
 assert.match(flow,/No critical limit is set for this line/);assert.match(flow,/Aucune limite critique n’est définie pour cette ligne/);
 // At validation and release, "no critical limit is set" is red too in the laboratory.
 assert.match(flow,/function CriticalGap[^\n]*<small className=\{pages\.red\} data-critical-gap="">/);
});

test("L3: a line whose ranges are all by sex or age keeps its unit and is not called \"range not set\"",()=>{
 assert.match(flow,/if\(!populationText\(v,"en"\)\)m\[k\]=v;else some\[k\]\?\?=v;/);
 assert.match(flow,/s\(\(ranges\[l\.key\]\?\?byGroup\[l\.key\]\)\?\.unit\)/);
 assert.match(flow,/byGroup\[l\.key\]\?say\("range by sex or age","intervalle selon le sexe ou l’âge"\)/);
});

test("L2: a free column of a laboratory line is never squeezed to nothing, and a narrow desk wraps the cells",()=>{
 for(const [name,src] of [["LabDrawnPages",pages],["LabFlow",flow],["lab-drawn-bits",bits]])assert.match(src,/minmax\(160px,1fr\)/,name);
 // What the helper does to the drawn widths.
 const cols=c=>c.replace(/(^| )1fr(?= |$)/g,"$1minmax(160px,1fr)");
 assert.equal(cols("250px 1fr 100px 120px 190px"),"250px minmax(160px,1fr) 100px 120px 190px");
 assert.equal(cols("1fr 1fr 100px 90px"),"minmax(160px,1fr) minmax(160px,1fr) 100px 90px");
 assert.equal(cols("minmax(150px,250px) 1fr"),"minmax(150px,250px) minmax(160px,1fr)");
 assert.ok(!pages.includes('c="250px 1fr 180px 130px 260px"'),"the Results line no longer asks for 820px of fixed columns");
 const css=read("components/lab/lab-drawn-overrides.module.css");
 assert.match(css,/@media\(max-width:1100px\)\{\s*\.host:global\(\.dw-6\) :global\(\.row\)\{grid-template-columns:repeat\(auto-fit,minmax\(160px,1fr\)\)/);
 assert.ok(css.indexOf("@media(max-width:1100px)")<css.indexOf("@media(max-width:767px)"),"the phone rule comes after and still wins");
});

test("LM2, LM3: the laboratory first page writes in sentence case, and a job without the laboratory gets one line",()=>{
 const d=read("components/dashboards/diagnostics/DiagnosticsDashboard.tsx"),labPart=d.slice(d.indexOf("function LabHome("),d.indexOf("function Gap("));
 for(const words of ["Quick Actions","Register Sample","Scan Barcode","View Worklist","Enter Results","Validate Results","Print Report","Patient Search","View All"])assert.ok(!labPart.includes('"'+words+'"'),words);
 assert.match(labPart,/w\("Quick actions","Actions rapides"\)/);
 assert.match(d,/role==="laboratory"&&SOURCES\.laboratory\.length>0&&SOURCES\.laboratory\.every\(s=>reads\[s\.id\]\?\.phase==="denied"\)\)return <div[^>]*data-lab-home-refused/);
 assert.ok(d.indexOf("data-lab-home-refused")<d.indexOf('if(role==="laboratory")return <Retry.Provider'),"before the frame is drawn");
});

test("PR1, PR2: a form opened from a row does not inherit the one-line rule of the action cell; a row button keeps its words on one line",()=>{
 const css=read("components/stock-office/stock-narrow.module.css"),forms=read("components/stock-office/StockDrawnForms.tsx"),home=read("components/stock-office/StockHomeQueues.tsx");
 assert.match(css,/\.sheet\{white-space:normal/);
 assert.match(css,/\.sheet :global\(\.cx-form\) label:not\(:global\(\.chk\)\)>span\{display:block/,"label over box");
 assert.match(css,/\.sheet :global\(\.cx-form\) :is\(select,input,textarea\)\{max-inline-size:100%/,"a long item name does not widen the list box");
 assert.match(css,/\.keep[^{]*\{white-space:nowrap;[^}]*flex:none/);
 assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g,""),/shadow|gradient|#[0-9a-fA-F]{3,6}\b/);
 assert.ok(!forms.includes("<Dw7><FormDialog"),"every stock form stands in the sheet class");
 assert.equal(forms.split("<Dw7 className={narrow.sheet}><FormDialog").length-1,4);
 assert.match(home,/cx\(q\.send\?"button-secondary":"button-primary",css\.rowBtn,narrow\.keep\)/);
});

test("TR1: New assignment offers the waiting requests by number, and writes the only one with its route",()=>{
 const t=read("components/drawn-support/register/connect-transport.ts");
 assert.match(t,/const requests:Choices=waiting\.length\?\{f0:\{list:waiting\.map\(x=>\(\{v:x\.v\.f0,/);
 assert.match(t,/const only=waiting\.length===1\?fill\[waiting\[0\]\.key\]:\{\};/);
 assert.match(t,/const choices:Choices=\{\.\.\.requests,\.\.\.vehicleChoices\(vehicles\)/);
 assert.match(t,/start:\{\.\.\.only,\.\.\.oneVehicle\(vehicles,"f1"\)\}/);
});

test("TR3: a step refused on its press opens its form with a note about that press; the red error line waits for the form to be sent",()=>{
 const app=read("components/drawn-support/register/RegisterApp.tsx");
 assert.match(app,/const \[err,setErr\]=useState\(""\),\[busy,setBusy\]=useState\(false\);/);
 assert.ok(!app.includes("useState(refused)"));
 assert.match(app,/refused&&dialog\.kind==="act"&&<p className="note" role="status" data-refused-press="">/);
 assert.match(app,/refused\.startsWith\(r\.notSaved\)\?refused\.slice\(r\.notSaved\.length\):refused/,"\"Not saved.\" is not said of a form nobody sent");
 // The reason to go on is still offered at once, as before.
 assert.match(app,/const \[unpaid,setUnpaid\]=useState\(!!refused&&!\(dialog\.kind==="act"&&dialog\.unfit\)\);/);
});

test("EQ1, EQ2: a fault can be reported with an empty equipment register; the only name of the technician list is never taken by itself",()=>{
 const c=read("components/support-clinics/connections-18.ts"),form=read("components/support-clinics/register/FormDialog.tsx"),types=read("components/support-clinics/register/types.ts");
 // EQ1, second repair: the form no longer stops at an empty register; "not in the list" is always a choice (tests/fault_without_asset.test.mjs).
 assert.match(c,/fd\("f0","Asset","Équipement","select",true,\[\.\.\.assetsIn,NOT_LISTED\]\)/);
 assert.ok(!c.includes("NO_ASSET"));
 assert.match(c,/fd\("tech","Technician","Technicien","select",true,techs\),me\),none:NO_TECH,ask:true\}/);
 assert.match(types,/ask\?:boolean;/);
 assert.match(form,/f\.type==="select"&&f\.req&&!f\.ask&&f\.opts\.length===1/);
});
