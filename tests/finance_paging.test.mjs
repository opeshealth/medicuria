// Finance desk audit, paging (F4g and F10): the stored copies of "Issued documents and reprints" and the claims list are read in parts, by contract,
// service, proxy and screen; an older service that gives only its first rows is said, never looped over or counted twice.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(path.join(root,p),"utf8");
const cx="apps/web/components/billing-and-cashier/cx/";
const reports=read(cx+"Reports.tsx"),insurance=read(cx+"Insurance.tsx"),words=read(cx+"words.ts");
const french=s=>assert.ok(words.includes(JSON.stringify(s)+":"),"French for: "+s);

test("verify: the contract, the route and the service take limit and offset, and the answer says how many copies there are",()=>{
 const get=JSON.parse(read("contracts/openapi/medicuria-operations-m19-billing-v1.json")).paths["/api/v1/operations/M19/billing/verify"].get;
 assert.deepEqual(get.parameters.map(p=>p.name),["doc","sig","limit","offset"]);
 const limit=get.parameters.find(p=>p.name==="limit").schema;assert.deepEqual([limit.minimum,limit.maximum,limit.default],[1,100,20]);
 assert.equal(get.parameters.find(p=>p.name==="offset").schema.minimum,0);
 assert.match(get.description,/recentTotal/);assert.equal(get["x-required-permission"],"m19:read");
 const java="services/operations-core/src/main/java/org/medicuria/operations/billing/";
 assert.match(read(java+"BillingApi.java"),/@GetMapping\("\/verify"\)[^\n]*@RequestParam\(defaultValue="20"\) int limit,@RequestParam\(defaultValue="0"\) int offset[^\n]*print\.verify\(actor\(jwt\),doc,sig,limit,offset\)/);
 const print=read(java+"BillingPrintService.java"),m=print.slice(print.indexOf("public Map<String,Object> verify(OperationWorkflow.Actor a,String doc,String code,int limit,int offset){"));
 const part=m.slice(0,m.indexOf("String sig="));
 assert.match(part,/a\.require\("m19:read"\)/);assert.match(part,/BillingException\.bad\("invalid_limit"\)/);assert.match(part,/BillingException\.bad\("invalid_offset"\)/);
 assert.match(part,/ORDER BY generated_at DESC,document_id LIMIT \? OFFSET \?/);assert.match(part,/part\.put\("recentTotal"/);
 assert.match(part,/core\.scoped\(a,/);assert.doesNotMatch(part,/INSERT|UPDATE|DELETE/);
});

test("issued documents: Load more reads the next part, and is offered only when the service says there is more",()=>{
 assert.match(reports,/useGet<\{recent\?:unknown\[\];recentTotal\?:unknown\}>\("verify",\{limit:DOC_PART,offset:0\}\)/);
 assert.match(reports,/call<\{recent\?:unknown\[\]\}>\("GET","verify",\{query:\{limit:DOC_PART,offset:listOf\(issued\.data\?\.recent\)\.length\+older\.length\}\}\)/);
 assert.match(reports,/recentTotal!==null&&recent\.length<recentTotal&&<p><Btn label=\{moreBusy\?w\("Working…"\):w\("Load more"\)\}/);
 // A copy that moved into the next part while a new one was printed is listed once.
 assert.match(reports,/l\.findIndex\(x=>str\(x\.documentId\)===str\(r\.documentId\)\)===i/);
 assert.doesNotMatch(reports,/The newest 20 stored copies are listed/);
 for(const s of ["Load more","The next documents could not be read. Press Load more again.","Stored copies, newest first. The search looks in the copies read so far."])french(s);
});

test("claims: the contract, the service and the proxy take an offset; the order names every claim once",async()=>{
 const get=JSON.parse(read("contracts/openapi/medicuria-m20-insurance-v1.json")).paths["/api/v1/insurance/claims"].get;
 assert.deepEqual(get.parameters.map(p=>p.name),["patientRef","status","limit","offset"]);assert.equal(get["x-required-permission"],"m20:read");
 const java="services/insurance-core/src/main/java/org/medicuria/insurance/";
 assert.match(read(java+"InsuranceApi.java"),/@GetMapping\("\/claims"\)[^\n]*@RequestParam\(defaultValue="0"\)int offset\)\{return ok\(store\.claims\(a\(jwt\),patientRef,status,limit,offset\)\);\}/);
 const store=read(java+"InsuranceStore.java");
 assert.match(store,/list\(a,"claims","status",status,lim,off,"created_at DESC,id"\)/);
 assert.match(store,/int from=Math\.max\(0,Math\.min\(off,MAX_OFFSET\)\);/);assert.equal((store.match(/LIMIT \? OFFSET \?"/g)??[]).length,3);
 // The claims of one patient: the same order, and read in parts too.
 assert.match(store,/FROM medicuria_insurance\.claims WHERE cell_id=\? AND facility_id=\? AND patient_ref=\?[^"]*ORDER BY created_at DESC,id LIMIT \? OFFSET \?"/);
 const {scopedQuery}=await import("../apps/web/lib/insurance/proxy-policy.ts");
 const q=s=>scopedQuery("GET",new URLSearchParams(s));
 assert.equal(q("limit=100&offset=200").get("offset"),"200");assert.equal(q("offset=0").get("offset"),"0");
 const who="0a1b2c3d-0000-4000-8000-000000000001";assert.equal(q("patientRef="+who).get("patientRef"),who);
 for(const bad of ["patientRef=x","offset=-1","offset=100001","offset=1e3","offset=","offset=1&offset=2","offset=1234567"])assert.equal(q(bad),null,bad);
});

test("claims: read until a short part; a failed part is partial; a service that repeats its first rows is cut, not looped or doubled",async()=>{
 const {everyClaim,CLAIM_PART}=await import("../apps/web/lib/insurance/every-claim.ts");
 const all=Array.from({length:250},(_,i)=>({id:"c"+i}));let asked=[];
 const paging=async({limit,offset})=>{asked.push(offset);return {ok:true,data:all.slice(offset,offset+limit)};};
 let r=await everyClaim(paging);assert.equal(r.ok&&r.rows.length,250);assert.equal(r.cut,false);assert.equal(r.partial,false);assert.deepEqual(asked,[0,100,200]);
 // Exactly one full part: the next one is empty and ends the list.
 r=await everyClaim(async({limit,offset})=>({ok:true,data:all.slice(0,100).slice(offset,offset+limit)}));assert.equal(r.rows.length,100);assert.equal(r.cut,false);
 // An older service takes no offset.
 let calls=0;r=await everyClaim(async()=>{calls++;return {ok:true,data:all.slice(0,CLAIM_PART)};});
 assert.equal(r.rows.length,100);assert.equal(r.cut,true);assert.equal(calls,2);
 r=await everyClaim(async({offset})=>offset?{ok:false,error:"unavailable"}:{ok:true,data:all.slice(0,100)});assert.equal(r.rows.length,100);assert.equal(r.partial,true);
 r=await everyClaim(async()=>({ok:false,error:"module_off"}));assert.deepEqual(r,{ok:false,error:"module_off"});
 r=await everyClaim(paging,200);assert.equal(r.rows.length,200);assert.equal(r.cut,true);
 // A claim that moved into the next part is counted once.
 r=await everyClaim(async({offset})=>({ok:true,data:offset?[{id:"c99"},{id:"x"}]:all.slice(0,100)}));assert.equal(r.rows.length,101);
});

test("claims pages: the list and the Insurance charts read every claim and say what is missing",()=>{
 assert.match(insurance,/void everyClaim\(part=>api<R\[\]>\("GET","claims",\{query:part\}\)\)\.then/);
 assert.doesNotMatch(insurance,/query:\{limit:100,status:k\}/);
 assert.match(reports,/everyClaim\(part=>api<R\[\]>\("GET","claims",\{query:part\}\)\)/);
 assert.match(reports,/lack==="cut"&&<Note tone="warn">/);assert.match(reports,/lack==="partial"&&<Note tone="warn">/);
 assert.doesNotMatch(reports,/Only the newest 100 claims are counted here/);
 for(const s of ["Not every claim could be read: only the newest","are shown.","are counted here.","Partial: not every claim could be read."])french(s);
});
