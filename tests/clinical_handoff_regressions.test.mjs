/**
 * Work handed from one screen to the next: vital signs are not recorded twice after a lost answer, a session change stops a pending
 * series, and a critical result or a dispense is opened for the right record only.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {prepareBedsideCapture,sendBedsideCapture} from "../apps/web/lib/observations/bedside-capture.ts";
import {handoffCriticalNotification,takeCriticalNotification,clearLabTask} from "../apps/web/components/lab/lab-workflow.ts";
import {stashOrder,takeOrder,stashDispense,takeDispense,clearPharmacySelection} from "../apps/web/components/pharmacy/task-context.ts";
import {dispenseStage} from "../apps/web/lib/dashboards/diagnostics.mjs";
const a="10000000-1111-4111-8111-111111111111",b="20000000-2222-4222-8222-222222222222";
const entries=[["HEART_RATE","72","/min"],["CONSCIOUSNESS_AVPU","A","{AVPU}"]];
test("bedside vitals use typed, independent observations and consecutive revisions",()=>{
 const draft=prepareBedsideCapture(entries,25,"MANUAL_ENTRY","synthetic-session");
 assert.deepEqual(draft.commands.map(cmd=>cmd.expectedRevision),[25,26,27,28,29,30]);
 assert.equal(draft.commands[0].operation,"observation.capture_numeric");
 assert.equal(draft.commands[3].operation,"observation.capture_categorical");
 assert.equal(draft.commands[0].inputs.observationId,draft.commands[2].inputs.observationId);
 assert.notEqual(draft.commands[0].inputs.observationId,draft.commands[3].inputs.observationId);
 assert.equal(new Set(draft.commands.map(c=>c.commandId)).size,6);
});
test("lost bedside acknowledgement replays the identical command while completed steps stay completed",async()=>{
 const draft=prepareBedsideCapture(entries,5,"MANUAL_ENTRY","synthetic-session");
 const received=new Map();let calls=0;
 const send=async cmd=>{
  const prior=received.get(cmd.commandId);
  if(prior)assert.deepEqual(cmd,prior);
  received.set(cmd.commandId,cmd);
  if(++calls===3)throw new Error("acknowledgement lost");
  return Response.json({revision:cmd.expectedRevision+1});
 };
 await assert.rejects(sendBedsideCapture(draft,send,()=>true));
 assert.equal(draft.next,2);
 assert.equal(await sendBedsideCapture(draft,send,()=>true),"complete");
 assert.equal(received.size,6);assert.equal(calls,7);
});
test("changing sessions while a write is pending cannot send the next observation",async()=>{
 let current=true,calls=0;
 const draft=prepareBedsideCapture(entries,7,"MANUAL_ENTRY","synthetic-session");
 const status=await sendBedsideCapture(draft,async cmd=>{calls++;current=false;return Response.json({revision:cmd.expectedRevision+1});},()=>current);
 assert.equal(status,"interrupted");assert.equal(calls,1);
});
test("critical result is selected once only and expires or clears on sign out",()=>{
 handoffCriticalNotification(a,10);assert.equal(takeCriticalNotification(20),a);assert.equal(takeCriticalNotification(20),"");
 handoffCriticalNotification(a,0);assert.equal(takeCriticalNotification(120001),"");
 handoffCriticalNotification("invalid");assert.equal(takeCriticalNotification(),"");
 handoffCriticalNotification(a);clearLabTask();assert.equal(takeCriticalNotification(),"");
});
test("pharmacy dispatch selects a single identifier and the next action cannot consume a different kind",()=>{
 stashOrder({orderRef:a});stashOrder({orderRef:b});assert.equal(takeDispense(),"");assert.equal(takeOrder(),b);assert.equal(takeOrder(),"");
 stashDispense(b);clearPharmacySelection();assert.equal(takeDispense(),"");stashOrder({orderRef:"invalid"});assert.equal(takeOrder(),"");
});
test("only an authorized pharmacy dispense reaches the ready-to-hand-over state",()=>{
 assert.equal(dispenseStage("AUTHORIZED"),"handover");
 for(const state of ["RESERVED","PREPARED","CONSUME_PENDING","DENIED","RELEASE_REQUESTED"]){assert.notEqual(dispenseStage(state),"handover",state);}
});
