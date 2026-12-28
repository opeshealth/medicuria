// Medicines and money, repairs of 23 December 2026: what the source must keep saying. The database side is tested in the PostgreSQL tests of each service.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {handOffReason} from "../apps/web/lib/service-links.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const ops="services/operations-core/src/main/java/org/medicuria/operations/",M="services/clinical-core/db/migration/";
const V1394=M+"V1394__m11_m12_who_pays_later_merged_records.sql",V1395=M+"V1395__m03_emergency_ends_with_the_visit.sql",V1388=M+"V1388__m11_m12_who_pays_later_triage_mark_and_newborn.sql";
const PERSON="ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p))))";
/** The text of one function in a migration. */
const body=(sql,name,tag)=>{const from=sql.indexOf("FUNCTION "+name+"(");assert.ok(from>0,name);return sql.slice(from,sql.indexOf("$"+tag+"$;",from));};

test("who pays later reads every record of the person, after both files",()=>{
 const last=body(read(V1395),"patient_in_emergency","emergency"),before=body(read(V1394),"patient_in_emergency","emergency"),pays=body(read(V1394),"patient_pays_later","later");
 for(const f of [last,before,pays]){assert.ok(f.includes("patient_id = "+PERSON));assert.doesNotMatch(f,/patient_id = p\b/);}
 assert.match(last,/emergencyEndsAfterFinishHours/);
 assert.ok(!read(V1395).includes("FUNCTION patient_pays_later("),"the bed and the newborn stay as V1394 wrote them");
 const grants=read("services/operations-core/db/source-authority/clinical__m19_capture.sql");
 assert.match(grants,/merged_into_patient_id\) ON patient_master_index/);
 assert.match(grants,/patient_chart_records/);
});
test("taking them back works in the order 1395, then 1394",()=>{
 assert.match(read(V1395),/Rollback: restore patient_in_emergency from V1394/);
 assert.match(read(V1394),/Rollback: restore both functions from V1388/);
 // the same name and arguments in all three, so that restoring one replaces the function and never adds a second
 const head=p=>read(p).match(/CREATE OR REPLACE FUNCTION patient_in_emergency\([^)]*\) RETURNS boolean/)[0];
 assert.equal(head(V1395),head(V1394));assert.equal(head(V1394),head(V1388));
 assert.match(read(V1388),/CREATE OR REPLACE FUNCTION patient_pays_later\(/);
});
test("the storekeeper stops the use of a batch; ending it and correcting the stock stay with others",()=>{
 const s=read(ops+"StockOfficeService.java"),f=read(ops+"StockOfficeFormsService.java");
 for(const m of ["startRecall","startQuarantine","startExcursion"])assert.match(s,new RegExp(m+"\\([^{]*\\{\\s+requireHold\\(a\\);"),m);
 assert.match(s,/closeRecall\([^{]*\{\s+a\.require\("m22:adjust"\)/);
 assert.match(f,/HOLDS = Set\.of\("QUARANTINE", "BATCH_RECALL"\)/);
 assert.match(f,/case "QUARANTINE" -> office\.startQuarantine/);
});
test("a reload after a save never brings back an order the person has left",()=>{
 const w=read("apps/web/components/medication/MedicationWorkbench.tsx");
 assert.match(w,/if\(after&&chosen\.current!==id\)return;/);
 assert.match(w,/chooseOrder=\(id:string\)=>\{detailAsked\.current=id;chosen\.current=id;/);
 for(const v of ["detail","tx","d"])assert.ok(!w.includes("loadDetail("+v+".orderId)"),v);
});
test("the doctor reads that the pharmacy refused a prescription, and why",()=>{
 const d=read("apps/web/components/pharmacy/DoctorPharmacyQuestions.tsx");
 assert.match(d,/\/delivery"/);assert.match(d,/data-pharmacy-refused/);assert.match(d,/handOffReason\(refused\.reason,lang\)/);
 assert.match(read("apps/web/lib/pharmacy/proxy-policy.ts"),/care\|delivery\)\$/);
 assert.match(handOffReason("NO_DISPENSE_QUANTITY","en"),/how much to give/);
 assert.match(handOffReason("NO_DISPENSE_QUANTITY","fr"),/quantité/);
});
test("the price list names the services without a price, and proposes none",()=>{
 assert.match(read("apps/web/components/billing-and-cashier/cx/PriceListPage.tsx"),/<WithoutPrice tick=\{tick\} onlyGaps\/>/);
});
test("the insurance registers give a time with its zone",()=>{
 const s=read("services/insurance-core/src/main/java/org/medicuria/insurance/InsuranceRegisterStore.java");
 assert.match(s,/toInstant\(\)\.toString\(\)/);assert.doesNotMatch(s,/String\.valueOf\(r\.get\("(created|updated)_at"\)\)/);
});
test("the older prescription form asks for the quantity and its unit, as the consultation form does",()=>{
 const w=read("apps/web/components/medication/MedicationWorkbench.tsx");
 assert.match(w,/if\(!dose\|\|!dispense\|\|duration===undefined\|\|weight===undefined\)return null;/);
 assert.match(w,/if\(!editor\.dispense\.trim\(\)\)return setError\(t\("needsQuantity"\)\);/);
 assert.doesNotMatch(w,/withoutPharmacy/,"no second press saves it without a quantity");
 assert.match(w,/<Field id="e-q" lang=\{lang\} required /);assert.match(w,/id="e-q2" lang=\{lang\} required /);
 assert.equal(read("apps/web/components/medication/medication-i18n.ts").match(/needsQuantity:/g)?.length,2,"English and French");
});
