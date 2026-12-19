// Parity fixes for 13-theatre.html and 16-blood-bank-mortuary.html (19 Dec 2026):
// blood donor/request decisions keep one command id per intent (a retry replays, never stale_version);
// the operation register pages through every operated case instead of the first 100.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");

test("blood register commands reuse one command id per intent",()=>{
 const s=read("apps/web/components/drawn-support/register/connect-blood.ts");
 assert.doesNotMatch(s,/randomUUID/);
 assert.match(s,/clientIntents\.id\(intent\)/);
 assert.match(s,/clientIntents\.settle\(intent,r\.status\)/);
 for(const route of ['"donors"','"donor-step/"','"request-decision/"'])assert.ok(s.includes("sendOnce("+route),route);
});

test("operation register reads every operated case page by page",()=>{
 const d=read("apps/web/components/surgery-and-theatre/theatre-data.ts");
 assert.match(d,/export async function getAllCases/);
 assert.match(d,/limit=100&offset=\$\{page\*100\}/);
 const r=read("apps/web/components/surgery-and-theatre/TheatreRegisters.tsx");
 assert.match(r,/getAllCases\(\["IN_PROCEDURE","RECOVERY","COMPLETED"\]/);
 assert.match(r,/\(operated\?\?cases\)\.filter/);
 const api=read("services/operations-core/src/main/java/org/medicuria/operations/M14Api.java");
 assert.match(api,/int offset/);
 const svc=read("services/operations-core/src/main/java/org/medicuria/operations/M14Service.java");
 assert.match(svc,/LIMIT \? OFFSET \?/);
 assert.match(svc,/invalid_offset/);
});

test("intent ids: same intent same id until settled",async()=>{
 const {intentIds}=await import("../apps/web/lib/uuid.ts").catch(()=>({}));
 if(!intentIds)return; // .ts import needs type stripping (Node 22.6+); the static checks above still run
 let n=0;const ids=intentIds(()=>"id"+(++n));
 assert.equal(ids.id("a"),ids.id("a"));
 ids.settle("a",502);assert.equal(ids.id("a"),"id1");
 ids.settle("a",409);assert.equal(ids.id("a"),"id2");
});

test("register paging, M15 settings rows, donor corrections and blood notifications are wired",()=>{
 const proxy=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");
 assert.match(proxy,/M14 register paging begin/);
 assert.match(proxy,/keys:\["state","from","to","offset"\]/);
 assert.match(read("apps/web/components/surgery-and-theatre/TheatreRegisters.tsx"),/useCssdPaged<\{items:Implant\[\]\}>\("registers\/implants"\)/);
 const svc=read("services/operations-core/src/main/java/org/medicuria/operations/M14CaseRecordsService.java");
 assert.equal((svc.match(/LIMIT \? OFFSET \?/g)??[]).length,2);
 const fs=read("services/operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java");
 for(const k of ["blood_expiry_warning_days","blood_reservation_hold_hours","blood_screening_tests_required"]){
  assert.ok(fs.includes('"'+k+'"'),k);
  assert.ok(read("registers/facility-settings.d/blood-bank-rules.json").includes('"'+k+'"'),k);
 }
 const store=read("services/operations-core/src/main/java/org/medicuria/operations/blood/BloodStore.java");
 assert.match(store,/blood_screening_tests_required/);assert.match(store,/holdUntil|holdHours/);assert.match(store,/warnDays/);
 const pages=read("apps/web/components/drawn-support/register/RegisterPages.tsx");
 assert.match(pages,/warn:"blood_expiry_warning_days",res:"blood_reservation_hold_hours",tests:"blood_screening_tests_required"/);
 assert.match(pages,/"setting\/"\+st\.key/);
 const mig=read("services/operations-core/db/migration/V780__m15_blood_donor_corrections.sql");
 assert.match(mig,/FORCE ROW LEVEL SECURITY/);assert.match(mig,/blood_donor_corrections_append_only/);
 assert.match(read("apps/web/lib/blood-bank/proxy-policy.ts"),/donor-correction\//);
 assert.match(read("apps/web/components/drawn-support/register/connect-blood.ts"),/sendOnce\("donor-correction\/"/);
 assert.match(read("apps/web/app/workforce/blood-bank/[screen]/page.tsx"),/"notifications"\]/);
 assert.match(read("apps/web/lib/app-shell/role-nav.json"),/"href": "\/workforce\/blood-bank\/notifications"/);
});

test("theatre consent, drawn settings rows and drawn words are wired",()=>{
 assert.match(read("services/operations-core/src/main/java/org/medicuria/operations/M14Api.java"),/cases\/\{id\}\/consent/);
 assert.match(read("services/operations-core/db/migration/V781__m14_record_consent.sql"),/GRANT INSERT ON medicuria_operations\.m14_consent_proofs/);
 const fs=read("services/operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java");
 for(const k of ["theatre_list_start_minutes","cssd_set_max_pieces","m14_consent_valid_days"])assert.ok(fs.includes('"'+k+'"'),k);
 assert.match(read("services/operations-core/src/main/java/org/medicuria/operations/M14CssdService.java"),/cssd_set_max_pieces/);
 const panel=read("apps/web/components/surgery-and-theatre/M14ConfigPanel.tsx");
 assert.match(panel,/theatre_list_start_minutes/);assert.match(panel,/w\("Add a room"\)/);
 const wf=read("apps/web/lib/surgery-and-theatre/theatre-workflow.ts");
 for(const s of ['requestHandover:"Send handover"','completeHandover:"Accept the patient"','before:"Count before incision"','after:"Closing count"','requestHandover:"Transmettre"'])assert.ok(wf.includes(s),s);
 assert.match(read("apps/web/components/surgery-and-theatre/M14Workbench.tsx"),/"\/consent"/);
});
