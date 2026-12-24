/**
 * The public entry of the patient portal leads only to patient pages, keeps the language and never to staff sign-in.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8").replaceAll("\r\n","\n"),base="apps/web/";
test("French patient entry and recovery copy is valid UTF-8 on a fresh checkout",()=>{
 const decoder=new TextDecoder("utf-8",{fatal:true});
 for(const file of ["app/portal/page.tsx","app/portal/documents/page.tsx","components/patient-portal/PatientPortalGate.tsx","components/patient-portal/PatientPortalEntry.tsx","components/patient-portal/M18DocumentView.tsx","components/patient-portal/forms/blank-forms.ts","components/patient-portal/forms/BlankFormView.tsx"]){
  const source=decoder.decode(readFileSync(base+file));
  assert.doesNotMatch(source,/\uFFFD|FranÃ§ais/,file);
 }
 assert.ok(read(base+"app/portal/page.tsx").includes("Français"));
 assert.ok(read(base+"components/patient-portal/PatientPortalEntry.tsx").includes("Modèles"));
});
test("public entry uses only existing patient destinations and no staff sign-in",()=>{const p=read(base+"app/portal/page.tsx");for(const route of ["/portal/patient?lang=","/portal/documents?lang="])assert.ok(p.includes(route));assert.ok(!p.includes("ShellFrame"));assert.ok(!/api\/auth|verified-session|workforce|localStorage|fetch\(/.test(p));assert.ok(p.includes("Connectez-vous pour ouvrir votre dossier"));});
test("document return preserves locale and release gates remain intact",()=>{assert.ok(read(base+"app/portal/documents/page.tsx").includes("lang="));const frame=read(base+"components/patient-portal/forms/FormFrame.tsx");assert.ok(frame.includes('"/portal/documents?lang="+locale'),"form returns to the list in the same language");const view=read(base+"components/patient-portal/forms/BlankFormView.tsx");assert.ok(view.includes("locale={locale}")&&!view.includes("m18ReleaseGate"),"public view shows no release checks");const lib=read(base+"lib/patient-portal/documents.ts");assert.ok(lib.includes("export function m18ReleaseGate")&&lib.includes("checkPrintGate"),"gate code kept for other screens");});
