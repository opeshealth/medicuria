/**
 * The portal page opens only with a patient session. Its public documents are blank forms, marked as such, in correct French.
 * Needs no database, browser or running service.
 */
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
 const p=read(root+"components/patient-portal/PatientPortalGate.tsx");
 assert.ok(!p.startsWith('"use client"'));
 for(const x of ["patientCookieName()","(await cookies()).has(name)","name!==null&&","<PatientPortalEntry ","present={present}","configured={name!==null}"])assert.ok(p.includes(x),x);
 const entry=read(root+"components/patient-portal/PatientPortalEntry.tsx");
 for(const x of ["<PatientPortal ","Sign in required","not available","Connexion requise","pas disponible"])assert.ok(entry.includes(x),x);
 assert.match(entry,/present\?<PatientPortal /,"PatientPortal mounts only when the server cookie-presence decision is true");
 for(const src of [page,p,entry])assert.ok(!/password|token|login\(|signIn\(/i.test(src.replace(/Sign in required/g,"")),"no invented auth");
 const l=read(root+"app/portal/patient/layout.tsx");
 // Metadata may be static or per language (generateMetadata); either way the portal is never indexed.
 assert.ok(/[mM]etadata/.test(l)&&/index: ?false/.test(l)&&!/index: ?true/.test(l));
});

test("DOC-M18 renderer is read-only, gate-blocked, and ships with empty configurable text",()=>{
 const texts=JSON.parse(read(root+"lib/patient-portal/document-text.json"));
 for(const id of ["01","02","03","04","05","06"]){
  const e=texts["DOC-M18-"+id];assert.ok(e);
  for(const k of ["introEn","introFr","footerEn","footerFr"])assert.equal(e[k],"",id+k);
 }
 const v=read(root+"components/patient-portal/M18DocumentView.tsx");
 assert.ok(!v.startsWith('"use client"'));
 for(const bad of ["<input","<button","<form","<textarea","onClick","fetch("])assert.ok(!v.includes(bad),bad);
 assert.ok(v.includes("m18ReleaseGate")&&v.includes("gate.blockers"));
 const d=read(root+"lib/patient-portal/documents.ts");
 assert.ok(d.includes("checkPrintGate")&&!/:\s*true[,}]/.test(d.split("const NO_PRINT_EVIDENCE")[1].split("};")[0]),"all evidence flags false");
 const route=read(root+"app/portal/documents/[docId]/page.tsx");
 assert.ok(route.includes("dynamicParams=false")&&route.includes("isM18DocId")&&route.includes("notFound()"));
});

test("public DOC-M18 route renders the real blank forms, without the internal release-check text",()=>{
 const route=read(root+"app/portal/documents/[docId]/page.tsx");
 assert.ok(route.includes("<BlankFormView ")&&!route.includes("<M18DocumentView"),"route renders BlankFormView");
 const view=read(root+"components/patient-portal/forms/BlankFormView.tsx");
 assert.ok(!view.startsWith('"use client"')&&view.includes("<FormFrame "));
 for(const src of [route,view])for(const bad of ["m18ReleaseGate","gate.blockers","notConfigured","SAMPLE TEMPLATE","Release status","SHA-256","<input","<form","fetch("])assert.ok(!src.includes(bad),bad);
 const forms=read(root+"components/patient-portal/forms/blank-forms.ts");
 for(const bad of ["SHA-256","Release status","Document control"])assert.ok(!forms.includes(bad),bad);
 // Each of the six forms has its own sections.
 const own={"01":["Findings and diagnosis","How long"],"02":["Records requested","Proof attached","OFFICE("],"03":["What the caregiver may do","Witness"],
  "04":["Before you come","Cancel or change"],"05":["Long-term conditions","Sickle cell disease","If female"],"06":["Teach-back done","Warning signs"]};
 const blocks=forms.split(/"DOC-M18-0(\d)":\{/).slice(1);
 const byId={};for(let i=0;i<blocks.length;i+=2)byId["0"+blocks[i]]=blocks[i+1];
 for(const [id,words] of Object.entries(own)){assert.ok(byId[id],"form "+id);for(const w of words)assert.ok(byId[id].includes(w),id+": "+w);}
 // English and French: every label is a pair, and French is really written.
 for(const fr of ["Constatations et diagnostic","Documents demandés","Ce que l'aidant peut faire","Avant de venir","Drépanocytose","Si vous êtes une femme","Reformulation faite"])assert.ok(forms.includes(fr),fr);
 assert.ok(!/t\("[^"]*"\)/.test(forms),"every t() label has a French pair");
 // Sex is male or female only: no sex field, the pregnancy section is a question.
 assert.ok(!/intersex|other sex|sexe autre/i.test(forms));
});

test("every DOC-M18 id exists in the hospital template catalog",()=>{
 const cat=JSON.parse(read("registers/hospital-document-template-catalog-v1.json"));
 const ids=cat.templates.filter(t=>t.module==="M18").map(t=>t.id).sort();
 const m=read(root+"lib/patient-portal/documents.ts").match(/M18_DOC_IDS=\[([^\]]+)\]/)[1].match(/DOC-M18-\d+/g).sort();
 assert.deepEqual(m,ids);
});

test("M18 documents: French text is written with its accents (no unaccented forms of common words)",async()=>{
 const {readFileSync}=await import("node:fs");
 const src=readFileSync(new URL("../apps/web/lib/patient-portal/documents.ts",import.meta.url),"utf8");
 const start=src.search(/\bfr:\{/);
 const block=src.slice(start,src.indexOf("\n}",start));
 const fr=[...block.matchAll(/:"([^"]*)"/g)].map(m=>m[1]).join(" ");
 assert.ok(fr.length>200,"the French text was found");
 for(const wrong of ["MODELE","DELIVRE","VALIDE","Specimen","donnee","delivre","signe","ecran","delivrance","bloque","approuve","etablissement","configure"])assert.ok(!new RegExp("(^|[^\\p{L}])"+wrong+"([^\\p{L}]|$)","u").test(fr),"unaccented French word: "+wrong);
 for(const right of ["MODÈLE","délivrance","bloqué","approuvé","établissement","configuré","écran"])assert.ok(fr.includes(right),"accented French present: "+right);
});
