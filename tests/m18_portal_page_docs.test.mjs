import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";

test("portal page is a server component, fails closed without the patient cookie, and mounts PatientPortal only when present",()=>{
 const page=read(root+"app/portal/patient/page.tsx");
 assert.ok(!page.startsWith('"use client"'));
 for(const x of ['dynamic = "force-dynamic"',"<PatientPortalGate "])assert.ok(page.includes(x),x);
 // The fail-closed gate lives in a shared server component the page renders.
 const p=read(root+"components/m18/PatientPortalGate.tsx");
 assert.ok(!p.startsWith('"use client"'));
 for(const x of ["patientCookieName()","(await cookies()).has(name)","<PatientPortal ","Sign in required","not available","Connexion requise","pas disponible"])assert.ok(p.includes(x),x);
 assert.match(p,/present \? <PatientPortal /,"PatientPortal mounts only when the cookie is present");
 for(const src of [page,p])assert.ok(!/password|token|login\(|signIn\(/i.test(src.replace(/Sign in required/g,"")),"no invented auth");
 const l=read(root+"app/portal/patient/layout.tsx");
 assert.ok(l.includes("metadata")&&l.includes("index: false"));
});

test("DOC-M18 renderer is read-only, gate-blocked, and ships with empty configurable text",()=>{
 const texts=JSON.parse(read(root+"lib/m18/document-text.json"));
 for(const id of ["01","02","03","04","05","06"]){
  const e=texts["DOC-M18-"+id];assert.ok(e);
  for(const k of ["introEn","introFr","footerEn","footerFr"])assert.equal(e[k],"",id+k);
 }
 const v=read(root+"components/m18/M18DocumentView.tsx");
 assert.ok(!v.startsWith('"use client"'));
 for(const bad of ["<input","<button","<form","<textarea","onClick","fetch("])assert.ok(!v.includes(bad),bad);
 assert.ok(v.includes("m18ReleaseGate")&&v.includes("gate.blockers"));
 const d=read(root+"lib/m18/documents.ts");
 assert.ok(d.includes("checkPrintGate")&&!/:\s*true[,}]/.test(d.split("const NO_PRINT_EVIDENCE")[1].split("};")[0]),"all evidence flags false");
 const route=read(root+"app/portal/documents/[docId]/page.tsx");
 assert.ok(route.includes("dynamicParams=false")&&route.includes("isM18DocId")&&route.includes("notFound()"));
});

test("every DOC-M18 id exists in the hospital template catalog",()=>{
 const cat=JSON.parse(read("registers/hospital-document-template-catalog-v1.json"));
 const ids=cat.templates.filter(t=>t.module==="M18").map(t=>t.id).sort();
 const m=read(root+"lib/m18/documents.ts").match(/M18_DOC_IDS=\[([^\]]+)\]/)[1].match(/DOC-M18-\d+/g).sort();
 assert.deepEqual(m,ids);
});
