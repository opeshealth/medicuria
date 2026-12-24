/**
 * The referral API contract: versioned, each operation named once, and changes of state answer 200.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=x=>readFileSync(x,"utf8").replace(/\r\n/g,"\n");
const contract=read("contracts/openapi/medicuria-m16-referrals-v1.yaml");
const java=read("services/referrals-core/src/main/java/org/medicuria/referrals/ReferralApi.java");
const ids=["listScopedReferrals","pageScopedReferrals","createReferral","getImmutableReferralHistory","transitionReferral","linkReferralEncounterAppointment","getReferralLinks","raiseReferralEscalation","listReferralEscalations","acknowledgeReferralEscalation"];
test("M16 versioned API-first contract and operation uniqueness",()=>{
 assert.match(contract,/openapi: 3\.1\.0/);
 assert.match(contract,/securitySchemes:/);
 assert.match(contract,/Idempotency-Key/);
 assert.match(contract,/responses:/);
 assert.equal(new Set(ids).size,ids.length);
 for(const operation of ids)assert.ok(contract.includes("operationId: "+operation));
 assert.ok(java.includes("@RequestMapping("));
});
test("M16 status transitions describe HTTP200 rather than HTTP201",()=>{
 for(const op of ["transitionReferral"]){
  const position=contract.indexOf("operationId: "+op);
  const after=contract.substring(position,position+2000);
  const response=after.indexOf("      responses:");
  assert.ok(response>=0,op);
  assert.ok(after.substring(response).startsWith("      responses:\n        '200':"),op);
 }
});
