// Linked records (parity 7-1472, 7-1508): contract first, Java controller, proxy rule and drawn card stay in step.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const root=new URL("../../../../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8");
test("contract, controller, proxy and card agree on /linked-records",()=>{
 const c=JSON.parse(read("contracts/openapi/medicuria-operations-m22-stores-v1.json"));
 const op=c.paths["/api/v1/operations/M22/stores/office/linked-records"]?.get;
 assert.ok(op,"contract path");
 assert.equal(op["x-required-permission"],"m22:read");
 assert.deepEqual(op.parameters.find(p=>p.name==="kind").schema.enum,["REQUISITION","ORDER","RECEIPT","RETURN","REQUEST","ISSUE"]);
 const api=read("services/operations-core/src/main/java/org/medicuria/operations/StockLinkedRecordsApi.java");
 assert.match(api,/@GetMapping\("\/linked-records"\)/);
 const svc=read("services/operations-core/src/main/java/org/medicuria/operations/StockLinkedRecordsService.java");
 assert.match(svc,/ProcurementChain\./,"M21 data only through the M21 published read");
 assert.doesNotMatch(svc,/procurement_(?:orders|receipts|returns)/,"M22 never reads M21 tables");
 assert.doesNotMatch(svc,/\b(?:INSERT|UPDATE|DELETE)\b/,"read only");
 const proxy=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");
 assert.match(proxy,/M22\\\/stores\\\/office\\\/linked-records/);
 const card=read("apps/web/components/stock-office/StockLinkedRecords.tsx");
 assert.match(card,/Linked records/);assert.match(card,/Enregistrements liés/);
});
