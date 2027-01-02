// A body of a police case leaves only with the clearance on its release. The words that make a cause of death unknown or violent stand in PostgreSQL alone
// (V1995); here they are read from the migration and tried. \m and \M of PostgreSQL are word boundaries, as \b is here.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const sql=read("services/operations-core/db/migration/V1995__m27_police_case_leaves_only_with_clearance.sql");
const body=sql.slice(sql.indexOf("FUNCTION medicuria_operations.m27_cause_needs_police"),sql.indexOf("$f$;"));
const js=s=>new RegExp(s.replaceAll("\\m","\\b").replaceAll("\\M","\\b"),"g");
const words=js([...body.slice(body.indexOf("c ~ ('\\m"),body.indexOf(" FROM (")).matchAll(/'([^']*)'/g)].map(m=>m[1]).join(""));
const natural=js(body.match(/^ {2}'(\\m.*\\M)','','g'\)/m)[1]);
const police=cause=>cause.trim()==="?"||cause.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replace(natural,"").search(words)>=0;
test("an unknown or violent cause of death is a police case, in English and French",()=>{
 for(const c of ["Unknown","Cause inconnue","Indéterminée","?","Road traffic accident","Accident de la voie publique","Gunshot wound","Plaie par balle","Arme blanche","Suicide","Pendaison","Noyade","Brûlures étendues",
  "Empoisonnement","Homicide","Violence","Traumatisme crânien","Mort suspecte","Drowning","Stab wound"])assert.equal(police(c),true,c);
});
test("a natural cause is not, even when it carries one of the words",()=>{
 for(const c of ["Severe malaria","Paludisme grave","Accident vasculaire cérébral","Cerebrovascular accident","Septic shock","Cancer, unknown primary","Acute kidney injury","Suspected tuberculosis","Arrêt cardiaque",
  "Post-partum haemorrhage","Mort naturelle, sans violence","No signs of violence, heart failure",""])assert.equal(police(c),false,c);
});
test("the clearance is asked at the request, the authorisation and the handover, in the service and the database",()=>{
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/mortuary/MortuaryRegisterStore.java");
 assert.equal(java.split("policeCleared(a,").length-1,5,"request, authorisation, handover written, handover signed, and the handover's own look-up");
 assert.match(sql,/NEW\.kind='RELEASE' AND NEW\.status='OK'/);assert.match(sql,/NEW\.kind='HANDOVER' AND NEW\.status='DONE'/);
 assert.match(read("services/operations-core/src/main/java/org/medicuria/operations/OperationsErrors.java"),/"mortuary_identity_required","mortuary_police_clearance_required"/);
 const setting=JSON.parse(read("registers/facility-settings.d/mortuary-registers.json")).find(s=>s.key==="police_clearance_before_release");
 assert.equal(setting.default,1);assert.equal(setting.approval,"two-person");
 assert.match(read("apps/web/lib/clinical/server-message.ts"),/mortuary_police_clearance_required:p\("[^"]+police[^"]+","[^"]+police[^"]+"\)/);
});
