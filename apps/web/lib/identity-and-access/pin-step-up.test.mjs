/**
 * Asking for the PIN before a sensitive step: the proof counts only for that person, purpose, request and time. Doubt refuses.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {breakGlassPinRequired,breakGlassRequestHash,requireBreakGlassStepUp,verifyStepUpProof} from "./pin-step-up.mjs";

const SECRET="unlock-secret-for-tests-only-9876543210";
const USER="0b6f3c1e-9a7d-4c2b-8e1f-2a3b4c5d6e7f";
// Same vector as services/staff-signin PinStepUpProofTest.
const PROOF="djF8MGI2ZjNjMWUtOWE3ZC00YzJiLThlMWYtMmEzYjRjNWQ2ZTdmfEVNRVJHRU5DWV9BQ0NFU1N8YWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYXwxNzk4MDAwMDAwfGJtOXVZMlU.ffsEaAyehcbzpyCT5mWsSCkai5WCJBPb_JL7YP8zkhA";
const H="a".repeat(64);

test("accepts the staff-signin proof vector only for its person, purpose, request and time",()=>{
 const ok={userRef:USER,purpose:"EMERGENCY_ACCESS",requestHash:H,nowSeconds:1797999999};
 assert.equal(verifyStepUpProof(SECRET,PROOF,ok),true);
 assert.equal(verifyStepUpProof(SECRET+"x",PROOF,ok),false);
 assert.equal(verifyStepUpProof(SECRET,PROOF,{...ok,userRef:"1b6f3c1e-9a7d-4c2b-8e1f-2a3b4c5d6e7f"}),false);
 assert.equal(verifyStepUpProof(SECRET,PROOF,{...ok,requestHash:"b".repeat(64)}),false);
 assert.equal(verifyStepUpProof(SECRET,PROOF,{...ok,nowSeconds:1798000001}),false);
 assert.equal(verifyStepUpProof(SECRET,PROOF.replace(".ff",".gf"),ok),false);
});

test("request hash ignores permission order and the PIN",()=>{
 assert.equal(breakGlassRequestHash({permissions:["b","a"],reason:"r",pin:"1"}),breakGlassRequestHash({permissions:["a","b"],reason:"r",pin:"2"}));
 assert.notEqual(breakGlassRequestHash({permissions:["a"],reason:"r"}),breakGlassRequestHash({permissions:["a"],reason:"s"}));
});

const json=(status,body)=>({ok:status<300,status,json:async()=>body});
const channel={url:"https://signin.internal",secret:SECRET};

test("fails closed, asks for the PIN, and respects the setting",async()=>{
 assert.equal((await requireBreakGlassStepUp({body:{},userRef:USER,channel:null})).status,503);
 assert.equal((await requireBreakGlassStepUp({body:{},userRef:USER,channel,fetchImpl:async()=>json(200,{emergencyAccessPinRecheck:false})})).ok,true);
 assert.equal((await requireBreakGlassStepUp({body:{reason:"x"},userRef:USER,channel,fetchImpl:async()=>json(200,{})})).error,"pin_required");
 const refused=async(u)=>u.endsWith("step-up")?json(403,{result:"refused",signOut:true}):json(200,{emergencyAccessPinRecheck:true});
 assert.equal((await requireBreakGlassStepUp({body:{pin:"1234"},userRef:USER,channel,fetchImpl:refused})).error,"pin_locked");
 const forged=async(u)=>u.endsWith("step-up")?json(200,{result:"ok",proof:PROOF}):json(200,{emergencyAccessPinRecheck:true});
 assert.equal((await requireBreakGlassStepUp({body:{pin:"1234",reason:"other"},userRef:USER,channel,fetchImpl:forged,nowSeconds:1})).error,"pin_refused","proof for another request");
});

test("the form learns whether the hospital asks for the PIN, and that it is not known",async()=>{
 const answers=body=>async()=>json(200,body);
 assert.equal(await breakGlassPinRequired(channel,answers({emergencyAccessPinRecheck:false})),false);
 assert.equal(await breakGlassPinRequired(channel,answers({emergencyAccessPinRecheck:true})),true);
 assert.equal(await breakGlassPinRequired(channel,answers({})),true,"absent is on");
 assert.equal(await breakGlassPinRequired(channel,async()=>json(500,{})),null);
 assert.equal(await breakGlassPinRequired(channel,async()=>{throw new Error("down");}),null);
 assert.equal(await breakGlassPinRequired(null),null);
});
