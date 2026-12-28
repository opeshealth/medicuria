// One rule for expired, "expires soon" and low stock on every pharmacy page and paper.
// Run: node --test tests/pharmacy_one_stock_rule.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {registerHooks} from "node:module";
import {fileURLToPath} from "node:url";
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith(".")&&ctx.parentURL)for(const e of [".ts",".tsx"]){const u=new URL(spec+e,ctx.parentURL);if(existsSync(fileURLToPath(u)))return next(u.href,ctx);}
 return next(spec,ctx);
}});
const {expiresSoon,isExpired}=await import("../apps/web/lib/pharmacy/expired-stock.mjs");
const {withMedicineTotals}=await import("../apps/web/lib/pharmacy/medicine-totals.ts");
const {docTable}=await import("../apps/web/components/pharmacy/drawn/prints-data.ts");
const TODAY="2026-12-31",b=(x={})=>({productCode:"M1",batchNo:"L1",status:"ACTIVE",unit:"BOX",expiryDate:"2028-01-31",onHand:"5",available:"5",...x});
// stockState lives in a file with React hooks: the function alone is taken from it.
const src=readFileSync(new URL("../apps/web/components/pharmacy/drawn/data.ts",import.meta.url),"utf8");
const body=src.slice(src.indexOf("export function stockState"),src.indexOf("export const daysTo")).replace(/export function stockState\(b:Row[^{]*\{/,"return function(b,today,soonDays=30){");
const stockState=new Function("s","isExpired","expiresSoon",body)(v=>v==null?"":String(v),isExpired,expiresSoon);

test("a batch is expired on its last day, and expires soon within the hospital's own number of days",()=>{
 assert.equal(isExpired(b({expiryDate:TODAY}),TODAY),true);assert.equal(stockState(b({expiryDate:TODAY}),TODAY),"Expired");
 assert.equal(stockState(b({expiryDate:"2027-01-01"}),TODAY),"Expiring");
 assert.equal(expiresSoon("2027-01-30",TODAY,30),true);assert.equal(expiresSoon("2027-01-31",TODAY,30),false);assert.equal(expiresSoon(TODAY,TODAY,30),false);
 const paper=JSON.stringify(docTable("expiry",{today:TODAY,stock:[b({expiryDate:TODAY})],med:x=>String(x)}));
 assert.match(paper,/Expired/);
});
test("a medicine exactly at its reorder level is low, in the unit that is short",()=>{
 const state=rows=>withMedicineTotals(rows,TODAY).map(r=>stockState(r,TODAY));
 assert.deepEqual(state([b({available:"60",reorderLevel:"100"}),b({available:"40",reorderLevel:"100"})]),["Low","Low"]);
 assert.deepEqual(state([b({available:"101",reorderLevel:"100"}),b({available:"0",reorderLevel:"100"})]),["OK","Empty"]);
 assert.deepEqual(state([b({available:"0",reorderLevel:"100"}),b({available:"500",reorderLevel:"100",unit:"TABLET"})]),["Low","OK"],"500 tablets do not hide that no box is left");
 assert.deepEqual(state([b({available:"0"}),b({available:"0",unit:"TABLET"})]),["Out of stock","Out of stock"]);
});
test("no pharmacy page keeps a rule of its own",()=>{
 const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");
 assert.doesNotMatch(read("components/pharmacy/drawn/data.ts"),/90\*864e5/);
 assert.match(read("components/pharmacy/PharmacyWorkbench.tsx"),/pastLastDay\(r,facilityToday\(\)\)/);
 assert.match(read("lib/print-lists/pharmacy.ts"),/expiresSoon\} from "\.\.\/pharmacy\/expired-stock\.mjs"/);
});
