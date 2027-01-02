// A new hospital: no ward, no registration, no rules yet, services that answer slowly. The nurse's pages say what is missing and who puts it right.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fetchTwice,readTwice,unanswered} from "../apps/web/lib/read-again.mjs";
import {nursingCall} from "../apps/web/lib/nursing/client.ts";
import {medicationCall} from "../apps/web/lib/dose-administration/client.ts";
import {MED_ROUND_TEXT} from "../apps/web/components/nursing/nurse-medication-round-i18n.ts";
import {NURSE_TEXT} from "../apps/web/lib/dashboards/nurse.mjs";
import {WARD_ROUND_TEXT} from "../apps/web/components/nursing/ward-round.mjs";
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");
Object.defineProperty(globalThis,"navigator",{value:{onLine:true},configurable:true}); // Node has no onLine, which reads as offline
const answers=async(list,run)=>{
 const was=globalThis.fetch,doc=globalThis.document;let n=0;
 globalThis.document={cookie:""};
 globalThis.fetch=async()=>{const [status,body]=list[Math.min(n++,list.length-1)];return new Response(JSON.stringify(body),{status});};
 try{return {value:await run(),asked:n};}finally{globalThis.fetch=was;if(doc===undefined)delete globalThis.document;else globalThis.document=doc;}
};

test("a slow first read is asked once more; a save, a refusal and a missing set-up never are",async()=>{
 const slow=[503,{error:"nursing_unavailable"}],good=[200,{tasks:[]}];
 let r=await answers([slow,good],()=>nursingCall("GET","my-tasks"));assert.equal(r.value.ok,true);assert.equal(r.asked,2);
 r=await answers([[503,{code:"unavailable"}],[200,{items:[]}]],()=>medicationCall("GET","worklist"));assert.equal(r.value.ok,true);assert.equal(r.asked,2);
 r=await answers([slow,good],()=>nursingCall("POST","handover-notes",{commandId:"a"}));assert.equal(r.value.ok,false);assert.equal(r.asked,1);
 r=await answers([[503,{code:"unavailable"}],good],()=>medicationCall("POST","check/x",{body:{commandId:"b"}}));assert.equal(r.asked,1);
 r=await answers([[403,{code:"permission_denied"}],good],()=>nursingCall("GET","my-tasks"));assert.equal(r.asked,1);
 r=await answers([[503,{code:"policy_unconfigured"}],good],()=>medicationCall("GET","pickLists"));assert.equal(r.asked,1);assert.equal(r.value.error,"policy_unconfigured");
 r=await answers([[503,{error:"module_not_authorized"}],good],()=>fetchTwice("/x"));assert.equal(r.asked,1);assert.equal(r.value.body.error,"module_not_authorized");
 r=await answers([slow,good],()=>fetchTwice("/x"));assert.equal(r.asked,2);assert.equal(r.value.status,200);
 assert.equal(unanswered({error:"offline"}),false);
 let n=0;await readTwice(async()=>{n++;return {status:0};},{wait:0});assert.equal(n,2);
});
test("the round says why no dose can be recorded and names both people who can put it right",()=>{
 assert.match(MED_ROUND_TEXT.en.mayNotWhy,/registration/);assert.match(MED_ROUND_TEXT.en.mayNotWhy,/Human Resources/);assert.match(MED_ROUND_TEXT.en.mayNotWhy,/hospital director turns on “Work by approved job”/);
 assert.match(MED_ROUND_TEXT.fr.mayNotWhy,/ressources humaines/);assert.match(MED_ROUND_TEXT.fr.mayNotWhy,/direction de l’hôpital active « Exercice selon le poste approuvé »/);
 // And where: the page that records a registration, and the page that holds the setting.
 for(const k of ["mayNotWhy","x_no_active_privilege"]){assert.match(MED_ROUND_TEXT.en[k],/“Professional registrations and privileges”.*“Hospital HR rules”/,k);assert.match(MED_ROUND_TEXT.fr[k],/« Inscriptions professionnelles et privilèges ».*« Règles RH de l’hôpital »/,k);}
 assert.match(MED_ROUND_TEXT.en.mayNotWhy,/Control panel, under “Access and sign-in”/);assert.match(MED_ROUND_TEXT.fr.mayNotWhy,/Panneau de contrôle, sous « Accès et connexion »/);
 // The names are those of the setting itself.
 const setting=read("lib/signing/work-by-job.ts");assert.ok(setting.includes('title:"Work by approved job"')&&setting.includes('title:"Exercice selon le poste approuvé"'));
 const src=read("components/nursing/NurseMedicationRound.tsx");
 assert.equal(src.split("{mayNotNotice}{rulesNotice}").length,3,"on the list and on the patient's page");
 assert.match(src,/mayNotRecord=pick\.data\?\.mayRecordDoses===false/,"the service decides");
 assert.match(src,/const stepOnly=/);assert.match(src,/notMine\?<StateMessage kind="denied"/,"a refused list is never an empty page");
});
test("a hospital without wards says who creates them, in both languages",()=>{
 for(const l of ["en","fr"])for(const words of [NURSE_TEXT[l].noWards,WARD_ROUND_TEXT[l].noWards])assert.match(words,l==="en"?/ward manager or the hospital administrator/:/responsable du service ou l’administrateur/);
 for(const f of ["components/nursing/NurseWriteHandover.tsx","components/nursing/NurseHandoverRound.tsx","components/nursing/NurseNewTask.tsx","components/beds/BedBoard.tsx"])assert.equal(read(f).split("noWards:\"").length,3,f);
});
test("one ward that was not read does not hide the patients of the others",()=>{
 const src=read("components/wards-maternity/WardScreens.tsx");
 assert.match(src,/if\(!beds\)\{unread\.push\(w\.name\);continue;\}/);assert.match(src,/unread\.length===wards\.length\)\{failed\(\)/);
});
