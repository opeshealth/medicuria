// The booking calendar and the merge history, read from the source: what was not read is never shown as "nothing".
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../apps/web/"+f,import.meta.url),"utf8").replace(/\r\n/g,"\n");

test("the calendar reads the free times of its own day, on the clock of the hospital",()=>{
 const src=read("components/scheduling/SchedulingWorkbench.tsx");
 assert.match(src,/const clock=zone\?\?hospital\.timeZone;if\(!clock\)return;\s+const from=dayStart\(dayDate,clock\);/);
 assert.ok(!src.includes('new Date(dayDate+"T00:00:00")'),"not the clock of the computer");
 assert.match(src,/api<Page>\("GET","slots\/page",\{query\}\)/);
 assert.match(src,/const daySlots=daySlotRows\.filter/,"not the latest hundred of every day");
 assert.match(src,/if\(asked!==dayAsked\.current\)return;/,"a late answer for another day is dropped");
 assert.match(src,/data-day-slots-gap/);
});

test("an appointment shows its own time and service, also when its slot is not in the loaded list",()=>{
 const src=read("components/scheduling/SchedulingWorkbench.tsx");
 assert.match(src,/const startOf=\(row:Row\)=>row\.starts_at\?\?slotOf/);
 assert.equal(src.split("{bookedTime(").length-1,2);assert.equal(src.split("{bookedService(").length-1,2);
 assert.ok(!/slotTime\((row|x)\.slot_id\)/.test(src));
});

test("a merge history that was not read is said, never shown as no history",()=>{
 const src=read("components/registry/MergeGovernance.tsx");
 assert.ok(src.indexOf("lineageFailed?<p role=\"alert\"")<src.indexOf("{t.lineageNone}</p>"));
 assert.match(src,/setLineageFailed\(!r\.ok\)/);
 assert.equal(src.match(/lineageFailed:"/g).length,2,"English and French");
 assert.ok(!src.includes('" · "+m.decisionReason'),"the reason is said in words");
});
