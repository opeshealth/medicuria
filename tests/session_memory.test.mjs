// The case and the appointment carried between pages stay in memory: never in browser storage, and gone when the session ends.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

test("a carried reference is kept in memory only and forgotten at sign-out",async()=>{
 const stored=new Map([["old.key","11111111-1111-4111-8111-111111111111"]]),target=new EventTarget();
 const refuse=()=>assert.fail("nothing is written to or read from browser storage");
 globalThis.window=Object.assign(target,{sessionStorage:{removeItem:k=>stored.delete(k),setItem:refuse,getItem:refuse}});
 try{
  const {sessionMemory}=await import("../apps/web/lib/ui/session-memory.ts");
  const memory=sessionMemory("old.key");
  assert.equal(stored.size,0,"what an earlier version stored is removed");
  assert.equal(memory.read(),null);
  memory.keep({appointmentId:"A"});
  assert.deepEqual(memory.read(),{appointmentId:"A"});assert.deepEqual(memory.read(),{appointmentId:"A"},"reading does not use it up");
  target.dispatchEvent(new Event("medicuria:session-reset"));
  assert.equal(memory.read(),null);
 }finally{delete globalThis.window;}
});

test("the emergency and appointment pages use it, and sign-out sends the event",()=>{
 const read=file=>readFileSync(new URL("../apps/web/components/"+file,import.meta.url),"utf8");
 for(const file of ["dashboards/triage/emergency/EdScreens.tsx","scheduling/SchedulingWorkbench.tsx"]){
  assert.match(read(file),/sessionMemory</);assert.doesNotMatch(read(file),/sessionStorage/);
 }
 assert.match(read("app-shell/AppShell.tsx"),/medicuria:session-reset/);
});
