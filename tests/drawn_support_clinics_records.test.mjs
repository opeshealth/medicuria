// Structure of the generated registers of drawings 18 and 21 (apps/web/components/support-clinics/spec-18.ts, apps/web/components/records/spec-21.ts):
// every state, step and menu entry refers to something that exists, and the counts match the integrator checklists.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {SPEC_18} from "../apps/web/components/support-clinics/spec-18.ts";
import {SPEC_21} from "../apps/web/components/records/spec-21.ts";

for(const [name,spec,roles,registers] of [["18",SPEC_18,8,31],["21",SPEC_21,6,14]]){
 test("drawing "+name+": roles, registers, states and steps are consistent",()=>{
  assert.equal(spec.people.length,roles);
  assert.equal(Object.keys(spec.screens).length,registers);
  const states=new Set(Object.keys(spec.st));
  for(const [id,s] of Object.entries(spec.screens)){
   assert.ok(s.f.length>0,id+" has fields");
   assert.ok(states.has(s.start),id+" start state");
   const ids=new Set();
   for(const a of s.acts){
    assert.ok(!ids.has(a.id),id+" duplicate step "+a.id);ids.add(a.id);
    for(const f of a.from)assert.ok(states.has(f),id+"/"+a.id+" from "+f);
    if(a.to)assert.ok(states.has(a.to),id+"/"+a.id+" to "+a.to);
   }
   for(const f of s.f)if(f.type==="select")assert.ok(f.opts.length>0,id+"/"+f.k+" options");
  }
  for(const p of spec.people)for(const m of p.menu)assert.ok(spec.screens[m],p.id+" menu entry "+m);
 });
}
const built=spec=>{const out=new Set(["Correct details","Attach a file"]);for(const s of Object.values(spec.screens)){if(s.create)out.add(s.create.en);for(const a of s.acts)out.add(a.en);}return out;};
test("drawing 18: every form of the checklist is built",()=>{
 const forms=["Add a patient","Update fasting","New diet order","Check restrictions and allergies","Plan a meal","Close the list at cut-off","Discharged: close","Correct details","Attach a file","Confirm delivered","Enrol a patient","Report a fault","Register equipment","Mark unsafe","Commission","Record tests","Write a record","Sign the record","Ask for return","Sign the assessment","Reject","Return to service","Run the report","Add a report","Add a figure","Enter paper register total","Raise a check","Ask for correction","New report","Send for approval","New version","Retire","Validate","Corrected"];
 assert.equal(forms.length,34);
 const have=built(SPEC_18);
 for(const f of forms)assert.ok(have.has(f),f);
});
test("drawing 21: every form of the checklist is built",()=>{
 const forms=["Report a duplicate","Same person: propose merge","Propose a merge","Approve the merge","New document","Print a copy","Different people","Correct details","Attach a file","Refuse","Discard","Release to patient","Sign","Ask to correct","Confirm the correction","Continue","Change dose or route","Stop","Verify","Correct a reading","Correct an entry","Countersign","Reject","Measure again","Add a slot","Stop bookings","Add to the list","Give a slot","Remove","New transfer","Send","New return","Accept into stock","Accept to quarantine"];
 assert.equal(forms.length,34);
 const have=built(SPEC_21);
 for(const f of forms)assert.ok(have.has(f),f);
});
test("the approved pathway is shown in one language, not as the stored pair",()=>{
 const src=readFileSync(new URL("../apps/web/components/support-clinics/connections-18.ts",import.meta.url),"utf8");
 assert.match(src,/\[lg\(x,"en"\),lg\(x,"fr"\)\] as const\)\),vals:\[\.\.\.pathwayPick\.keys\(\)\]/);
});
test("a clinic without an approved pathway says so when the enrolment form opens",()=>{
 const src=readFileSync(new URL("../apps/web/components/support-clinics/connections-18.ts",import.meta.url),"utf8");
 assert.match(src,/createAbout:\(_v,lang\)=>pathwayPick\.size\?null:/);
 assert.match(src,/pathwayPick\.clear\(\);[^\n]*\n\s*const \[staff,conf,me\]=await/,"another clinic's pathways are never offered after a failed reading");
});

test("enrolling in a specialty clinic proposes the signed-in clinician", () => {
 const src=readFileSync(new URL("../apps/web/components/support-clinics/connections-18.ts",import.meta.url),"utf8");
 assert.match(src,/usual\(fd\("clinician"[^\n]*staff\),me\)/);assert.match(src,/myChoice\(env\.signal\)/);
});
