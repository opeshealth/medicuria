// The name of a price list item in the page language, and the words of an item in use (name, French name, category, unit) changed by two people
// (V1890). Source-level: the PostgreSQL rules are in PriceListPgTest.theWordsOfAnItemInUseAreChangedByTwoPeople.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {itemName} from "../apps/web/lib/billing-and-cashier/price-list.ts";
import {isAllowed} from "../apps/web/lib/billing-and-cashier/proxy-policy.ts";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const page=read("apps/web/components/billing-and-cashier/cx/PriceListPage.tsx");
const words=read("apps/web/components/billing-and-cashier/cx/words.ts");
const svc=read("services/operations-core/src/main/java/org/medicuria/operations/billing/BillingConfigService.java");
const api=read("services/operations-core/src/main/java/org/medicuria/operations/billing/BillingApi.java");
const dir="services/operations-core/db/";
const mig=read(dir+"migration/V1890__m19_price_item_names_changed_by_two_people.sql");
const contract=JSON.parse(read("contracts/openapi/medicuria-operations-m19-billing-v1.json")).paths;
const P="/api/v1/operations/M19/billing/";
const uuid="11111111-1111-4111-8111-111111111111";

test("the name follows the page language, and falls back on the stored name",()=>{
 assert.equal(itemName({description:"Blood count",descriptionFr:"Numération"},"fr"),"Numération");
 assert.equal(itemName({description:"Blood count",descriptionFr:"Numération"},"en"),"Blood count");
 assert.equal(itemName({description:"Blood count",descriptionFr:" "},"fr"),"Blood count");
 assert.equal(itemName({description:"Blood count",descriptionFr:null},"fr"),"Blood count");
 // list, panel and print all name the item through it
 assert.match(page,/const nm=\(r:PriceItem\)=>itemName\(r,lang\)/);
 assert.match(page,/cells:\[r\.chargeCode\|\|"—",nm\(r\),unit\(r\),price\(r\),w\(st\(r\)\)\]/);
});

test("the contract, the handler and the proxy name the same three routes",()=>{
 const propose=contract[P+"price-list/items/{key}/change"].post,decide=contract[P+"price-list/item-changes/{id}/decision"].post,waits=contract[P+"price-list/item-changes"].get;
 assert.equal(propose["x-required-permission"],"m19:config");
 assert.deepEqual(decide["x-required-permission-any"],["m19:config_approve","m19:price_approve"]);
 assert.equal(waits["x-required-permission"],"m19:read");
 assert.deepEqual(Object.keys(propose.requestBody.content["application/json"].schema.properties).sort(),["category","description","descriptionFr","unit"]);
 assert.deepEqual(Object.keys(decide.requestBody.content["application/json"].schema.properties).sort(),["decision","reason"]);
 for(const r of ['@GetMapping("/price-list/item-changes")','@PostMapping("/price-list/items/{key}/change")','@PostMapping("/price-list/item-changes/{id}/decision")'])assert.ok(api.includes(r),r);
 assert.ok(isAllowed("GET","price-list/item-changes"));
 assert.ok(isAllowed("POST","price-list/items/LAB-141/change"));
 assert.ok(isAllowed("POST","price-list/item-changes/"+uuid+"/decision"));
 assert.ok(!isAllowed("POST","price-list/item-changes/"+uuid+"/approve"));
 assert.ok(!isAllowed("POST","price-list/items/a b/change"));
});

test("the service proposes with the right of a price, decides with a second person and writes the audit in the command",()=>{
 const propose=svc.slice(svc.indexOf("public Map<String,Object> proposeItemChange"),svc.indexOf("public Map<String,Object> decideItemChange"));
 const decide=svc.slice(svc.indexOf("public Map<String,Object> decideItemChange"),svc.indexOf("public List<Map<String,Object>> itemChanges"));
 assert.match(propose,/a\.require\("m19:config"\)/);
 assert.match(propose,/finance_manager_may_propose_price/);
 assert.match(propose,/core\.command\(c,/);assert.match(propose,/core\.event\(c,"CONFIG_m19_charge_code_changes"/);
 assert.match(decide,/requireDecider\(a,PRICES\)/);
 assert.match(decide,/!oneMayDecide\(core,a,PRICES\)\)throw BillingException\.denied\("maker_checker_violation"\)/);
 assert.match(decide,/core\.command\(c,/);assert.match(decide,/core\.event\(c,"CONFIG_m19_charge_code_changes"/);
 // the item is written only inside the approval
 assert.equal(svc.split("UPDATE medicuria_operations.m19_charge_codes SET description=").length,2);
});

test("the database decides the same: the setting is stamped on the row, and an item in use takes only an approved change",()=>{
 assert.match(mig,/CONSTRAINT m19_ccc_mc CHECK\(status<>'APPROVED' OR decided_by<>created_by OR single_person_allowed\)/);
 assert.match(mig,/NEW\.single_person_allowed:=medicuria_operations\.hospital_setting\(NEW\.cell_id,NEW\.facility_id,'M19','price_needs_second_person',1\)=0/);
 assert.match(mig,/IF TG_OP='INSERT' THEN NEW\.single_person_allowed:=false/);
 assert.match(mig,/FORCE ROW LEVEL SECURITY/);assert.match(mig,/GRANT SELECT,INSERT,UPDATE ON medicuria_operations\.m19_charge_code_changes TO medicuria_operations_runtime/);
 assert.doesNotMatch(mig,/GRANT[^;]*DELETE/);
 assert.match(mig,/g\.status='APPROVED' AND g\.applied_at IS NULL/);
 assert.match(mig,/description_fr varchar\(240\)/);
 const files=readdirSync(new URL("../"+dir+"migration/",import.meta.url)).filter(n=>n.startsWith("V1890__"));
 assert.equal(files.length,1);
 assert.ok(read(dir+"undo/U1890__m19_price_item_names_changed_by_two_people.sql").includes("DROP TABLE medicuria_operations.m19_charge_code_changes"));
});

test("the screen: Edit item waits for a second person, is closed with a reason, and what waits is shown",()=>{
 assert.match(page,/label:w\("Edit item"\)/);
 assert.match(page,/disabled:noPropose\?\?/);
 assert.match(page,/"The item stays as it is until a second person approves\."/);
 assert.match(page,/k:"nf",label:w\("French name"\),type:"text",def:r\.descriptionFr\|\|"",optional:true/);
 assert.match(page,/"price-list\/items\/"\+encodeURIComponent\(r\.chargeCode\)\+"\/change"/);
 assert.match(page,/w\("You proposed it: another person approves"\)/);
 assert.match(page,/w\("Item changes waiting for a second person"\)/);
 assert.doesNotMatch(page,/w\("Insurance"\)/);
 for(const k of ["Edit item","French name","Item change","Refuse this change","Nothing was changed","The item stays as it is until a second person approves.","The item stays as it is until the change is approved.",
  "A change of this item already waits for a decision","Item changes waiting for a second person"])assert.ok(words.includes('"'+k+'":"'),k);
});
