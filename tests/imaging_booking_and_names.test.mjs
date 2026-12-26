// Imaging: a room time is booked inside the schedule form; lists name the people; the doctor to call about a critical finding is always offered.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {roomsFor} from "../apps/web/lib/imaging/booking-rooms.ts";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const room=(configKey,status,content)=>({configKey,status,content});

test("only a room approved for this very examination is offered",()=>{
 const items=[room("AA","ACTIVE",{DX:{LOCAL:["CXR"]}}),room("BB","RETIRED",{DX:{LOCAL:["CXR"]}}),room("CC","ACTIVE",{US:{LOCAL:["CXR"]}}),room("DD","ACTIVE",{DX:{LOCAL:"CXR"}}),room("EE","ACTIVE")];
 assert.deepEqual([...roomsFor(items,"DX","LOCAL","CXR")],["aa"]);
 assert.equal(roomsFor(items,"DX","LOINC","CXR").size,0);
 assert.equal(roomsFor(items,"DX",undefined,"CXR").size,0);
});
test("one press books, confirms and links; a second press after a lost step makes no second appointment",()=>{
 const s=read("apps/web/components/imaging-drawn/BookSlot.tsx"),bench=read("apps/web/components/imaging/ImagingWorkbench.tsx");
 assert.match(s,/if\(!made\.current\)\{\s+const r=await api[^\n]*"POST","appointments"/);
 assert.ok(s.indexOf('"/confirm"')<s.indexOf("await onBooked(x.id)"));
 assert.match(s,/<IdentityProofIssue id="im-proof" lang=\{lang\} purpose="BOOK"/,"the identity check stays");
 assert.match(bench,/mayBook&&slots&&!slots\.length&&<BookSlot/);
 assert.match(read("apps/web/lib/app-shell/module-status.mjs"),/"read\.imagingBook":\["scheduling",\["m02:book"\]\]/);
});
test("the service names the people of its lists, and the screens show that name first",()=>{
 const j=read("services/clinical-core/src/main/java/org/medicuria/imaging/ImagingJdbc.java"),p=read("apps/web/components/imaging-drawn/ImagingDrawnPages.tsx"),c=read("contracts/openapi/medicuria-m12-imaging-v1.json");
 assert.match(j,/case "dose-log"->"performedBy";case "repeat-reject"->"recordedBy";case "staff-badges"->"wearerId";case "audit-trail"->"actorId"/);
 assert.match(j,/putNames\(c,items,"draftedBy"\)/);assert.match(j,/putNames\(c,alerts,"recipientId"\)/);
 for(const n of ["performedName","recordedName","wearerName","actorName","draftedName"]){assert.match(p,new RegExp("\\."+n+"\\|\\|staffName\\("),n);assert.ok(c.includes(n),n);}
 assert.match(read("deploy/synthetic/init/job-clinicians.sh"),/\njobradiographer\|RADIOGRAPHER\njobradiologist\|RADIOLOGIST\n/);
});
test("a call that reached the ordering doctor can be recorded without the staff list",()=>{
 const f=read("apps/web/components/imaging-drawn/ImagingDrawnForms.tsx");
 assert.match(f,/if\(!reached\)setReached\(doctor\)/);assert.match(f,/doctor&&<option value=\{doctor\}>/);
});
