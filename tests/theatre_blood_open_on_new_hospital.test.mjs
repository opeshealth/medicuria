// The theatre, sterilisation and blood bank pages open on a new, empty hospital with a slow first answer (28 December 2026):
// a read is asked once more, a save never; a part that is refused or not read is said, and does not close the page.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {api} from "../apps/web/lib/blood-bank/client.ts";
import {featureStatuses} from "../apps/web/lib/app-shell/module-status.mjs";

// Node has a navigator without onLine; the page treats that as no network.
Object.defineProperty(globalThis,"navigator",{value:{onLine:true},configurable:true});

const read=p=>readFileSync(new URL("../apps/web/components/"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const answers=(...list)=>{let n=0;globalThis.fetch=async()=>{const [status,body]=list[Math.min(n++,list.length-1)];return new Response(JSON.stringify(body),{status});};return ()=>n;};

test("blood bank: a read without an answer is asked once more, a save and a switched-off module are not",async()=>{
 const kept=globalThis.fetch;
 try{
  let calls=answers([503,{error:"blood_bank_unavailable"}],[200,[]]);
  assert.equal((await api("GET","units")).ok,true);assert.equal(calls(),2);
  calls=answers([503,{error:"module_not_authorized"}]);
  assert.equal((await api("GET","units")).error,"module_not_authorized");assert.equal(calls(),1);
  calls=answers([403,{error:"capability_denied"}]);
  assert.equal((await api("GET","units")).status,403);assert.equal(calls(),1);
  calls=answers([503,{error:"blood_bank_unavailable"}]);
  assert.equal((await api("POST","requests",{body:{commandId:"x"}})).ok,false);assert.equal(calls(),1,"a save is sent one time");
 }finally{globalThis.fetch=kept;}
});

test("rights: the bag history and the booking are not asked for a job without them",()=>{
 const of=permissions=>featureStatuses({operations:{ok:true,permissions}});
 assert.equal(of(["m15:read"])["read.bloodTrace"],"role");assert.equal(of(["m15:audit"])["read.bloodTrace"],"available");
 assert.equal(of(["m14:read"])["read.theatreBook"],"role");assert.equal(of(["m14:book"])["read.theatreBook"],"available");
 assert.match(read("blood-bank/BloodBankWorkbench.tsx"),/mayTrace\?api<Trace\[\]>/);
 assert.match(read("surgery-and-theatre/M14Workbench.tsx"),/mayRead\("theatreBook"\)\?await call/);
 assert.match(read("surgery-and-theatre/TheatreCssd.tsx"),/view==="sterilisers"&&mayAdd\?"cssd\/equipment-records"/);
});

test("theatre: reads go through the second try, saves do not, and a missing part is said",()=>{
 for(const f of ["M14Workbench.tsx","M14ConfigPanel.tsx"]){
  const s=read("surgery-and-theatre/"+f);
  assert.match(s,/sent\?await send\(\)\.catch\(/);assert.match(s,/:await fetchTwice\(send,signal\)/);
 }
 const home=read("surgery-and-theatre/TheatreHome.tsx");
 assert.match(home,/Theatre is not set up yet\./);assert.match(home,/cssd\.sets\.phase!=="ready"/);
 assert.match(read("surgery-and-theatre/TheatreCssd.tsx"),/data-cycle-stop/);
});
