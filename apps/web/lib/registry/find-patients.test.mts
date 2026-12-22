// T46: the top search sent fields the registry refuses, so every search failed and was shown as "no matching patients".
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {findPatients,searchBody} from "./find-patients.ts";
const A="00000000-0000-4000-8000-000000000001",B="00000000-0000-4000-8000-000000000002";
const names=(async(ids:string[],found:(a:Record<string,unknown>)=>void)=>{found(Object.fromEntries(ids.map(id=>[id,id===A?{patientId:A,legalName:"Test Person",dateOfBirth:"1990-02-01"}:null])));}) as never;
test("one way of searching per request, only fields the contract allows",()=>{
 const contract=JSON.parse(readFileSync(new URL("../../../../contracts/openapi/medicuria-m01-patient-attributes-v1.json",import.meta.url),"utf8"));
 const allowed=Object.keys(contract.paths["/api/v1/clinical/patients/search"].post.requestBody.content["application/json"].schema.properties);
 const cases:[string,Record<string,string>|null][]=[["  Test  Person ",{legalName:"Test Person"}],["690 00 00 00",{phone:"690 00 00 00"}],["12ab34cd",{recordPrefix:"12ab34cd"}],
  ["01/02/1990",{dateOfBirth:"1990-02-01"}],["Test 01/02/1990",{legalName:"Test",dateOfBirth:"1990-02-01"}],["31/02/1990",null],["a",null],["",null]];
 for(const [typed,want] of cases){const body=searchBody(typed);assert.deepEqual(body,want,typed);for(const k of Object.keys(body??{}))assert.ok(allowed.includes(k),k);}
});
test("the patients found carry their names; one the person may not name stays without a name",async()=>{
 const r=await findPatients("Test",{ask:async()=>({status:200,body:{items:[{patientId:A},{patientId:B},{patientId:"x"}]}}),names});
 assert.equal(r.state,"ready");assert.deepEqual(r.patients.map(p=>[p.id,p.name,p.dob]),[[A,"Test Person","1990-02-01"],[B,null,null]]);
});
test("a refusal, a limit and a fault are never shown as nobody found",async()=>{
 for(const [status,state] of [[403,"denied"],[401,"signin"],[429,"limited"],[400,"failed"],[503,"failed"]] as const)
  assert.equal((await findPatients("Test",{ask:async()=>({status,body:{}}),names})).state,state);
 assert.equal((await findPatients("x",{ask:async()=>{throw new Error("not asked");},names})).state,"short");
 assert.equal((await findPatients(B,{ask:async()=>{throw new Error("not asked");},names})).patients.length,0);
});
