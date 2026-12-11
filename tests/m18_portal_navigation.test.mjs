import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8").replaceAll("\r\n","\n"),base="apps/web/";
test("French patient entry and recovery copy is valid UTF-8 on a fresh checkout",()=>{
 const decoder=new TextDecoder("utf-8",{fatal:true});
 for(const file of ["app/portal/page.tsx","app/portal/documents/page.tsx","components/patient-portal/PatientPortalGate.tsx","components/patient-portal/PatientPortalEntry.tsx","components/patient-portal/M18DocumentView.tsx"]){
  const source=decoder.decode(readFileSync(base+file));
  assert.doesNotMatch(source,/\uFFFD|FranÃ§ais/,file);
 }
 assert.ok(read(base+"app/portal/page.tsx").includes("Français"));
 assert.ok(read(base+"components/patient-portal/PatientPortalEntry.tsx").includes("Modèles"));
});
test("public entry uses only existing patient destinations and no staff sign-in",()=>{const p=read(base+"app/portal/page.tsx");for(const route of ["/portal/patient?lang=","/portal/documents?lang="])assert.ok(p.includes(route));assert.ok(!p.includes("ShellFrame"));assert.ok(!/api\/auth|verified-session|workforce|localStorage|fetch\(/.test(p));assert.ok(p.includes("Connectez-vous pour ouvrir votre dossier"));});
test("document return preserves locale and release gates remain intact",()=>{for(const p of ["app/portal/documents/page.tsx","components/patient-portal/M18DocumentView.tsx"])assert.ok(read(base+p).includes('href={"/portal/patient?lang="+locale}'));const doc=read(base+"components/patient-portal/M18DocumentView.tsx");assert.ok(doc.includes("m18ReleaseGate(docId)"));assert.ok(doc.includes("gate.blockers"));});
