/** The doctor's outpatient pages on a new hospital with slow services: a read is asked once more by itself, a save never; a list that could not be read
 * offers another try; an empty hospital list says who fills it; a service that is off is not called a missing right. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {medicationCall} from "../apps/web/lib/medication/client.ts";
import {call} from "../apps/web/lib/content/client.ts";
const src=async p=>(await readFile(new URL("../apps/web/components/"+p,import.meta.url),"utf8")).replace(/\r\n/g,"\n");
const answers=(...list)=>{let n=0;globalThis.fetch=async()=>{const [status,body]=list[Math.min(n++,list.length-1)];return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});};return ()=>n;};

test("a first slow answer is asked once more for a read, never for a save, a refusal or a module that is off",async t=>{
 const before=globalThis.fetch;t.after(()=>{globalThis.fetch=before;delete globalThis.navigator.onLine;});
 Object.defineProperty(globalThis.navigator,"onLine",{value:true,configurable:true});
 let n=answers([503,{code:"medication_unavailable"}],[200,{items:[]}]);
 assert.equal((await medicationCall("GET","worklist")).ok,true);assert.equal(n(),2);
 n=answers([504,{error:"content_unavailable"}],[200,{items:[]}]);
 assert.equal((await call("GET","code-systems")).ok,true);assert.equal(n(),2);
 for(const [status,code] of [[403,"permission_denied"],[503,"module_not_authorized"]]){n=answers([status,{code}]);await medicationCall("GET","worklist");assert.equal(n(),1,code);}
 n=answers([503,{code:"medication_unavailable"}]);
 assert.equal((await medicationCall("POST","order",{commandId:"a"})).ok,false);assert.equal(n(),1);
});

test("a list that could not be read can be read again where it is needed",async()=>{
 const forms=await src("consultation/ConsultationDrawers.tsx"),page=await src("consultation/ConsultationOnePage.tsx");
 assert.match(forms,/onClick=\{\(\)=>setLabCatalog\(null\)\}/);
 assert.match(forms,/onClick=\{\(\)=>setProtocols\(null\)\}/);
 assert.match(page,/listState\(catalog,desk\.lab\.retry\)/);
 assert.match(page,/setExamTurn\(n=>n\+1\)/);
 for(const p of ["dashboards/doctor/drawn/OrderForPatient.tsx","dashboards/doctor/pages/ReferralsPage.tsx","medication/FormularyPicker.tsx","imaging/OfferedImagingPicker.tsx"])assert.match(await src(p),/setTurn\(n=>n\+1\)/,p);
});

test("an empty hospital list says who fills it, and a service that is off is not a missing right, in both languages",async()=>{
 const page=await src("consultation/ConsultationOnePage.tsx"),orders=await src("dashboards/doctor/OrdersPage.tsx");
 for(const key of ["noMeds","noLabs"])assert.equal(page.split(key+':"').length-1,2,key);
 assert.equal(orders.split(',off:"').length-1,2);
 assert.match(orders,/denied=kinds\.filter\(k=>phase\[k\]==="denied"\),off=/);
});
