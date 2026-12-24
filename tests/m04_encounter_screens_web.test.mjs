/**
 * The visit screens: they open on the handed-over patient, say why a button is off, and never put a patient in an address.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as beds from "../apps/web/lib/beds/proxy-policy.ts";
import {validateLongitudinalSource} from "../apps/web/lib/longitudinal-cell.mjs";
const read=p=>readFileSync(p,"utf8");
const ID="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const dir="apps/web/components/encounters/";
const worklist=read(dir+"EncounterWorklist.tsx"),commands=read(dir+"EncounterCommands.tsx"),ward=read("apps/web/components/beds/WardAdminPanel.tsx"),context=read(dir+"encounter-context.ts");
const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");

test("worklist BFF route: read only, no browser query, canonical paging id",()=>{
 assert.ok(beds.policy("GET","encounter-worklist"));
 assert.ok(beds.policy("GET","encounter-worklist/"+ID));
 assert.ok(!beds.policy("POST","encounter-worklist"));
 assert.ok(!beds.policy("GET","encounter-worklist/not-a-uuid"));
 assert.equal(beds.upstreamRoute("encounter-worklist"),"/api/v1/clinical/encounters/worklist");
 assert.equal(beds.upstreamRoute("encounter-worklist/"+ID),"/api/v1/clinical/encounters/worklist?after="+ID);
 assert.equal(beds.upstreamRoute("encounter-worklist/not-a-uuid"),null);
 assert.equal(beds.scopedQuery("GET",new URLSearchParams("stage=ACTIVE")),null);
});

test("screens mount on the canonical M04 routes",()=>{
 for(const m of ['screenId==="M04-S01"',"<EncounterWorklist/>",'screenId==="M04-S03"',"<AdmissionWorkbench/>",'screenId==="M04-S02"',"<EncounterOverview/>","<WardAdminPanel"]){
  assert.ok((page+read("apps/web/components/beds/BedBoard.tsx")).includes(m),m);
 }
});

test("the consultation workspace opens on the handed-over patient, with one shared picker and the patient banner",()=>{
 const overview=read(dir+"EncounterOverview.tsx"),bar=read(dir+"PatientContext.tsx");
 // one picker and one banner for every clinical screen; the hand-over is read once and never from storage
 assert.ok(overview.includes("<PatientContextBar")&&overview.includes("takeHandedPatient()")&&overview.includes("<ConsultationOverview"));
 assert.ok(bar.includes("<PatientBanner")&&bar.includes("<PatientPicker")&&bar.includes("<EncounterPicker")&&bar.includes("takeActivePatient()"));
 // the shared patient context still reads the existing one-use hand-overs
 const shared=read("apps/web/lib/patient-context/active-patient.ts");
 assert.ok(shared.includes("takeEncounterContext(now)")&&shared.includes("takePatientHandoff(now)"));
 for(const bad of ["localStorage","sessionStorage","useSearchParams"])assert.ok(!bar.includes(bad)&&!overview.includes(bad),bad);
 // arrival and start stay available for a visit that has not begun; no second picker is rendered for them
 assert.ok(overview.includes('<EncounterStatePanel embedded initialContext={visit}'));
 // each state has its own message and a failed read offers a retry
 for(const kind of ['kind="loading"','kind="login"','kind="denied"','kind="unavailable"'])assert.ok(overview.includes(kind),kind);
 assert.ok(!overview.includes("LongitudinalReadWorkspace")&&!overview.includes("WorkspaceHomeLink"));
 assert.ok(page.includes('<EncounterOverview screen="M05-S01"/>'));
});

test("EN/FR, live regions and role-denied states on each screen",()=>{
 for(const [name,src] of [["worklist",worklist],["commands",commands],["ward",ward]]){
  for(const m of ["en:{","fr:{",'aria-live="polite"','role="status"'])assert.ok(src.includes(m),name+" "+m);
  assert.ok(/signin/.test(src)&&/denied|forbidden/.test(src),name+" denied states");
 }
 assert.ok(worklist.includes('role="alert"'));
});

test("actions are disabled with a stated reason when a prerequisite is missing",()=>{
 for(const m of ["needLoad","needPlanned","needActive","needReason","needBed","aria-describedby"])assert.ok(commands.includes(m),m);
 for(const m of ["needWard","needCode","needStaff","aria-describedby"])assert.ok(ward.includes(m),m);
 assert.ok(worklist.includes("needPatient")&&worklist.includes('aria-describedby="wl-need"'));
});

test("writes go only through the existing BFF routes, with CSRF and no browser-supplied scope",()=>{
 assert.ok(worklist.includes('"/provision"')&&commands.includes('"encounter-commands"')&&commands.includes('"adt-commands"')&&ward.includes("/staff-grants"));
 for(const src of [worklist,commands,ward]){
  assert.ok(src.includes("csrfHeader()"));
  for(const bad of ["tenantId","facilityId","actorId","capabilities","X-Tenant","X-Facility","Authorization"])assert.ok(!src.includes(bad),bad);
 }
});

test("the chosen patient never reaches a URL or browser storage",()=>{
 for(const src of [worklist,commands,context]){
  for(const bad of ["localStorage","sessionStorage","useSearchParams","?patient="])assert.ok(!src.includes(bad),bad);
 }
});

test("no threshold or clinical term is added by these screens",()=>{
 for(const src of [worklist,commands,ward]){
  for(const bad of [/infection/i,/precaution/i,/diagnos/i,/medication/i,/\bdose\b/i,/allerg/i,/vital/i,/threshold/i])assert.ok(!bad.test(src),String(bad));
 }
});

test("summary at revision zero is valid only for a just-provisioned PLANNED encounter",()=>{
 const summary={encounterId:ID,revision:0,stage:"PLANNED",onLeave:false,notes:0,observations:0,auditHead:"a".repeat(64)};
 assert.equal(validateLongitudinalSource("summary",summary,{},{encounterId:ID}),true);
 assert.equal(validateLongitudinalSource("summary",{...summary,stage:"ACTIVE"},{},{encounterId:ID}),false);
});
