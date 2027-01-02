// The second person at the pharmacy counter confirms with their own staff ID and PIN; pharmacy-core gets a signed proof, never the PIN.
import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {destructionRequestHash,pharmacyWitnessBody,subjectOf,witnessRequestHash} from "../apps/web/lib/pharmacy/witness-pin.mjs";
import {WITNESS_WORDS} from "../apps/web/lib/pharmacy/witness-words.mjs";
const ID="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",ME="1a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",NURSE="2a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const env={MEDICURIA_STAFF_SIGNIN_INTERNAL_URL:"http://signin.test",MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET:"synthetic-secret-synthetic-secret-00"};
const route="dispenses/"+ID+"/handover",form={recipientRef:"The patient",quantity:"1",witnessStaffId:" MED-1 ",witnessPin:"synthetic-pin"};
const answers=(status,value,calls=[])=>Object.assign(async(url,init)=>{calls.push([url,init]);return new Response(JSON.stringify(value),{status});},{calls});

test("the PIN goes to the sign-in service only, and the pharmacy gets the witness and the proof",async()=>{
 const f=answers(200,{result:"ok",proof:"p.s",user_ref:NURSE.toUpperCase()});
 const r=await pharmacyWitnessBody(route,form,ME,{env,fetcher:f});
 assert.deepEqual(r.body,{recipientRef:"The patient",quantity:"1",witnessId:NURSE,witnessProof:"p.s"});
 const sent=new URLSearchParams(f.calls[0][1].body);
 assert.equal(sent.get("staff_id"),"MED-1");assert.equal(sent.get("purpose"),"PHARMACY_WITNESS");
 assert.equal(sent.get("request_hash"),createHash("sha256").update("m13-witness-v1|"+ID+"|"+ME).digest("hex"));
 assert.equal(witnessRequestHash(ID.toUpperCase(),ME),sent.get("request_hash"));
});
test("the witness of a destruction is bound to that movement and its approver, and a rejection names none",async()=>{
 const f=answers(200,{result:"ok",proof:"p.s",user_ref:NURSE}),decision="movements/"+ID+"/decision";
 const r=await pharmacyWitnessBody(decision,{approve:true,note:null,witnessStaffId:"MED-1",witnessPin:"synthetic-pin"},ME,{env,fetcher:f});
 assert.deepEqual(r.body,{approve:true,note:null,witnessId:NURSE,witnessProof:"p.s"});
 const hash=new URLSearchParams(f.calls[0][1].body).get("request_hash");
 assert.equal(hash,createHash("sha256").update("m13-destruction-witness-v1|"+ID+"|"+ME).digest("hex"));assert.equal(hash,destructionRequestHash(ID,ME));assert.notEqual(hash,witnessRequestHash(ID,ME));
 assert.match(readFileSync("services/pharmacy-core/src/main/java/org/medicuria/pharmacy/WitnessPin.java","utf8"),/"m13-destruction-witness-v1\|"\+movement\+"\|"\+actor/,"the service computes the same");
 assert.deepEqual((await pharmacyWitnessBody(decision,{approve:false,note:null,witnessId:NURSE,witnessProof:"x.y"},ME,{env,fetcher:()=>assert.fail()})).body,{approve:false,note:null,witnessId:null});
});
test("the approver is never handed on as the witness of a controlled medicine",()=>{
 const dir="services/pharmacy-core/src/main/java/org/medicuria/pharmacy/",read=p=>readFileSync(p,"utf8");
 for(const f of ["ReportsService","SupplyService","StockService"])assert.ok(!/(decided_by|settled_by)[^,"]* AS witness_id/.test(read(dir+f+".java")),f);
 assert.match(read(dir+"ReportsService.java"),/mr\.decided_by,mr\.witness_id/);assert.match(read(dir+"SupplyService.java"),/coalesce\(h\.witness_id,r\.witness_id\) AS witness_id/);
 const paper=read("apps/web/components/pharmacy/drawn/prints-data.ts");
 assert.equal(paper.match(/"Approuvé par · Approved by","Témoin · Witness"/g)?.length,2,"the register and the daily list have both columns");
 assert.match(paper,/Témoin non enregistré · Witness not recorded/);
});
test("a witness or a proof named by the browser is not passed on",async()=>{
 const r=await pharmacyWitnessBody(route,{quantity:"1",witnessId:NURSE,witnessProof:"x.y"},ME,{env,fetcher:()=>assert.fail()});
 assert.deepEqual(r.body,{quantity:"1",witnessId:null});
 const other={reason:"x"};assert.equal((await pharmacyWitnessBody("batches/"+ID+"/recall",other,ME,{env})).body,other);
});
test("each refusal has its own words in English and French",async()=>{
 const code=async(status,value,e=env)=>(await pharmacyWitnessBody(route,form,ME,{env:e,fetcher:answers(status,value)})).error;
 const seen=[await code(403,{result:"refused",signOut:false}),await code(403,{signOut:true}),await code(403,{signOut:false,reason:"not_registered"}),await code(503,{}),await code(200,{proof:"p.s"}),await code(200,{},{})];
 assert.deepEqual(seen,["witness_pin_refused","witness_pin_locked","witness_not_registered","witness_pin_unavailable","witness_pin_unavailable","witness_pin_unavailable"]);
 for(const c of seen)assert.ok(WITNESS_WORDS[c][0]&&WITNESS_WORDS[c][1],c);
 assert.equal((await pharmacyWitnessBody(route,{...form,witnessPin:""},ME,{env})).error,"witness_required");
});
test("the person who hands over is read from the server's own token",()=>{
 assert.equal(subjectOf("h."+Buffer.from(JSON.stringify({sub:ME.toUpperCase()})).toString("base64url")+".s"),ME);
 for(const bad of ["","x","a.b.c"])assert.equal(subjectOf(bad),"");
});
test("the screens never keep the PIN: it is not part of the retry key or of React state",()=>{
 const kit=readFileSync("apps/web/components/pharmacy/drawn/kit.tsx","utf8"),d=readFileSync("apps/web/components/pharmacy/drawn/dispense.tsx","utf8");
 assert.match(kit,/const intent=route\+" "\+JSON\.stringify\(body\)/);assert.match(kit,/body:secret\?\{\.\.\.body,\.\.\.secret\}:body/);
 assert.ok(!/useState[^;]*[pP]in\b/.test(d));assert.match(d,/pinRef/);
});
