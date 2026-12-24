/**
 * A clinical request must come from our own address over https. A forged origin or host is refused before the session is read.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {requireClinicalRequestProvenance,ClinicalRequestProvenanceError}
 from "../apps/web/lib/clinical-request-provenance.mjs";
import {readFacility} from "../apps/web/lib/clinical-cell.mjs";
const origin="https://staff.medicuria.org/";
const request=(url,method="GET",headers={})=>new Request(url,{method,headers});
const deny=x=>assert.throws(x,ClinicalRequestProvenanceError);
test("B0058 same-origin secure GET and explicit-origin POST are permitted",()=>{
 const a=requireClinicalRequestProvenance(request(origin+"api/clinical/facility","GET",{
  Host:"staff.medicuria.org","Sec-Fetch-Site":"same-origin"
 }),origin);
 assert.deepEqual(a,{allowed:true,method:"GET"});
 assert.equal(Object.isFrozen(a),true);
 assert.equal(requireClinicalRequestProvenance(request(origin+"api/clinical/action","POST",{
  Origin:"https://staff.medicuria.org","Sec-Fetch-Site":"same-origin"
 }),origin).allowed,true);
});
test("B0058 cross-site, spoofed Host, HTTP and unauthorized writes are rejected",()=>{
 for(const r of [
  request(origin+"api/clinical/facility","GET",{"Sec-Fetch-Site":"cross-site"}),
  request(origin+"api/clinical/facility","GET",{Host:"evil.example"}),
  request("http://staff.medicuria.org/api/clinical/facility"),
  request(origin+"api/clinical/action","POST"),
  request(origin+"api/clinical/action","POST",{Origin:"https://attacker.example"}),
  request(origin+"api/clinical/action","POST",{"Sec-Fetch-Site":"same-site",Origin:"https://staff.medicuria.org"})
 ])deny(()=>requireClinicalRequestProvenance(r,origin));
});
test("B0058 clinical admission rejects forged provenance before reading staff session or contacting hospital cell",async()=>{
 let sessions=0,network=0;
 const result=await readFacility(request(origin+"api/clinical/facility","GET",{
  "Sec-Fetch-Site":"cross-site"
 }),{
  env:{MEDICURIA_PUBLIC_ORIGIN:origin,MEDICURIA_REQUIRE_CLINICAL_SAME_ORIGIN:"1",
   MEDICURIA_REQUIRE_OPAQUE_STAFF_SESSION:"1",MEDICURIA_TRUSTED_CELL_ORIGIN:"https://clinical.medicuria.org/"},
  sessionResolver:async()=>{sessions++;throw Error("not called");},
  fetcher:async()=>{network++;throw Error("not called");}
 });
 assert.equal(result.status,403);
 assert.equal(sessions,0);assert.equal(network,0);
 assert.deepEqual(await result.json(),{status:403,code:"request_provenance_denied"});
});
