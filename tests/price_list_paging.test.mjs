// The price list of a real hospital has about 1,800 lines: nothing that shows or picks a price may stop at a limit without saying so.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath} from "node:url";
import {everyPage,itemName} from "../apps/web/lib/billing-and-cashier/price-list.ts";
import * as policy from "../apps/web/lib/billing-and-cashier/proxy-policy.ts";

const root=join(dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(join(root,p),"utf8");
const cx=f=>read("apps/web/components/billing-and-cashier/cx/"+f);
const rows=n=>Array.from({length:n},(_,i)=>({priceId:"p"+i}));
const service=(all,seen=[])=>async(path,query)=>{seen.push(query);const at=query.after?all.findIndex(r=>r.priceId===query.after)+1:0;const items=all.slice(at,at+query.limit),hasMore=at+query.limit<all.length;
 return {ok:true,data:{items,total:all.length,hasMore,nextCursor:hasMore?items.at(-1).priceId:null}};};

test("a print or an export reads all 1,800 lines, 200 at a time, with its filters on every page",async()=>{
 const seen=[];const r=await everyPage("price-list",{sourceKind:"IMAGING"},service(rows(1800),seen));
 assert.equal(r.ok,true);assert.equal(r.items.length,1800);assert.equal(new Set(r.items.map(x=>x.priceId)).size,1800);
 assert.equal(seen.length,9);assert.ok(seen.every(q=>q.limit===200&&q.sourceKind==="IMAGING"));
});
test("a list that stops part-way is a failure, never a shorter list",async()=>{
 let n=0;const failing=async(p,q)=>++n===3?{ok:false,kind:"unavailable",status:502,code:"billing_unavailable"}:service(rows(1800))(p,q);
 assert.equal((await everyPage("price-list",{},failing)).ok,false);
 const stuck=async()=>({ok:true,data:{items:rows(1),total:9,hasMore:true,nextCursor:"p0"}});
 const r=await everyPage("price-list",{},stuck);assert.equal(r.ok,false);assert.equal(r.code,"list_incomplete");
});
test("the French name is shown in French when the hospital recorded one",()=>{
 assert.equal(itemName({description:"Ultrasound",descriptionFr:"Échographie"},"fr"),"Échographie");
 assert.equal(itemName({description:"Ultrasound",descriptionFr:null},"fr"),"Ultrasound");assert.equal(itemName({description:"Ultrasound",descriptionFr:"Échographie"},"en"),"Ultrasound");
});
test("the web proxy forwards the paged reads and their filters, read-only",()=>{
 for(const p of ["price-list","price-list/new-item","config/charge-codes/page","config/service-tariffs/page"]){assert.ok(policy.isAllowed("GET",p),p);assert.ok(!policy.isAllowed("POST",p),p);}
 assert.ok(!policy.isAllowed("GET","config/other/page"));
 const q=new URLSearchParams({q:"écho",group:"IMAGING",status:"ACTIVE",sort:"name",dir:"desc",limit:"12",after:"p1",inForce:"true",chargeCode:"IMA-101",sourceKind:"IMAGING",currency:"XAF"});
 assert.equal(policy.safeQuery(q).toString(),q.toString());
 assert.ok(policy.safeQuery(new URLSearchParams({name:"n".repeat(240)})));assert.equal(policy.safeQuery(new URLSearchParams({name:"n".repeat(241)})),null);assert.equal(policy.safeQuery(new URLSearchParams({q:"n".repeat(81)})),null);
});
test("the pickers and the price page search on the service; none of them reads the whole price list",()=>{
 for(const f of ["PriceListPage.tsx","CashierDesk.tsx","Accounts.tsx","Approvals.tsx"])assert.doesNotMatch(cx(f),/"GET","config\/(?:tariff-prices|charge-codes|service-tariffs)"|useGet<[^(]*>\("config\/(?:tariff-prices|charge-codes|service-tariffs)"/,f);
 assert.match(cx("Accounts.tsx"),/label:w\("Item from the price list"\),type:"find",find:findItem/);assert.match(cx("CashierDesk.tsx"),/label:w\("Common charge"\),type:"find",find:findCharge/);
 assert.match(cx("PriceListPage.tsx"),/useCursorList<PriceItem>\("price-list"/);assert.match(cx("Kit.tsx"),/Type more words to see the others\./);
});
test("the service never cuts the plain lists in silence",()=>{
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/billing/BillingConfigService.java");
 assert.doesNotMatch(java,/LIMIT (?:500|1000)/);assert.match(java,/list_too_long_use_paging/);
 assert.doesNotMatch(read("services/operations-core/src/main/java/org/medicuria/operations/billing/BillingPrintService.java"),/m19_charge_codes[^;]*LIMIT 1001/);
});
