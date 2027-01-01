// Owner, 28 December 2026: the stock of a department goes down by itself as its medicines are administered. A dose given on a ward for an order the
// department supplies writes one USED line in the stock book of that department, never refused, once; a correction of the dose writes the opposite line.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const OPS="services/operations-core/src/main/java/org/medicuria/operations/",CLIN="services/clinical-core/src/main/java/org/medicuria/";

test("PostgreSQL writes one line per dose, never refuses it, and marks the article to count when the book was short",()=>{
 const sql=read("services/operations-core/db/migration/V1851__m22_department_stock_dose_use.sql");
 assert.match(sql,/CREATE UNIQUE INDEX department_stock_movements_dose_once[^\n]+\(cell_id,\s*facility_id,\s*dose_ref,\s*dose_seq\)[^\n]*WHERE dose_ref IS NOT NULL/);
 assert.match(sql,/'CORRECTED'/);assert.match(sql,/department_stock_dose_below_zero/);assert.match(sql,/short_by/);assert.match(sql,/to_count/);
 assert.match(sql,/reorder_level/);assert.match(sql,/dose_per_unit/);assert.match(sql,/every_department_requests_medicines/);
 assert.ok(!/DROP TABLE|DELETE FROM|TRUNCATE/.test(sql),"no stored line is lost");
 const undo=read("services/operations-core/db/undo/U1851__m22_department_stock_dose_use.sql");
 assert.match(undo,/RAISE EXCEPTION/,"the undo stops while a dose line, a figure below zero or a level exists");
 assert.ok(!read("services/operations-core/db/migration/V1850__m22_department_stock_book.sql").includes("dose_ref"),"V1850 stays as it was");
});

test("the stores take a dose only from the clinical service, find the department of the ward and the article, and audit it",()=>{
 const api=read(OPS+"DepartmentStockApi.java"),s=read(OPS+"DepartmentStockService.java");
 assert.match(api,/DOSE_RIGHT\s*=\s*"m22:dose_use"/);assert.match(api,/@PostMapping\("\/doses"\)/);assert.match(api,/@PostMapping\("\/\{unitCode\}\/article-settings"\)/);
 assert.match(api,/requireAuthoritativeGrant/);
 for(const word of ["WRITTEN","DUPLICATE","NOT_OURS","UNCHANGED","WARD_NOT_KNOWN","DEPARTMENT_STOCK_DOSE","DEPARTMENT_STOCK_ARTICLE_SET","STOCK_UNIT_FROM_WARD","ENTERED_IN_ERROR","AMEND"])assert.ok(s.includes('"'+word+'"'),word);
 assert.match(s,/SETTING_WARD_UNITS\s*=\s*"ward_stock_units"/);
 const settings=read(OPS+"FacilitySettings.java");
 for(const key of ["every_department_requests_medicines","department_stock_dose_below_zero","ward_stock_units"])assert.ok(settings.includes('"'+key+'"'),key);
 assert.match(read(OPS+"MedicineRequestService.java"),/static boolean mayRequest\(/);
});

test("the clinical service says what the stores need in the event of a dose, and sends only the doses the department supplies",()=>{
 const jdbc=read(CLIN+"doseadministration/DoseAdministrationJdbc.java");
 for(const f of ["supplySource","actorId","patientNumber","wardCode","wardName","medicineCode","medicineName","doseValue","doseUnit","encounterId","suppliedBy"])assert.ok(jdbc.includes('"'+f+'"'),f);
 const relay=read(CLIN+"doseadministration/DoseStockRelay.java");
 assert.match(relay,/PREFIX="MEDICURIA_M09_STOCK_"/);assert.match(relay,/PERMISSIONS=Set\.of\("m22:dose_use"\)/);
 assert.match(relay,/PATH="\/api\/v1\/operations\/M22\/stores\/department-stock\/doses"/);
 assert.match(relay,/if\(!OrderSupply\.DEPARTMENT_STOCK\.equals\(p\.get\("supplySource"\)\)\|\|"FAMILY"\.equals\(p\.get\("suppliedBy"\)\)\)return null;/);
 assert.match(relay,/stores\.command\([^\n]+PATH,e\.eventId\(\),body\)/,"the event id is the Idempotency-Key");
 assert.match(relay,/throw new ClinicalOutboxDispatcher\.Unavailable\("OPERATIONS_UNAVAILABLE"\)/,"an outage keeps the dose waiting, it is never dropped");
 for(const root of ["production/ProductionCompositionRoot.java","testdeployment/SyntheticTestCompositionRoot.java"])assert.ok(read(CLIN+root).includes("DoseStockRelay."),root);
 // No reader of another service's database: the hand-off is the event and the stores' own API.
 assert.ok(!relay.includes("jdbc:")&&!relay.includes("DriverManager"));
});

test("a controlled medicine stays with the pharmacy unless the hospital keeps it on the ward; the bedside witness is not touched",()=>{
 assert.match(read(CLIN+"workflowrules/WorkflowRule.java"),/MEDICATION_WARD_CONTROLLED_FROM_DEPARTMENT_STOCK\("medication\.ward_controlled_from_department_stock",false\)/);
 const sql=read("services/clinical-core/db/migration/V1641__m08_ward_controlled_medicines_supply.sql");
 assert.match(sql,/VALUES \('medication\.ward_controlled_from_department_stock', false, 100000\)/);
 assert.match(sql,/controlled_from_department_stock/);assert.ok(!/witness[^\n]*DROP|DROP[^\n]*witness/i.test(sql));
 const supply=read(CLIN+"medication/api/OrderSupply.java");
 assert.match(supply,/COALESCE\(o\.controlled_from_department_stock,false\)/);assert.match(supply,/medication_name_is_controlled\(v\.medication_display\)/);
 const entries=JSON.parse(read("registers/facility-settings.d/ward-medicines-from-department-stock.json"));
 const e=entries.find(x=>x.key==="workflowRules.medication.ward_controlled_from_department_stock");
 assert.ok(e);assert.equal(e.default,false);assert.equal(e.web.write.fixed.key,"medication.ward_controlled_from_department_stock");
});

test("the three choices of the stores are settings of the hospital with English and French words",()=>{
 const entries=JSON.parse(read("registers/facility-settings.d/department-stock.json"));
 assert.deepEqual(entries.map(e=>e.key),["every_department_requests_medicines","department_stock_dose_below_zero","ward_stock_units"]);
 for(const e of entries){assert.equal(e.module,"M22");for(const k of ["labelEn","labelFr","helpEn","helpFr","basis"])assert.ok(e[k].length>20,e.key+" "+k);assert.notEqual(e.labelEn,e.labelFr);}
 assert.equal(entries[0].default,1);assert.equal(entries[1].default,1);assert.equal(entries[2].default,"");
});

test("the installed stack gives the clinical service its identity for the stores, and says so when it is missing",()=>{
 const links=read("deploy/synthetic/init/round3-links.sh");
 assert.ok(links.includes("medicuria-synthetic-m09-stock"));assert.ok(links.includes("m22:dose_use"));assert.ok(links.includes("MEDICURIA_M09_STOCK_SERVICE_ACTOR_ID"));
 assert.ok(read("deploy/synthetic/compose.e2e.yaml").includes("MEDICURIA_M09_STOCK_ORIGIN"));
 assert.match(read("deploy/synthetic/check-links.sh"),/clinical-core\|MEDICURIA_M09_STOCK_\\\* is\|/);
 assert.ok(read("deploy/production/CLINICAL_OPTIONAL_CONNECTIONS.md").includes("MEDICURIA_M09_STOCK_ORIGIN"));
});

test("the page shows the dose lines with patient and nurse, the articles to count and the levels of the head; medicines are chosen in the hospital's list",async()=>{
 const {DEPARTMENT_STOCK_TEXT:T}=await import("../apps/web/lib/stock-requests/department-stock-text.ts");
 for(const lang of ["en","fr"]){
  const w=T[lang];
  assert.ok(w.dose("P-1","W1").includes("P-1")&&w.dose("P-1","W1").includes("W1"));assert.ok(!w.dose(null,null).includes("null"));
  assert.ok(w.doseCorrected("P-1").includes("P-1"));assert.ok(w.missing(2,"tablet").includes("2 tablet"));
  assert.ok(w.toCountNote(1).startsWith("1 "));assert.ok(w.toCountNote(3).startsWith("3 "));assert.ok(w.levelsTitle("X").includes("X"));assert.ok(w.levelsSaved("X").includes("X"));
 }
 for(const k of ["toCount","reorder","levels","reorderHelp","perUnitHelp","bothOrNone","saveLevels","doseUnit"])assert.notEqual(T.en[k],T.fr[k],k);
 const page=read("apps/web/components/stock-requests/DepartmentStock.tsx");
 assert.match(page,/data-department-stock-to-count/);assert.match(page,/\{head&&<button[^\n]+data-department-stock-set-levels/,"only the head of the department is offered the levels");
 assert.match(page,/setDepartmentArticle\(unit,\{itemKey:article\.itemKey,reorderLevel:level,doseUnit:unitOfDose,dosePerUnit:per\}\)/);
 assert.match(page,/if\(m\.doseId\)parts\.push\(/);
 const ask=read("apps/web/components/stores/MedicineRequests.tsx");
 assert.match(ask,/\/api\/content\/proxy\/formulary\?status=APPROVED/);assert.match(ask,/const medicineCode=chosen\?chosen\.id\.toUpperCase\(\):null;/);
 assert.match(ask,/written=byHand\|\|list\.kind==="failed"/,"a list that cannot be read never stops a request");
 for(const lang of ["en","fr"])for(const k of ["search","pick","choose","byHand","fromList","noList","noMatch","more"])assert.ok(new RegExp(k+':"[^"]{5,}"').test(ask.split(lang==="en"?" en:{":" fr:{")[1]),lang+" "+k);
});
