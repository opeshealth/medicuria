// A new hospital had no template for the cash pay-out slip, the deposit receipt or the price list, and printed papers named the cashier and the shift by code.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PAPERS,papersToApprove,papersWithoutTemplate} from "../apps/web/lib/billing-and-cashier/print-papers.ts";
import {isAllowed} from "../apps/web/lib/billing-and-cashier/proxy-policy.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const java="services/operations-core/src/main/java/org/medicuria/operations/billing/";
const t=(docCode,locale,status,templateId,proposedByMe=false)=>({docCode,locale,status,templateId,proposedByMe});

test("the papers named here are the papers the service prints",()=>{
 const list=read(java+"BillingPrintService.java").match(/DOC_CODES=List\.of\(([\s\S]*?)\);/)[1];
 assert.deepEqual([...PAPERS].sort(),[...list.matchAll(/"([^"]+)"/g)].map(m=>m[1]).sort());
});
test("a new hospital misses every paper in both languages; a waiting or approved one is not proposed again, a retired one is",()=>{
 assert.equal(papersWithoutTemplate([]),PAPERS.length*2);
 assert.equal(papersWithoutTemplate([t("P10","en","ACTIVE","1"),t("P10","fr","DRAFT","2"),t("P11","en","RETIRED","3")]),PAPERS.length*2-2);
});
test("approve all leaves out the person's own proposals and papers already in use, and takes the newest of two",()=>{
 assert.deepEqual(papersToApprove([t("P10","en","DRAFT","new"),t("P10","en","DRAFT","old"),t("P10","fr","DRAFT","mine",true),t("P11","en","DRAFT","late"),t("P11","en","ACTIVE","now"),t("P11","fr","DRAFT","b")]),["new","b"]);
});
test("both presses reach the service; proposing and approving stay two rights and nobody approves their own",()=>{
 for(const op of ["prepare","approve"])assert.ok(isAllowed("POST","print/templates/"+op),op);
 const s=read(java+"BillingPrintService.java");
 assert.match(s,/prepareTemplates\(Cmd c\)\{\s*OperationWorkflow\.Actor a=c\.actor\(\);a\.require\("m19:config"\)/);
 assert.match(s,/approveTemplates\(Cmd c,Map<String,Object> raw\)\{\s*OperationWorkflow\.Actor a=c\.actor\(\);a\.require\("m19:config_approve"\)/);
 assert.match(s,/approveOne\(Cmd c,UUID id\)\{[\s\S]{0,300}boolean alone=a\.actor\(\)\.equals\(t\.get\("created_by"\)\);\s+if\(alone&&!BillingConfigService\.oneMayDecide\(core,a,"print-templates"\)\)throw BillingException\.denied\("maker_checker_violation"\)/);
});
test("a print carries the person's HR token so that the paper names the cashier; setting up templates does not",()=>{
 const p=read("apps/web/app/api/billing-and-cashier/proxy/[...segments]/route.ts");
 // 28 Dec 2026 (launch test C1): the rule stands in proxy-policy.ts (namesStaff), and the cashier's own receipt print carries the token too.
 assert.match(p,/method==="POST"&&namesStaff\(path\)/);assert.match(read("apps/web/lib/billing-and-cashier/proxy-policy.ts"),/path\.startsWith\("print\/"\) && !path\.startsWith\("print\/templates"\) \|\| \/\^payments/);assert.match(p,/headers\["X-Medicuria-Hr-Token"\]=hr\.token/);
});
