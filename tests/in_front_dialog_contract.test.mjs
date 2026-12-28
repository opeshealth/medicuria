// Owner complaint 2026-12-09: "when I click on any form or on anything it should open in front of me, not right below."
// Guards: the shared InFrontDialog stays a native, labelled, focus-contained modal; its look is flat and token-only;
// converted screens no longer open forms inline below their trigger; every use is titled and bilingual.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,statSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const web=path.join(root,"apps/web");
const read=rel=>readFileSync(path.join(web,rel),"utf8");
const component=read("components/dashboards/kit/InFrontDialog.tsx");
const css=read("components/dashboards/kit/in-front-dialog.module.css");

// Updated 2026-12-09 (user request "well formatted, well styled"): the consultation drawer is flat and token-only like every other
// dialog (UI rules 4.1, 4.2 are the authority). Its earlier glass look (blur, gradient band, shadow) and its exemption are gone.
const OWNER_DESIGN_EXEMPT=new Set();

test("InFrontDialog is a native modal dialog: inert page, labelled, Tab contained, focus returned",()=>{
 assert.match(component,/<dialog\b/);
 assert.match(component,/\.showModal\(\)/,"showModal makes the page behind inert");
 assert.match(component,/aria-labelledby=\{titleId\}/);
 assert.match(component,/containDialogFocus\(event\)/);
 assert.match(component,/restoreFocus\(\)/);
 assert.match(component,/event\.key==="Escape"[\s\S]{0,200}event\.preventDefault\(\)/,"Escape never closes by itself while input is unsaved");
 assert.match(component,/decideClose\(/,"close rules come from the tested module");
 // The dialog never renders a confirmation modal of its own; useConfirmDialog appears only as the page fallback of useInFrontAwareConfirm.
 assert.doesNotMatch(component,/confirmAccessible|<ConfirmDialog/,"the discard question is inline: no stacked modal");
 assert.equal(component.match(/useConfirmDialog\(/g)?.length,1,"only the page fallback of useInFrontAwareConfirm");
});

// A render in the capture phase of an input event puts the old value back into a controlled field before the field's own change handler
// has run: React then sees no change and the first key press (or a whole pasted text) is lost. Found by the triage-to-consultation journey.
test("InFrontDialog never renders in the capture phase of an input event",()=>{
 const capture=component.match(/on(?:Input|Change|BeforeInput|KeyDown)Capture:[^\n]*/g)??[];
 for(const handler of capture)assert.doesNotMatch(handler,/\bset[A-Z]\w*\(/,"a capture-phase handler sets state: "+handler);
 assert.match(component,/\bonInput:\(\)=>\{[^}]*setTyped\(true\)/,"typed input is noted as state in the bubble phase, in the same pass as the field's own change");
});

test("InFrontDialog look: flat, tokens only, below the top bar, full screen with 48px controls at 600px and below",()=>{
 const rules=css.replace(/\/\*[\s\S]*?\*\//g,"");
 assert.doesNotMatch(rules,/box-shadow|backdrop-filter|gradient\(/,"no shadow, blur or gradient");
 assert.doesNotMatch(rules,/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/,"colours come from tokens");
 assert.match(rules,/var\(--nav-top/,"sits below the app top bar");
 assert.match(rules,/::backdrop\{background:var\(--overlay\)\}/);
 const phone=rules.slice(rules.indexOf("@media (max-width:600px)"));
 assert.ok(rules.includes("@media (max-width:600px)"),"phone rule exists");
 assert.match(phone,/block-size:var\(--window-h\)/);
 assert.match(phone,/var\(--space-8\)/,"48px controls on phones");
 assert.match(rules,/min-block-size:var\(--control-height\)/,"44px close button on larger screens");
 assert.match(rules,/\.head\{[^}]*flex:none/,"header stays visible while the body scrolls");
 assert.match(rules,/\.body\{[^}]*overflow-y:auto/);
 assert.ok(!OWNER_DESIGN_EXEMPT.has("components/dashboards/kit/in-front-dialog.module.css"));
});

const converted=[
 "components/programmes/CareWorkspace.tsx","components/programmes/FinanceWorkspace.tsx","components/programmes/IndicatorsPanel.tsx",
 "components/programmes/SurveillanceWorkspace.tsx","components/consultation/ConsultationPoints.tsx","components/signing/PractitionerRegistry.tsx",
 "components/hr/GateAttendance.tsx","components/hr/MyLeave.tsx","components/hr/MyWorkday.tsx","components/hr/StaffBadge.tsx",
 "components/settings/ModuleSettingsPanel.tsx","components/nutrition/PrintPreview.tsx",
 // Section C: a chosen record opens in front of its list.
 "components/audit/AuditWorkbench.tsx","components/blood-bank/BloodBankWorkbench.tsx","components/patient-portal/PatientPortal.tsx","components/devices-and-gateways/M36Workbench.tsx",
 "components/pharmacy/PharmacyWorkbench.tsx",
 "components/lab/ExpectedResultWorklist.tsx",
 "components/referrals/ReferralWorkbench.tsx",
];
test("converted screens open their forms and panels in front, not as a disclosure below the trigger",()=>{
 assert.match(read("components/drawn-support/DualPreview.tsx"),/<PrintPreview\b/);assert.match(read("components/print/PrintPreview.tsx"),/<InFrontDialog\b/);
 for(const file of converted){
  const src=read(file);
  assert.doesNotMatch(src,/<details\b/,file);
  // Updated 2026-12-19: the drawn two-view preview (DualPreview, itself an InFrontDialog) counts as in front (6ab07df7d).
  assert.match(src,/<(?:InFront(Dialog|Disclosure)|DualPreview)\b/,file);
 }
 assert.match(read("components/surgery-and-theatre/M14Workbench.tsx"),/caseDialog\(caseRow&&details&&/);
 // Imaging: every opened request, booking, acquisition, study and report is shown in front (9 places: the report already sent is shown read-only, 28 December 2026).
 assert.equal(read("components/imaging/ImagingWorkbench.tsx").match(/\{sheet\(/g)?.length,9);
 // A failed batch read is said inside the batch dialog, with a retry.
 assert.match(read("components/pharmacy/PharmacyWorkbench.tsx"),/batchFailed\s*\n?\s*\?<div role="alert">/);
 // Files that keep a technical-details disclosure: only the action moved in front.
 assert.doesNotMatch(read("components/signing/Signatures.tsx"),/<details><summary>\{t\.revoke\}/);
 assert.doesNotMatch(read("components/evidence/EvidencePanel.tsx"),/<details className=\{styles\.panel\}/);
 assert.doesNotMatch(read("components/identity-and-access/ScreensWorkbench.tsx"),/const decision=dlg&&<form/);
 assert.doesNotMatch(read("components/forms-and-documents/DocumentPrintPanel.tsx"),/role="alertdialog"/);
 assert.doesNotMatch(read("components/consultation/ConsultationPoints.tsx"),/role="alertdialog"/);
 assert.doesNotMatch(read("components/nutrition/Worklist.tsx"),/<td colSpan=\{7\}><PatientDetail/);
});

test("clinical in-front tasks repeat the patient, because the dialog covers the page's patient banner",()=>{
 for(const file of ["components/nutrition/Orders.tsx","components/nutrition/Worklist.tsx"]){
  const src=read(file),at=src.indexOf("<InFrontDialog");
  assert.ok(at>=0,file);
  assert.match(src.slice(at,at+600),/\bpatient=\{/,file);
 }
});

function walk(dir,out=[]){
 for(const name of readdirSync(dir)){
  if(name==="node_modules"||name===".next")continue;
  const full=path.join(dir,name);
  if(statSync(full).isDirectory())walk(full,out);else if(name.endsWith(".tsx"))out.push(full);
 }
 return out;
}
test("every InFrontDialog and InFrontDisclosure has a title and a language",()=>{
 let uses=0;
 for(const file of [...walk(path.join(web,"components")),...walk(path.join(web,"app"))]){
  if(file.endsWith("InFrontDialog.tsx"))continue;
  const src=readFileSync(file,"utf8");
  for(const m of src.matchAll(/<InFront(Dialog|Disclosure)\b([\s\S]*?)>/g)){
   uses++;
   // The opening tag can hold JSX props with ">" (arrow functions); read up to 600 characters for the two props.
   const head=src.slice(m.index,m.index+600);
   assert.match(head,/\btitle=/,path.relative(web,file));
   assert.match(head,/\blang=/,path.relative(web,file));
  }
 }
 assert.ok(uses>=25,"conversions are in place ("+uses+")");
});

test("the consultation drawer and the alert drawer open as native modals; the drawer is flat and token-only",()=>{
 const drawer=read("components/consultation/ConsultationDrawers.tsx");
 const drawerCss=read("components/consultation/consultation-overview.css").replace(/\/\*[\s\S]*?\*\//g,"");
 assert.doesNotMatch(drawerCss,/box-shadow|backdrop-filter|gradient\(/,"no shadow, blur or gradient");
 assert.doesNotMatch(drawerCss+drawer,/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/,"colours come from tokens");
 assert.match(drawerCss,/\.cvw-drawer-backdrop\{[^}]*background:var\(--overlay\)/);
 assert.match(drawer,/<InFrontDialog host open /);
 assert.match(drawer,/className="cvw-drawer-backdrop"/,"the drawer backdrop class is kept");
 assert.match(drawer,/<aside className="cvw-drawer" aria-label=/,"the drawer class is kept");
 assert.doesNotMatch(drawer,/role="dialog" aria-modal="true"/,"the native dialog is the modal now");
 assert.doesNotMatch(drawer,/onClick=\{onClose\}/,"every close goes through the unsaved-input guard");
 const bell=read("components/app-shell/NotificationBell.tsx");
 assert.match(bell,/<InFrontDialog host open=\{selected !== null\}/);
 assert.doesNotMatch(bell,/alertDrawer\} role="dialog" aria-modal="true"/);
 assert.match(component,/\.host:modal|styles\.host/);
 assert.match(css,/\.host:modal\{[^}]*background:transparent/,"host mode adds behaviour, not a look");
});

test("a confirmation asked inside an open dialog is its inline bar, never a second modal",()=>{
 const controls=read("components/dashboards/kit/Controls.tsx");
 assert.match(controls,/useContext\(InFrontContext\)\.confirm/,"ConfirmDialog defers to the open dialog");
 assert.match(controls,/if \(inFront\) return null;/);
 assert.match(component,/data-in-front-question/);
 assert.match(component,/if\(outer\.confirm\)return <section/,"a disclosure inside a dialog opens in place");
 assert.match(read("components/settings/ModuleSettingsPanel.tsx"),/useInFrontConfirm\(\)/);
 assert.match(read("components/facility-configuration/SettingsRegister.tsx"),/useInFrontConfirm\(\)/);
 assert.match(read("components/identity-and-access/ScreensWorkbench.tsx"),/runDlg\(inFront\?\?ask\)/);
 for(const file of ["components/blood-bank/BloodBankWorkbench.tsx","components/devices-and-gateways/M36Workbench.tsx","components/surgery-and-theatre/M14Workbench.tsx"])
  assert.match(read(file),/useInFrontAwareConfirm\(/,file);
});

test("split screens keep their detail in place on larger screens and open it as a sheet on a phone",()=>{
 assert.match(component,/export function PhoneSheet\(/);
 assert.match(component,/"\(max-width:600px\),\(max-height:480px\)"/,"same breakpoint as the sheet CSS");
 const rounds=read("components/beds/WardRoundsPanel.tsx"),beds=read("components/beds/BedBoard.tsx");
 // Ward rounds keep the form beside the bed list from 960px; below that the form opens in the shared detail panel.
 assert.match(rounds,/<DetailPanel open=\{sheetOpen&&!!selectedBed\}/);
 assert.match(rounds,/max-width:959\.98px/);
 // The bed board's chosen bed opens in the shared detail panel over the board on every screen size (never below the bed list).
 assert.match(beds,/<DetailPanel open=\{bedSheet&&!!bed\}/);
 // The patient-context links stay inside the bed detail.
 assert.match(rounds,/PatientTaskLink/);
 assert.match(beds,/PatientTaskLink/);
});

test("the reset and the heading colour of a drawing's own sheet never take the space or the title of a dialog opened inside it",()=>{
 const sheet=readFileSync(new URL("../apps/web/components/dashboards/kit/in-front-dialog.module.css",import.meta.url),"utf8");
 for(const c of ["head","body","foot","ask"])assert.doesNotMatch(sheet,new RegExp("(^|[\\s,])\\."+c+"(?=[{,])","m"),"."+c+" must outweigh .dw-NN *");
 assert.match(sheet,/\.title\.title\.title\{/);
});
