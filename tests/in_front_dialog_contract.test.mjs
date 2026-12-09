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

// The owner's own consultation drawer (7-8 December design: blur, gradient band, shadow) keeps its look by owner decision of
// 2026-12-09. Only its behaviour moves to InFrontDialog, so its stylesheet is exempt from the flat-look guard below.
const OWNER_DESIGN_EXEMPT=new Set(["components/consultation/consultation-overview.css"]);

test("InFrontDialog is a native modal dialog: inert page, labelled, Tab contained, focus returned",()=>{
 assert.match(component,/<dialog\b/);
 assert.match(component,/\.showModal\(\)/,"showModal makes the page behind inert");
 assert.match(component,/aria-labelledby=\{titleId\}/);
 assert.match(component,/containDialogFocus\(event\)/);
 assert.match(component,/restoreFocus\(\)/);
 assert.match(component,/event\.key==="Escape"[\s\S]{0,200}event\.preventDefault\(\)/,"Escape never closes by itself while input is unsaved");
 assert.match(component,/decideClose\(/,"close rules come from the tested module");
 assert.doesNotMatch(component,/confirmAccessible|useConfirmDialog|ConfirmDialog/,"the discard question is inline: no stacked modal");
});

test("InFrontDialog look: flat, tokens only, below the top bar, full screen with 48px controls at 600px and below",()=>{
 const rules=css.replace(/\/\*[\s\S]*?\*\//g,"");
 assert.doesNotMatch(rules,/box-shadow|backdrop-filter|gradient\(/,"no shadow, blur or gradient");
 assert.doesNotMatch(rules,/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/,"colours come from tokens");
 assert.match(rules,/var\(--nav-top/,"sits below the app top bar");
 assert.match(rules,/::backdrop\{background:var\(--overlay\)\}/);
 const phone=rules.slice(rules.indexOf("@media (max-width:600px)"));
 assert.ok(rules.includes("@media (max-width:600px)"),"phone rule exists");
 assert.match(phone,/block-size:100dvh/);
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
];
test("converted screens open their forms and panels in front, not as a disclosure below the trigger",()=>{
 for(const file of converted){
  const src=read(file);
  assert.doesNotMatch(src,/<details\b/,file);
  assert.match(src,/<InFront(Dialog|Disclosure)\b/,file);
 }
 // Files that keep a technical-details disclosure: only the action moved in front.
 assert.doesNotMatch(read("components/signing/Signatures.tsx"),/<details><summary>\{t\.revoke\}/);
 assert.doesNotMatch(read("components/evidence/EvidencePanel.tsx"),/<details className=\{styles\.panel\}/);
 assert.doesNotMatch(read("components/m33/ScreensWorkbench.tsx"),/const decision=dlg&&<form/);
 assert.doesNotMatch(read("components/m31/DocumentPrintPanel.tsx"),/role="alertdialog"/);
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
