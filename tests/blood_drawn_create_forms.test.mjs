// Drawing 16 (blood bank): the nine drawn create forms besides donors are wired to the M15 service (V1260, 19 Dec 2026).
// The safety checks stay in the service: crossmatch and grouping are verified by a second person, issue re-checks compatibility
// and needs an independent receiver, administration needs two bedside checks. Records are add-only.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const conn=read("apps/web/components/drawn-support/register/connect-blood.ts");
const store=read("services/operations-core/src/main/java/org/medicuria/operations/blood/BloodStore.java");

test("every drawn blood register has a create form, and none says not connected",()=>{
 assert.doesNotMatch(conn,/reasonCreate/);
 const blocks=conn.split(/\nconst (\w+):Connector=/).slice(1);
 const names=[];for(let i=0;i<blocks.length;i+=2)if(/\n create:(?:async|giveOut,)/.test(blocks[i+1]))names.push(blocks[i]);
 for(const n of ["units","intake","compat","issue","verifyScreen","monitor","reactions","discards","donors","requests"])assert.ok(names.includes(n),n);
});

test("create forms call the existing service routes once per intent",()=>{
 for(const r of ['sendOnce("receive"','sendOnce("lab-results",{kind:"GROUPING"','sendOnce("lab-results",{kind:"CROSSMATCH"','sendOnce("requests"','sendOnce("action/"+u.unitId'])
  assert.ok(conn.includes(r),r);
 for(const a of ['"ISSUE"','"BEDSIDE_CHECK"','"ADMINISTER"','"RECORD_OBSERVATION"','"REPORT_REACTION"','"DISCARD"'])assert.ok(conn.includes('unitStep(u,'+a)||conn.includes(a),a);
 assert.doesNotMatch(conn,/randomUUID/);
});

test("nothing is guessed on the screen: exact patient reference, exact unit number, carrier on shift, same patient as the reservation",()=>{
 assert.match(conn,/patient_not_found_exactly/);
 // T46: the registry refuses unknown fields, so the record number goes through the one shared search, and only a single match counts.
 assert.match(conn,/await findPatients\(x\)/);assert.match(conn,/hits\.length===1\?hits\[0\]\.id:""/);
 assert.match(conn,/hits\.length===1/);
 assert.doesNotMatch(conn,/consentRecorded:true/);
 assert.match(conn,/unit_not_found/);
 assert.match(conn,/custody_receiver_not_on_shift/);
 assert.match(conn,/patient_does_not_match_reservation/);
 assert.match(conn,/"custody-receivers"/);
});

test("service keeps the blood safety checks for issue and administration",()=>{
 const issue=store.slice(store.indexOf("case ISSUE ->"),store.indexOf("case RETURN ->"));
 assert.match(issue,/custody_receiver_must_be_independent/);
 assert.match(issue,/requireLiveCompatibility\(reservation\)/);
 const adm=store.slice(store.indexOf("case ADMINISTER ->"),store.indexOf("case RECORD_OBSERVATION,"));
 assert.match(adm,/bedside_checks_incomplete/);
 assert.match(adm,/requireLiveCompatibility\(reservation\)/);
 assert.match(store,/crossmatch_evidence_required/);
});

test("V1260: intake defaults come from facility settings, the intended place is approved and immutable",()=>{
 assert.match(store,/blood_shelf_life_days_whole_blood/);
 assert.match(store,/if\(intakeStorage!=null\)approvedStorage\(a,intakeStorage\)/);
 assert.match(store,/"NOT_YET_GRADED"/);
 assert.match(store,/obsNote!=null&&action!=Action\.RECORD_OBSERVATION/);
 const fs=read("services/operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java");
 const reg=read("registers/facility-settings.d/blood-bank-rules.json");
 for(const k of ["whole_blood","red_cells","plasma","platelets"]){assert.ok(fs.includes('"blood_shelf_life_days_'+k+'"'),k);assert.ok(reg.includes('"blood_shelf_life_days_'+k+'"'),k);}
 const mig=readdirSync(new URL("../services/operations-core/db/migration/",import.meta.url)).find(f=>f.startsWith("V1260__"));
 assert.ok(mig);
 const sql=read("services/operations-core/db/migration/"+mig);
 assert.match(sql,/ADD COLUMN intake_storage_code/);
 assert.match(sql,/BEFORE UPDATE ON medicuria_operations\.blood_units/);
 assert.doesNotMatch(sql,/\bDELETE\b|DROP TABLE/);
});

test("contract is written for the unit routes",()=>{
 const c=read("contracts/openapi/medicuria-operations-m15-blood-units-v1.yaml");
 assert.match(c,/\/api\/v1\/operations\/M15\/units:/);
 assert.match(c,/\/api\/v1\/operations\/M15\/units\/\{id\}\/actions:/);
 assert.match(c,/intakeStorageCode/);
 assert.match(c,/NOT_YET_GRADED/);
});

test("V1261: transfusion consent is a setting enforced by Java and the database",()=>{
 const req=read("services/operations-core/src/main/java/org/medicuria/operations/blood/BloodRequestStore.java");
 assert.match(req,/transfusion_consent_required/);
 assert.match(req,/"blood_request_consent_required"/);
 const sql=read("services/operations-core/db/migration/V1261__m15_request_consent_required.sql");
 assert.match(sql,/CHECK \(consent_recorded OR NOT consent_required\)/);
});

test("mortuary record pages (16-S044..S047) open with the same state and fields as their row",()=>{
 const m=read("apps/web/components/drawn-support/register/connect-mortuary.ts");
 assert.doesNotMatch(m,/regRow\(await res\.json\(\) as Rec,"",\{\}\)/);
 for(const k of ["regMap","intakeMap","moveMap","releaseMap","handoverMap"])assert.ok(m.includes("one:oneWith("+k+")"),k);
});
