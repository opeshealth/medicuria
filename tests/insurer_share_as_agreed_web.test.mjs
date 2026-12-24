// MONEY-14: the invoice screen carries the insurance token and the reason, and finance sees the shares nobody compared with the agreement.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");
const B="components/billing-and-cashier/";

test("the proxy adds the insurance token to both ways of billing a share, and to nothing else",()=>{
 const src=read("app/api/billing-and-cashier/proxy/[...segments]/route.ts");
 const rule=new RegExp(src.match(/method==="POST"&&\/(\^invoices.+?)\/\.test\(path\)/)[1]);
 const at=src.indexOf('headers["X-Medicuria-Insurance-Token"]');
 assert.ok(at>0&&at<src.indexOf("await askWithArrivingRights(url,()=>({method,headers"),"set before the call goes out");
 for(const p of ["invoices/x/allocations","invoices/x/allocations/percent"])assert.ok(rule.test(p),p);
 for(const p of ["invoices/x/allocations/y/settle","invoices/x","ledger/invoices/x/allocations"])assert.ok(!rule.test(p),p);
});
test("the reason is offered only to a person who may bill another share, and is sent with both forms",()=>{
 const src=read(B+"cx/Accounts.tsx");
 assert.match(src,/whyField=flow\.can\("m19:coverage_approve"\)/);
 assert.equal(src.split("claimField,...whyField]").length-1,2);
 assert.equal(src.split("reason:o.why?.trim()||undefined").length-1,2);
});
test("both refusals are said in words, in both languages",()=>{
 const desk=read(B+"cx/CashierDesk.tsx"),words=read(B+"cx/words.ts");
 for(const code of ["share_not_agreed","share_reason_required"]){
  const en=desk.match(new RegExp(code+':"([^"]+)"'));assert.ok(en,code);assert.ok(words.includes('"'+en[1]+'":"'),"French of "+code);
 }
});
test("finance reads the list through the proxy, on both of its boards",()=>{
 assert.match(read("lib/billing-and-cashier/proxy-policy.ts"),/insurer-shares/);
 assert.match(read(B+"InsurerSharesToCheck.tsx"),/worklists\/insurer-shares/);
 for(const p of [B+"cx/Accounts.tsx","components/dashboards/office/OfficeDashboard.tsx"])assert.match(read(p),/<InsurerSharesToCheck /,p);
});
