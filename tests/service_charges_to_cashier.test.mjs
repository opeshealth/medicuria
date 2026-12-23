// What a department did reaches the cashier, what it cancelled leaves the bill, and money that never came is owed again.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath} from "node:url";
import {overlappingServices} from "../apps/web/lib/billing-and-cashier/overlapping-services.ts";
import * as policy from "../apps/web/lib/billing-and-cashier/proxy-policy.ts";

const root=join(dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(join(root,p),"utf8");
const java=f=>read("services/operations-core/src/main/java/org/medicuria/operations/"+f);

test("two services that charge for the same thing are named when both are priced, never a retired one",()=>{
 const m=(source_kind,status="ACTIVE")=>({source_kind,status});
 assert.deepEqual(overlappingServices([m("BED"),m("BED_DAY","DRAFT"),m("LAB_TEST")]),[["BED","BED_DAY"]]);
 assert.deepEqual(overlappingServices([m("CONSULTATION"),m("TRIAGE_ARRIVAL","RETIRED"),m("DISPENSE")]),[]);
});
test("the hospital's choices ship so that work goes on, and are registered with the same default",()=>{
 const spec=java("FacilitySettings.java");const reg=JSON.parse(read("registers/facility-settings.d/m19-service-charges.json"));
 assert.deepEqual(Object.fromEntries(reg.map(s=>[s.key,s.default])),{cashier_collects_own_posted_charges:1,automatic_charges_go_to_cashier:1,medicine_charged_when_prepared:2,claim_refused_part_written_off:0,
  procedures_wait_for_payment:1,transfusions_wait_for_payment:1,trips_wait_for_payment:1,specialty_sessions_wait_for_payment:0});
 for(const s of reg)assert.match(spec,new RegExp('number\\("'+s.key+'","[^\\n]*\\n\\s+"[^\\n]*",'+s.default+',0,'+(s.key==="medicine_charged_when_prepared"?2:1)+'\\)'),s.key);
});
test("the kinds of service are the same in the database, the price list and the setup form",()=>{
 const sql=read("services/operations-core/db/migration/V1330__m19_cancelled_services_and_refund_corrections.sql"),web=read("apps/web/lib/billing-and-cashier/i18n.ts");
 for(const k of ["BIRTH","TRANSFUSION","AMBULANCE","MORTUARY"]){
  assert.ok(sql.includes("'"+k+"'"),k);assert.ok(java("billing/PriceListSql.java").includes('"'+k+'"'),k);assert.equal(web.split('"opt.'+k+'"').length,3,k+" in both languages");}
});
test("the browser reaches the new steps and nothing meant for the insurance service",()=>{
 const id="11111111-1111-4111-8111-111111111111";
 assert.ok(policy.isAllowed("GET","worklists/cancelled-services"));assert.ok(policy.isAllowed("POST",`payments/${id}/not-received`));assert.ok(policy.isAllowed("POST",`deposits/${id}/not-received`));
 assert.ok(!policy.isAllowed("POST",`ledger/claims/${id}/shares`));
});
