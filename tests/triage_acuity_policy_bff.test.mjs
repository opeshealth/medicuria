/**
 * Proposing and deciding the hospital's triage priorities: fixed fields, a refusal needs a note, and another site is refused first.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {parseProposal,parseDecision,proposeAcuityPolicy} from "../apps/web/lib/triage-acuity-policy.mjs";
const id="3f0c2c9e-1d2b-4c53-8a52-6a1d8f7d2b11";
const label={code:"SYN_P1",rank:1,labelEn:"SYNTHETIC Immediate",labelFr:"SYNTHETIC Immédiat"};
test("a proposal is a closed object with labels",()=>{
 assert.ok(parseProposal({commandId:id,sourceRef:"SYNTHETIC demo value",labels:[label]}));
 assert.ok(parseProposal({commandId:id,sourceRef:"SYNTHETIC demo value",labels:[{...label,reassessAfterSeconds:900}]}));
 assert.equal(parseProposal({commandId:id,sourceRef:"SYNTHETIC demo value",labels:[]}),null);
 assert.equal(parseProposal({commandId:id,sourceRef:"SYNTHETIC demo value",labels:[label],tenantId:id}),null);
 assert.equal(parseProposal({commandId:id,sourceRef:"SYNTHETIC demo value",labels:[{...label,rank:0}]}),null);
 assert.equal(parseProposal({commandId:id,sourceRef:"SYNTHETIC demo value",labels:[{...label,extra:1}]}),null);
 assert.equal(parseProposal({commandId:id.toUpperCase(),sourceRef:"SYNTHETIC demo value",labels:[label]}),null);
 assert.equal(parseProposal({commandId:id,sourceRef:"no",labels:[label]}),null);
});
test("a rejection needs a note, an activation may omit it",()=>{
 assert.deepEqual(parseDecision({},"activate"),{});
 assert.equal(parseDecision({},"reject"),null);
 assert.deepEqual(parseDecision({note:"Not now"},"reject"),{note:"Not now"});
 assert.equal(parseDecision({note:"x",role:"admin"},"activate"),null);
});
test("a proposal without the web origin or CSRF header is refused before any session is read",async()=>{
 const r=await proposeAcuityPolicy(new Request("https://medicuria.test/api/clinical/triage/acuity-policy",{method:"POST",headers:{"content-type":"application/json"},body:"{}"}),{env:{MEDICURIA_WEB_PUBLIC_ORIGIN:"https://medicuria.test"}});
 assert.equal(r.status,403);
});
