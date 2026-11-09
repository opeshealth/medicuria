import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const panel=read("apps/web/components/ProcurementGovernancePanel.tsx");
const workbench=read("apps/web/components/OperationsWorkbench.tsx");
const proxy=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");
const i18n=read("apps/web/lib/ops-lang/i18n.ts");
const flows=JSON.parse(read("apps/web/lib/operations-screen-flows.json")).flows;
const slot=proxy.slice(proxy.indexOf("proxy slot M21 begin"),proxy.indexOf("proxy slot M21 end"));

test("every M21 governance endpoint is reachable and mounted on its screen",()=>{
 for(const route of ['"policy"','/activate"','"code-sets"','quotation-comparison','/contracts"','reports/budget-commitments','reports/supplier-performance','integrations/status'])
  assert.ok(panel.includes(route),route);
 assert.match(workbench,/screenId==="M21-S01"&&<ProcurementGovernancePanel/);
 assert.match(workbench,/screenId==="M21-S03"&&selected\.recordType==="REQUISITION"&&<QuotationComparisonPanel/);
 assert.match(workbench,/screenId==="M21-S06"&&selected\.recordType==="SUPPLIER"&&<ProcurementContractsPanel/);
});

test("the proxy slot allows activation and code sets but never dispatch",()=>{
 assert.ok(slot.includes("activate$"));
 assert.ok(slot.includes("code-sets"));
 assert.ok(!/dispatch"|dispatch\$|\/dispatch/.test(slot.replace(/^\/\/.*$/gm,"")));
 assert.ok(!panel.includes("dispatch"));
});

test("no supplier ranking, score or recommendation is displayed",()=>{
 assert.ok(!/\brank\b|acceptedShare|awardDecision/.test(panel));
 assert.match(panel,/COMPARISON_FACTS/);
 assert.match(panel,/SUPPLIER_FACTS/);
});

test("no vocabulary ships in the screens",()=>{
 assert.ok(!/<option[^>]*value="[A-Z]/.test(panel));
 assert.ok(!/\b(URGENT|ROUTINE|STAT|NET30|NET_30|PHARMACY|RADIOLOGY)\b/.test(panel));
 for(const screen of ["M21-S01","M21-S02"])for(const f of ["urgencyCode","departmentCode","deliveryNeedCode"])assert.ok(flows[screen].fields.includes(f),screen+f);
 assert.ok(flows["M21-S04"].fields.includes("paymentTermsCode"));
});

test("every governance string exists in EN and FR",()=>{
 const keys=[...new Set([...panel.matchAll(/t\("(m21g\.[A-Za-z]+)"/g)].map(m=>m[1]))];
 assert.ok(keys.length>25);
 for(const k of keys)assert.equal(i18n.split('"'+k+'":').length-1,2,k);
 for(const f of ["urgencyCode","departmentCode","deliveryNeedCode","paymentTermsCode"])assert.equal(i18n.split('"wbf.M21.'+f+'":').length-1,2,f);
});
