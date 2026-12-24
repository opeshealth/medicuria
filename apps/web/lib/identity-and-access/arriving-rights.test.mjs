// New rights reach the operations service a few seconds late: one more try, never more, and no other refusal is repeated.
import test from "node:test";
import assert from "node:assert/strict";
import {ARRIVING,askWithArrivingRights} from "./arriving-rights.mjs";
import {operationsRefusalText} from "../operations/refusals.mjs";

const answer=(status,body)=>new Response(JSON.stringify(body),{status});
async function run(...answers){
 let asked=0,slept=0;
 const r=await askWithArrivingRights("https://ops.test",()=>({method:"POST"}),{ask:async()=>answers[asked++],sleep:async()=>{slept++;}});
 return {asked,slept,status:r.status,body:await r.json()};
}
test("the rights arrive while the page waits",async()=>{
 assert.deepEqual(await run(answer(403,{error:ARRIVING}),answer(200,{items:[]})),{asked:2,slept:1,status:200,body:{items:[]}});
});
test("still not there: the refusal is passed on and says what to do",async()=>{
 assert.deepEqual(await run(answer(403,{error:ARRIVING}),answer(403,{error:ARRIVING})),{asked:2,slept:1,status:403,body:{error:ARRIVING}});
 assert.match(operationsRefusalText(ARRIVING,"en"),/^Your new rights are arriving/);
 assert.match(operationsRefusalText(ARRIVING,"fr"),/^Vos nouveaux droits arrivent/);
});
test("any other answer is given at once and can still be read",async()=>{
 assert.deepEqual(await run(answer(403,{error:"capability_denied"})),{asked:1,slept:0,status:403,body:{error:"capability_denied"}});
 assert.equal((await run(answer(200,{ok:true}))).asked,1);
});
