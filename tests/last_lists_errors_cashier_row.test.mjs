// Launch test of the live hospital system, 28 December 2026 (three small findings of the hand test):
//  1. the last hand-written tables of the screens are the model list (table.list-rows, or table.list-look beside a module class);
//  2. what is wrong in a reception form stands under its own field, and one line at the top of the form says it aloud;
//  3. each row of the cashier desk says what it does: a filled "Take payment" button in its last column.
// Source-text checks: they read the sources, not a browser. The registration itself is rendered in tests/reception_launch_round2.test.mjs (R6).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const root=fileURLToPath(new URL("../",import.meta.url));
const read=p=>readFileSync(join(root,p),"utf8").replaceAll("\r\n","\n");
const web=p=>read("apps/web/components/"+p);
const noComments=s=>s.replace(/\/\*[\s\S]*?\*\//g,"");
/** The source of one function, from its declaration to the next top-level declaration. */
const part=(src,start)=>{const at=src.indexOf(start);assert.ok(at>=0,"missing: "+start);const end=src.slice(at+start.length).search(/\n(?:export )?(?:function|const|type) /);return src.slice(at,end<0?undefined:at+start.length+end);};

test("1: the screen lists that were bare tables are the model list",()=>{
 for(const [file,count] of [
  ["observations/ObservationCapture.tsx",1],["observations/ObservationGovernance.tsx",2],["observations/ObservationLifecycle.tsx",2],
  ["attachments/NoteAttachments.tsx",1],["evidence/EvidencePanel.tsx",1],["notifications/RoleRoutes.tsx",1],
  ["facility-configuration/control-panel/forms/StaffResources.tsx",1],["dashboards/office/OfficeDashboard.tsx",1]]){
  const s=web(file);
  assert.equal(s.split('<table className="list-rows">').length-1,count,file+": its lists are table.list-rows");
  assert.doesNotMatch(s,/<table>/,file+": no bare table is left");
 }
});

test("1: the tables styled by a module carry the global list class beside their own",()=>{
 for(const f of ["pharmacy/drawn/Pharmacy360.tsx","pharmacy/PharmacyDetailPages.tsx"])assert.ok(web(f).includes('className={"list-rows "+css.t+" "+css.tCards}'),f);
 assert.ok(web("lab/lab-drawn-bits.tsx").includes('<table className={"list-look "+css.table} aria-label={label}>'),"the laboratory table");
 assert.ok(web("facility-configuration/control-panel/Backups.tsx").includes('<table className={"list-rows "+own.table}>'),"the backups");
 // The rules of the modules that fought the look are gone: the rows are the frame, so no line under a cell and no cancelled fill.
 const pharmacy=noComments(web("pharmacy/drawn/pharmacy-drawn-overrides.module.css"));
 assert.match(pharmacy,/\n\.host \.t td\{padding:11px 10px;vertical-align:middle\}\n/);
 assert.doesNotMatch(pharmacy,/\.host \.t th\{[^}]*background/);
 // The laboratory drawing is heavier than table.list-look, so its module repeats the look at that weight, on a wide screen only.
 const lab=noComments(web("lab/lab-drawn-overrides.module.css"));
 const at=lab.indexOf("@media screen and (min-width:768px){\n .host:global(.dw-6) table:global(.rows):global(.list-look).table{");
 assert.ok(at>=0,"the laboratory look stands in a screen rule of 768px and wider");
 const block=lab.slice(at);
 assert.match(block,/tbody td\{[^}]*border-block:1px solid var\(--navy\)/);
 assert.match(block,/thead th\{[^}]*background:none[^}]*color:var\(--navy\)/);
 assert.match(block,/\.tableBox:has\(>table:global\(\.list-look\)\)\{border:0;border-radius:0;background:none\}/);
});

test("1: the inpatient accounts of the office dashboard have no table style of their own",()=>{
 const s=web("dashboards/office/OfficeDashboard.tsx");
 assert.ok(s.includes('<div className="list-rows-wrap">\n     <table className="list-rows">'));
 assert.doesNotMatch(s,/borderCollapse/);
 assert.doesNotMatch(s,/<t[dhr] style=\{\{[^}]*(padding|borderBottom)/,"no cell or row carries its own padding or line");
});

test("1: a printed paper keeps the table of the paper",()=>{
 // These tables are the body of a print preview or a paper, or a comparison inside a card: not screen lists.
 for(const f of ["stock-office/StockHeadActions.tsx","hr/people/Reports.tsx","hr/people/StaffWork.tsx","hr/people/RecordPage.tsx","hr/people/DepartmentDesk.tsx","facility-configuration/control-panel/DirectorExtras.tsx"])
  assert.doesNotMatch(web(f),/<table className="list-rows/,f);
});

test("2: a reception field shows what is wrong under itself, marked and described",()=>{
 const kit=web("dashboards/office/reception-kit.tsx"),field=part(kit,"export function Field(");
 assert.match(field,/error\?:string\|null/);
 assert.match(field,/cloneElement\(given,\{"aria-invalid":true,"aria-describedby":\[given\.props\["aria-describedby"\],errId\]\.filter\(Boolean\)\.join\(" "\)\}\)/);
 assert.match(field,/\{error&&<small id=\{errId\} className="rc-err" data-reception-field-error="">\{error\}<\/small>\}<\/label>/);
 const css=noComments(web("dashboards/office/reception-overrides.css"));
 assert.match(css,/\.dw-4 \.cx-fields \.rc-err\{display:block;color:var\(--danger\);/);
 assert.match(css,/\.in\[aria-invalid="true"\]\{border-color:var\(--danger\)\}/);
 // English and French.
 assert.match(kit,/en:\{fill:"Fill in this field",count:n=>n===1\?"1 field needs attention":n\+" fields need attention"\}/);
 assert.match(kit,/fr:\{fill:"Renseignez ce champ",count:n=>n===1\?"1 champ est à corriger":n\+" champs sont à corriger"\}/);
});

test("2: Register patient: one line at the top, each message under its field, no boxes at the bottom",()=>{
 const s=web("dashboards/office/ReceptionPages.tsx");
 const top=s.indexOf('<div role="alert" data-reception-register-wrong="">'),who=s.indexOf('<Card data="who">'),save=s.indexOf("data-reception-save-patient");
 assert.ok(top>0&&top<who,"the summary stands above the first card of the form");
 assert.equal(s.split("data-reception-register-wrong").length-1,1,"it stands once: not at the bottom any more");
 assert.ok(s.slice(top,who).includes("{WRONG_WORD[lang].count(bad.length)}"));
 // A message whose field shows it is still read aloud with the line; one about no field of the form is written in full.
 assert.ok(s.slice(top,who).includes('className={id?"visually-hidden":"cx-note urg"}'));
 for(const id of ["rx-reg-bk","rx-reg-sex","rx-reg-lg","rx-reg-idt","rx-reg-cs"])assert.ok(s.includes('error={errOf("'+id+'")}><select id="'+id+'"'),id);
 assert.ok(s.includes('<Field error={errOf("rx-reg-"+k)} label='),"the text boxes");
 assert.ok(s.includes('<Field label={label} error={errOf("rx-reg-"+k)}><PhoneInput id={"rx-reg-"+k}'),"the phone boxes");
 for(const id of ["rx-visit-point","rx-visit-why"])assert.ok(s.includes('error={wrong?.("'+id+'")}'),id);
 // What stays: the result at the top (R2), the consent question (R5) and the refusal of the service beside the buttons.
 const result=s.indexOf("data-reception-register-result"),ask=s.indexOf("data-reception-consent-ask");
 assert.ok(result>0&&result<top&&ask>who&&ask<save);
});

test("2: the other reception forms say their refusal at the top of the card, and the fields it names say it too",()=>{
 const kit=web("dashboards/office/reception-kit.tsx"),card=part(kit,"export function FormCard(");
 assert.match(card,/\{info&&<Note>\{info\}<\/Note>\}\{error\}<FormWrong\.Provider value=\{wrong\?\?null\}><div className="cx-fields">/,"the refusal stands above the fields");
 const pages=web("dashboards/office/ReceptionPages.tsx"),flows=web("dashboards/office/ReceptionWorkflows.tsx");
 for(const data of ["walk-in","visitor-pass","compose","task-add","handover-add","incident-add"])
  assert.match(pages,new RegExp('data="'+data+'" error=\\{error&&<p className="cx-note urg" role="alert" data-reception-form-error="">\\{error\\}</p>\\}'),data);
 assert.doesNotMatch(pages,/<\/FormCard>(<Said text=\{said\}\/>)?\{error&&/,"no refusal under a form card");
 const walk=part(pages,"function WalkInForm(");
 for(const k of ["name","point","why"])assert.ok(walk.includes('error={fill1("'+k+'")}'),k);
 assert.ok(walk.includes("error={error===R_WORD[lang].badPhone?error:undefined}"),"the phone");
 // Appointments and the correction of a record: Sel and Text read the "Fill in: A, B" message of their card.
 assert.equal(flows.split("<FormCard error={<Error text={error} need={t.need}/>} wrong={{text:error,need:t.need}} ").length-1,9);
 for(const f of ["function Sel(","function Text("]){const p=part(flows,f);assert.match(p,/const wrong=useFieldWrong\(label\);/);assert.match(p,/<Field label=\{<Needed label=\{label\} need=\{need\}\/>\} error=\{wrong\}>/);}
 assert.match(part(kit,"export function useFieldWrong("),/c\.text\.startsWith\(c\.need\)&&c\.text\.slice\(c\.need\.length\)\.split\(", "\)\.includes\(label\)\?c\.need\+label:undefined/);
});

test("3: each row of the cashier desk has a filled Take payment button that opens what the row opens",()=>{
 const desk=web("billing-and-cashier/cx/CashierDesk.tsx"),kit=web("billing-and-cashier/cx/Kit.tsx");
 assert.ok(desk.includes('{t:w("Action"),act:true,f:g=><button type="button" className="button-primary" data-take-payment={g.key} onClick={()=>pick(g.key)}><Banknote aria-hidden="true"/><span>{w("Take payment")}</span><span className="sr">: {nameOf(g.lead)}</span></button>}];'));
 // The row and the button share one handler, and the row stays clickable.
 assert.ok(desk.includes('const pick=(k:string|null)=>{setSel(k);setWant(null);setWhole(true);setOpen(k?"pay":null);'));
 assert.ok(desk.includes("sel={group?group.key:sel} onSel={pick} loading"));
 assert.ok(kit.includes('onClick:()=>choose(k)'),"a click on the row still chooses it");
 // The button's column is the action cell of the model list: as wide as the button, no label on a phone card.
 assert.match(kit,/export type Col<T>=\{[^}]*act\?:boolean\};/);
 assert.ok(kit.includes('col.act?<td key={col.t} data-action="">{col.f(r)}</td>:'));
 // The words exist in French.
 const words=web("billing-and-cashier/cx/words.ts");
 assert.match(words,/"Take payment":"Encaisser"/);assert.match(words,/"Action":"Action"/);
});
