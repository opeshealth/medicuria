/**
 * The nursing proxy: reminders, own activity and totals, handover lists and ward checks pass as documented, and nothing wider.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {policy,scopedQuery} from "./proxy-policy.ts";

test("V613/V614 routes: reminder setting, sweep and own activity are allowed, nothing else is widened", () => {
 assert.equal(policy("GET","my-activity"),true);
 assert.equal(policy("GET","task-reminder-settings"),true);
 assert.equal(policy("POST","task-reminder-settings"),true);
 assert.equal(policy("POST","tasks/reminder-sweep"),true);
 assert.equal(policy("POST","my-activity"),false);
 assert.equal(policy("GET","activity"),false);
});

test("own activity takes only limit and a UTC instant to page back from", () => {
 assert.equal(scopedQuery("GET","my-activity",new URLSearchParams("limit=20"))?.get("limit"),"20");
 assert.equal(scopedQuery("GET","my-activity",new URLSearchParams("limit=20&before=2026-12-19T08:00:00Z"))?.get("before"),"2026-12-19T08:00:00Z");
 assert.equal(scopedQuery("GET","my-activity",new URLSearchParams("actorId=x")),null);
 assert.equal(scopedQuery("GET","my-activity",new URLSearchParams("limit=500")),null);
 assert.equal(scopedQuery("GET","my-activity",new URLSearchParams("before=yesterday")),null);
});

test("V610-V612 handover to-do, questions and stability routes are allowed; nothing else is widened", () => {
 const h="0b8e6f2a-1c3d-4e5f-8a9b-0c1d2e3f4a5b",x="1b8e6f2a-1c3d-4e5f-9a9b-0c1d2e3f4a5b";
 for(const r of ["todos","questions","stability"]){assert.equal(policy("GET","handovers/"+h+"/"+r),true);assert.equal(policy("POST","handovers/"+h+"/"+r),true);}
 assert.equal(policy("POST","handovers/"+h+"/todos/"+x+"/done"),true);
 assert.equal(policy("POST","handovers/"+h+"/questions/"+x+"/answer"),true);
 assert.equal(policy("GET","handovers/"+h+"/todos/"+x+"/done"),false);
 assert.equal(policy("POST","handovers/"+h+"/questions/"+x+"/delete"),false);
 assert.equal(policy("GET","unstable-patients"),true);
 assert.equal(policy("POST","unstable-patients"),false);
 assert.equal(scopedQuery("GET","unstable-patients",new URLSearchParams("scope=unit"))?.get("scope"),"unit");
 assert.equal(scopedQuery("GET","unstable-patients",new URLSearchParams("patientId=x")),null);
});

test("own work totals: GET only, exactly from, to and zone", () => {
 assert.equal(policy("GET","my-work-totals"),true);
 assert.equal(policy("POST","my-work-totals"),false);
 const q=scopedQuery("GET","my-work-totals",new URLSearchParams("from=2026-12-01T00:00:00Z&to=2026-12-19T00:00:00Z&zone=Africa/Douala"));
 assert.equal(q?.get("zone"),"Africa/Douala");
 assert.equal(scopedQuery("GET","my-work-totals",new URLSearchParams("from=2026-12-01T00:00:00Z&actorId=x")),null);
 assert.equal(scopedQuery("GET","my-work-totals",new URLSearchParams("from=yesterday")),null);
 assert.equal(scopedQuery("GET","my-work-totals",new URLSearchParams("zone=x;drop")),null);
});

test("the ward checks and care plans of one list: a read only, 1 to 50 different stays and nothing else", () => {
 const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),many=(n:number)=>Array.from({length:n},(_,i)=>id(i)).join(",");
 for(const route of ["ward-checks","care-plans"]){
  assert.equal(policy("GET",route),true);assert.equal(policy("POST",route),false);
  assert.equal(scopedQuery("GET",route,new URLSearchParams({encounters:many(50)}))?.get("encounters"),many(50));
  for(const bad of ["","encounters=","encounters="+many(51),"encounters="+id(1)+","+id(1),"encounters="+id(1)+"&limit=5","encounters=x"])assert.equal(scopedQuery("GET",route,new URLSearchParams(bad)),null,bad.slice(0,40));
 }
});
test("19 Dec: care-plan-counts is a read only, with no query", () => {
 assert.equal(policy("GET","care-plan-counts"),true);
 assert.equal(policy("POST","care-plan-counts"),false);
});
