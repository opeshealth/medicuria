// Owner, 28 December 2026: medicines for admitted patients come from the stock of the department, not from the pharmacy;
// the pharmacy deals only with patients who are not admitted. This is a hospital rule, on by default: a dose given lowers the stock of the department
// by itself (tests/department_stock_dose_use.test.mjs).
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const KEY="medication.ward_orders_from_department_stock";

test("the rule is a setting of the hospital, on by default, in the enum, the database catalogue and the settings register",()=>{
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/workflowrules/WorkflowRule.java"),/MEDICATION_WARD_ORDERS_FROM_DEPARTMENT_STOCK\("medication\.ward_orders_from_department_stock",true\)/);
 const sql=read("services/clinical-core/db/migration/V1640__m08_ward_orders_from_department_stock.sql");
 assert.match(sql,/VALUES \('medication\.ward_orders_from_department_stock', true, 100000\)/);
 const entry=JSON.parse(read("registers/facility-settings.d/ward-medicines-from-department-stock.json"))[0];
 assert.equal(entry.key,"workflowRules."+KEY);assert.equal(entry.default,true);assert.equal(entry.web.write.fixed.key,KEY);
 for(const k of ["labelEn","labelFr","helpEn","helpFr"])assert.ok(entry[k].length>20,k);
 assert.ok(read("apps/web/lib/facility-configuration/rule-names.json").includes(KEY),"python tools/build_facility_settings.py was run");
});

test("the database stamps the source on the order and never lets it change; only a ward order comes from department stock",()=>{
 const sql=read("services/clinical-core/db/migration/V1640__m08_ward_orders_from_department_stock.sql");
 assert.match(sql,/BEFORE INSERT ON medication_orders FOR EACH ROW EXECUTE FUNCTION medication_order_supply_source_stamp\(\)/);
 assert.match(sql,/IF NEW\.category = 'INPATIENT' THEN\n\s+IF clinical_workflow_rule_on\(NEW\.tenant_id, NEW\.facility_id, 'medication\.ward_orders_from_department_stock'\)/);
 assert.match(sql,/supply_source = 'DEPARTMENT_STOCK' AND category IS NOT DISTINCT FROM 'INPATIENT'/,"a take-home (DISCHARGE) or outpatient order can never be marked");
 assert.match(sql,/the supply source of an order is immutable/);
 const undo=read("services/clinical-core/db/undo/U1640__m08_ward_orders_from_department_stock.sql");
 assert.match(undo,/supply_source = 'DEPARTMENT_STOCK'[\s\S]+RAISE EXCEPTION/,"the undo stops when an order would be lost to the pharmacy");
});

test("the order event says who supplies it and the pharmacy feed leaves a department order out before anything is sent",()=>{
 const jdbc=read("services/clinical-core/src/main/java/org/medicuria/medication/MedicationJdbc.java");
 assert.match(jdbc,/String supply=org\.medicuria\.medication\.api\.OrderSupply\.of\(c,a\.tenantId\(\),order,version\);/,"one answer for the feed, the round and the dose");
 assert.match(jdbc,/"medication\.order\.changed",command,map\([^\n]*"supplySource",supply\)/);
 const relay=read("services/pharmacy-core/src/main/java/org/medicuria/pharmacy/FeedRelay.java");
 assert.match(relay,/"DEPARTMENT_STOCK"\.equals\(orderEvent\.path\("supplySource"\)/);
 assert.match(relay,/malformed\?"BLOCKED":ward\?"SKIPPED":"PENDING"/);
 // The relay reads only the event it already may read: no new column of the clinical database, so no new grant is needed for the feed to keep running.
 const grants=relay.slice(relay.indexOf("sourceAuthoritySql"));
 assert.ok(!grants.includes("supply_source")&&!grants.includes("category"));
});

test("the nurse's round does not wait for the pharmacy for such an order",()=>{
 const reads=read("services/clinical-core/src/main/java/org/medicuria/medication/api/DoseRoundOrderReads.java");
 assert.ok(reads.includes('+","+OrderSupply.FROM_DEPARTMENT'),"the ninth column is the same answer the order event gives");
 assert.match(reads,/r\.getBoolean\(8\)\?HANDED_OVER:r\.getBoolean\(7\)\?RELEASED:r\.getBoolean\(9\)\?DEPARTMENT_STOCK:AWAITING/);
 const contract=JSON.stringify(JSON.parse(read("contracts/openapi/medicuria-m09-medication-administration-v1.json")));
 assert.ok(contract.includes('"enum":["AWAITING","RELEASED","HANDED_OVER","DEPARTMENT_STOCK",null]'));
 const round=read("apps/web/components/nursing/NurseMedicationRound.tsx");
 assert.match(round,/pharmacyState\?:"AWAITING"\|"RELEASED"\|"HANDED_OVER"\|"DEPARTMENT_STOCK"\|null/);
 assert.match(round,/const phOf=\(d:OnRound\)=>d\.pharmacyState==="AWAITING";/,"only AWAITING shows Awaiting pharmacy and the pharmacy's ward-stock step");
});
