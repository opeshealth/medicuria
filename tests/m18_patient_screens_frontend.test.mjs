/**
 * The patient's own portal pages: they need the patient's session, reach only the patient's own routes and never a staff one, and ask
 * before cancelling.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";

test("M18 patient route fails closed without a configured P03 session cookie and checks origin, csrf header, idempotency",()=>{
 const p=read(root+"app/api/patient-portal/patient/[...segments]/route.ts");
 for(const x of ["patientCookieName()","patient_identity_unverified","sameOrigin","x-requested-with","Idempotency-Key",
   'redirect:"error"',"Cache-Control","MEDICURIA_PORTAL_API_ORIGIN","/api/v1/portal/me/"])assert.ok(p.includes(x),x);
 assert.ok(!p.includes("OPS_COOKIE"),"patients must not reuse the staff session cookie");
});

test("M18 patient policy exposes only /me patient routes and never staff, evaluate or config routes",()=>{
 const s=read(root+"lib/patient-portal/patient-policy.ts");
 for(const x of ["check-in","cancel","bills\\/pay","preferences","corrections","record\\/open"])assert.ok(s.includes(x),x);
 for(const bad of ["decide","reply","evaluate","accounts","proxy-grants","releases"])assert.ok(!s.includes(bad),bad);
 assert.ok(s.includes("MEDICURIA_PATIENT_SESSION_COOKIE"));
});

test("M18 patient policy behaviour",async()=>{
 const {stripTypeScriptTypes}=await import("node:module");
 // compile-free evaluation: Node strips the type annotations, then each export becomes a property of the exports object
 const js=stripTypeScriptTypes(read(root+"lib/patient-portal/patient-policy.ts"))
  .replace(/^export function (\w+)/gm,"exports.$1=function $1")
  .replace(/^export const (\w+)/gm,"exports.$1")
  .replace(/^export /gm,"");
 const exportsObj={};
 new Function("exports","process",js)(exportsObj,{env:{MEDICURIA_PATIENT_SESSION_COOKIE:"p03_session"}});
 const id="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
 assert.ok(exportsObj.isAllowed("GET","home"));
 assert.ok(exportsObj.isAllowed("POST","appointments/"+id+"/check-in"));
 assert.ok(!exportsObj.isAllowed("POST","appointments/"+id+"/decide"));
 assert.ok(!exportsObj.isAllowed("GET","config"));
 assert.ok(!exportsObj.isAllowed("POST","home"));
 assert.equal(exportsObj.safeQuery(new URLSearchParams("subject="+id)).get("subject"),id);
 assert.equal(exportsObj.safeQuery(new URLSearchParams("subject=nope")),null);
 assert.equal(exportsObj.safeQuery(new URLSearchParams("other=1")),null);
 assert.equal(exportsObj.patientCookieName(),"p03_session");
 assert.ok(exportsObj.sameOrigin("https://a.test","a.test"));
 assert.ok(!exportsObj.sameOrigin("https://evil.test","a.test"));
 assert.ok(!exportsObj.sameOrigin(null,"a.test"));
 const f="11111111-2222-4333-8444-555555555555";
 assert.ok(exportsObj.threadFileUpload("threads/"+id+"/files"));
 assert.ok(!exportsObj.threadFileUpload("threads/"+id+"/files/"+f));
 assert.ok(!exportsObj.threadFileUpload("threads/nope/files"));
 assert.ok(exportsObj.threadFileDownload("threads/"+id+"/files/"+f));
 assert.ok(!exportsObj.threadFileDownload("threads/"+id+"/files"));
});

test("M18 patient screens S01-S06,S08,S09 are bilingual, have all states, confirm cancellation, no mock data",()=>{
 const ui=read(root+"components/patient-portal/PatientPortal.tsx");
 const i18n=read(root+"lib/patient-portal/patient-i18n.ts");
 for(const x of ["en:{","fr:{","emergency","signin","forbidden","unavailable","external","offline","empty"])assert.ok(i18n.includes(x),x);
 for(const x of ["function S01","function S02","function S03","function S04","function S05","function S06","function S08","function S09",
   "ConfirmDialog","StateView",'role="alert"','role="status"',"lang={lang}","aria-current","actingBanner"])assert.ok(ui.includes(x),x);
 for(const bad of ["mockData","fakePatient","setInterval","localStorage","sessionStorage","Math.random"])assert.ok(!ui.includes(bad),bad);
 for(const route of ['"home"','"record"',"record/open","appointments/slots","check-in","bills/pay",'"preferences"','"corrections"','"threads"'])
  assert.ok(ui.includes(route),route);
});

test("M18-S05 reply is addressed from the loaded conversation and names its care team",()=>{
 const ui=read(root+"components/patient-portal/PatientPortal.tsx"),i18n=read(root+"lib/patient-portal/patient-i18n.ts");
 assert.ok(ui.includes('"threads/"+detail.data!.id+"/messages",{teamCode:detail.data!.teamCode,'));
 assert.ok(!ui.includes('"threads/"+sel+"/messages"'));
 assert.ok(ui.includes('f.code==="thread_team_mismatch"?t.teamMismatch'));
 assert.equal(i18n.match(/teamMismatch:"/g).length,2);
});
