// A consultation start whose answer was refused or lost: only the doctor's own list says that it started.
import test from "node:test";
import assert from "node:assert/strict";
import {confirmStart,startWords} from "../apps/web/lib/consultation/start-lookup.mjs";
const T="a0000000-0000-4000-8000-000000000001",mine={entryId:T,patientId:"p",encounterId:"v"};
const run=(outcome,answers,over={})=>{let reads=0,waits=0;const readOwn=async()=>{const a=answers[Math.min(reads++,answers.length-1)];if(a==="down")throw Error("down");return a;};
 return confirmStart(T.toUpperCase(),outcome,readOwn,{wait:async()=>{waits++;},...over}).then(r=>({...r,reads,waits}));};
test("a lost answer is looked for until the service lists the ticket",async()=>{
 const r=await run({kind:"unreachable"},[null,"down",[],[mine]]);
 assert.deepEqual([r.kind,r.ticket,r.reads,r.waits],["started",mine,4,3]);
});
test("a lost answer that is not found stays unknown, never started and never not started",async()=>{
 for(const answers of [[[]],[null],["down"],[[{...mine,entryId:"other"}]]])assert.deepEqual(await run({kind:"unreachable"},answers),{kind:"unknown",reads:4,waits:3});
 assert.equal((await run({kind:"refused",status:200,code:null},[[]])).kind,"unknown");
});
test("a refusal is final after one look, unless the list shows that an earlier press had started it",async()=>{
 for(const o of [{kind:"stale"},{kind:"refused",status:409,code:"started_by_colleague"}]){
  assert.deepEqual(await run(o,[[]]),{kind:"not-started",reads:1,waits:0});
  assert.equal((await run(o,[[mine]])).kind,"started");
 }
});
test("the search ends when the page was left",async()=>{let on=true;
 assert.deepEqual(await run({kind:"unreachable"},[[],[mine]],{live:()=>{const was=on;on=false;return was;}}),{kind:"unknown",reads:1,waits:1});
});
test("every case has its sentence in both languages",()=>{
 for(const k of ["not-started","unknown","unread"]){assert.ok(startWords(k,"en"));assert.ok(startWords(k,"fr"));assert.notEqual(startWords(k,"en"),startWords(k,"fr"));}
});
