// An urgent alert is "told" only when the service shows it delivered (apps/web/lib/alert-outcome.ts).
import test from "node:test";
import assert from "node:assert/strict";
import {alertOutcome,readOutcome} from "../apps/web/lib/alert-outcome.ts";

const id="11111111-1111-4111-8111-111111111111";
const answers=list=>{let n=0;globalThis.fetch=async()=>{const a=list[Math.min(n++,list.length-1)];if(a==="down")throw new Error("down");return {ok:a!=="refused",json:async()=>a};};return()=>n;};
const row=x=>[{item_id:id,...x}];
const quick={tries:3,everyMs:1};

test("only a delivered or acknowledged message counts as told",()=>{
 for(const state of ["DELIVERED","ACKNOWLEDGED"])assert.equal(readOutcome({item_id:id,state,held_reason:null}),"told");
 for(const state of ["QUEUED","SENT","RETRYING","FAILED","DEAD_LETTERED","ESCALATED",undefined])assert.equal(readOutcome({item_id:id,state}),null,String(state));
 for(const held_reason of ["role_not_addressable","nobody_on_duty","roster_unavailable"])assert.equal(readOutcome({item_id:id,state:"QUEUED",held_reason}),"held");
});
test("it waits for the delivery, and for the reason nobody was reached",async()=>{
 answers([row({state:"QUEUED"}),row({state:"DELIVERED"})]);assert.equal(await alertOutcome(id,quick),"told");
 answers([row({state:"QUEUED"}),row({state:"QUEUED",held_reason:"nobody_on_duty"})]);assert.equal(await alertOutcome(id,quick),"held");
});
test("still queued, not listed, refused, unreadable or without an id is never told",async()=>{
 for(const a of [row({state:"QUEUED"}),[],"refused","down",{not:"a list"}]){const asked=answers([a]);assert.equal(await alertOutcome(id,quick),"unsure");assert.equal(asked(),3);}
 assert.equal(await alertOutcome(undefined,quick),"unsure");
});
