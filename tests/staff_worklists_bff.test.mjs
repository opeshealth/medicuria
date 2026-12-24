/**
 * Notes waiting for a signature and doses to give: only the page number goes to the service, and an answer of another shape is refused.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {readNoteSignatureWorklist,pageQuery,validSignaturePage} from "../apps/web/lib/staff-worklists.mjs";
import {handleDoseAdministrationRequest,VERBS} from "../apps/web/lib/dose-administration/dose-administration-bff.mjs";

const T="11111111-1111-4111-8111-111111111111",F="22222222-2222-4222-8222-222222222222",A="33333333-3333-4333-8333-333333333333",P="44444444-4444-4444-8444-444444444444",E="55555555-5555-4555-8555-555555555555",N="66666666-6666-4666-8666-666666666666";
const WEB="https://web.medicuria.example";
const env={MEDICURIA_WEB_PUBLIC_ORIGIN:WEB,MEDICURIA_TRUSTED_CELL_ORIGIN:"https://cell.hospital.internal",MEDICURIA_M09_ENABLED:"true",MEDICURIA_M09_AUTHORIZATION_REF:"SYNTHETIC-AUTH-REF-0001"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
const staff=caps=>async()=>({actorId:A,tenantId:T,facilityId:F,bearer:"b".repeat(32),sessionExpiresAt:Date.now()+60000,capabilities:caps});
// The cell answers the facility-context check every admission makes; only worklist calls are recorded.
function cell(answer){const calls=[];return {calls,fetcher:async(url,init)=>{const u=new URL(url);if(u.pathname==="/api/v1/facility/context")return json({facilityId:F,revision:1});calls.push({path:u.pathname+u.search,init});return answer(u.pathname+u.search,init);}};}
const notes=q=>new Request(WEB+"/api/clinical/notes/awaiting-signature"+q);
const row={patientId:P,encounterId:E,noteId:N,kind:"COSIGN",since:"2026-12-04T08:00:00Z"};

test("notes awaiting signature: only page and size reach the cell, and the answer must match the contract",async()=>{
 const c=cell(()=>json({items:[row],page:0,size:25,total:1}));
 const r=await readNoteSignatureWorklist(notes("?page=0&size=25"),{env,fetcher:c.fetcher,sessionResolver:staff(["note.read"])});
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{items:[row],page:0,size:25,total:1});
 assert.equal(c.calls[0].path,"/api/v1/clinical/notes/awaiting-signature?page=0&size=25");
 assert.equal(c.calls[0].init.credentials,"omit");
 const d=await readNoteSignatureWorklist(notes(""),{env,fetcher:c.fetcher,sessionResolver:staff(["note.read"])});assert.equal(d.status,200);
 assert.equal(c.calls[1].path,"/api/v1/clinical/notes/awaiting-signature?page=0&size=25","defaults are explicit");
 for(const q of ["?size=0","?size=101","?page=-1","?page=1&page=2","?author="+A,"?patient="+P])
  assert.equal((await readNoteSignatureWorklist(notes(q),{env,fetcher:c.fetcher,sessionResolver:staff(["note.read"])})).status,400,q);
 assert.equal(c.calls.length,2,"refused queries never reach the cell");
});
test("notes awaiting signature fails closed on refusal, outage and malformed answers",async()=>{
 const call=(answer,caps=["note.read"])=>readNoteSignatureWorklist(notes(""),{env,fetcher:cell(answer).fetcher,sessionResolver:staff(caps)});
 assert.notEqual((await call(()=>json({items:[],page:0,size:25,total:0}),["patient:view"])).status,200,"note.read is required");
 assert.equal((await call(()=>json({code:"forbidden"},403))).status,404);
 assert.equal((await call(()=>json({code:"unavailable"},503))).status,503);
 assert.equal((await call(()=>{throw new Error("down");})).status,503);
 for(const bad of [{items:[row]},{items:[{...row,kind:"OTHER"}],page:0,size:25,total:1},{items:[{...row,title:"free text"}],page:0,size:25,total:1},{items:[],page:0,size:25,total:-1}])
  assert.equal((await call(()=>json(bad))).status,503,JSON.stringify(bad));
 assert.equal(validSignaturePage({items:[row],page:0,size:25,total:1}),true);
 assert.equal(pageQuery(WEB+"/x?size=5"),"page=0&size=5");
});
test("M09 worklist verb: GET only, no subject, page and size only, medication:read",async()=>{
 assert.equal(VERBS.worklist.path(),"/api/v1/clinical/medication-administration-worklist");assert.equal(VERBS.worklist.cap,"medication:read");
 const c=cell(()=>json({items:[],page:0,size:25,total:0,overdue:0,truncated:false}));
 const req=q=>new Request(WEB+"/api/dose-administration/proxy/worklist"+q);
 const r=await handleDoseAdministrationRequest(req("?page=1&size=10"),"worklist",null,null,{env,fetcher:c.fetcher,sessionResolver:staff(["medication:read"])});
 assert.equal(r.status,200,await r.clone().text());
 assert.equal(c.calls[0].path,"/api/v1/clinical/medication-administration-worklist?page=1&size=10");
 assert.equal((await handleDoseAdministrationRequest(req(""),"worklist",P,null,{env,fetcher:c.fetcher,sessionResolver:staff(["medication:read"])})).status,404,"no subject");
 assert.equal((await handleDoseAdministrationRequest(req("?ward=x"),"worklist",null,null,{env,fetcher:c.fetcher,sessionResolver:staff(["medication:read"])})).status,400);
 assert.equal((await handleDoseAdministrationRequest(new Request(WEB+"/x?page=0"),"mar",P,null,{env,fetcher:c.fetcher,sessionResolver:staff(["medication:read"])})).status,400,"other verbs still take no query");
 assert.equal((await handleDoseAdministrationRequest(req(""),"worklist",null,null,{env:{...env,MEDICURIA_M09_ENABLED:"false"},fetcher:c.fetcher})).status,503,"dark when the gate is closed");
 assert.equal(c.calls.length,1);
 const route=readFileSync(new URL("../apps/web/app/api/dose-administration/proxy/[...segments]/route.ts",import.meta.url),"utf8");
 assert.match(route,/segments\.length===1&&segments\[0\]==="worklist"&&method==="GET"/);
});
test("contracts document both staff worklists with a total",()=>{
 const m09=JSON.parse(readFileSync(new URL("../contracts/openapi/medicuria-m09-medication-administration-v1.json",import.meta.url),"utf8"));
 const m05=JSON.parse(readFileSync(new URL("../contracts/openapi/medicuria-m05-note-signature-worklist-v1.json",import.meta.url),"utf8"));
 const w=m09.paths["/api/v1/clinical/medication-administration-worklist"].get,n=m05.paths["/api/v1/clinical/notes/awaiting-signature"].get;
 // Updated 2026-12-19: the note worklist also takes scope=signed-today (V513, 34905b711), the notes the caller signed today.
 // V1177 adds scope=mine (the writer's own documents) and scope=numbers (document numbers of one patient), with their own filters.
 assert.deepEqual(n.parameters.find(p=>p.name==="scope")?.schema?.enum,["signed-today","mine","numbers"]);
 assert.deepEqual(w.parameters.map(p=>p.name),["page","size"]);
 assert.deepEqual(n.parameters.map(p=>p.name),["page","size","scope","state","from","to","patient"]);
 for(const name of ["state","from","to"])assert.match(n.parameters.find(p=>p.name===name).description,/Only with scope=mine/,name);
 assert.match(n.parameters.find(p=>p.name==="patient").description,/Only with scope=numbers\. A patient outside the care scope gives an empty list/);
 assert.ok(w.responses["200"].content["application/json"].schema.required.includes("total"));
 // Every answer of the note worklist carries the total, and no note title or text.
 const answers=n.responses["200"].content["application/json"].schema.oneOf;assert.equal(answers.length,2);
 for(const answer of answers){
  assert.ok(answer.required.includes("total"));assert.equal(answer.additionalProperties,false);
  assert.equal(answer.properties.items.items.additionalProperties,false);
  for(const key of ["title","body","sections"])assert.ok(!(key in answer.properties.items.items.properties),key+" is never listed");
 }
 assert.equal(w["x-capability"],"medication:read");assert.equal(n["x-capability"],"note.read");
 const java=readFileSync(new URL("../services/clinical-core/src/main/java/org/medicuria/longitudinal/NoteSignatureWorklistHttpHandler.java",import.meta.url),"utf8");
 assert.ok(java.includes('PATH="/api/v1/clinical/notes/awaiting-signature"')&&java.includes('"note.read"'));
});
