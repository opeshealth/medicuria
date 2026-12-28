// A phone walk of 27 December found: a wide form 980 px across, row buttons squeezed beside their own words, and the
// expiry list with eight columns of single letters. These rules keep the repairs.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");

test("a wide drawn window is never wider than the screen",()=>{
 const kit=read("components/drawn-work/DrawnKit.tsx");
 assert.match(kit,/style=\{wide\?\{maxWidth:"min\(980px,100%\)"\}/);
 assert.doesNotMatch(kit,/maxWidth:980\b/);
});
test("on a phone the button cell of a list takes the whole line, also under a drawn sheet",()=>{
 const phone=read("app/globals.css").split("@media(max-width:767px){").slice(1).join("\n");
 assert.ok(phone.includes("table.list-rows.list-rows.list-rows td[data-action]{inline-size:auto;white-space:normal}"));
});
test("the plain pharmacy tables name every value of a phone card",()=>{
 for(const f of ["components/pharmacy/PharmacyDetailPages.tsx","components/pharmacy/drawn/Pharmacy360.tsx"]){
  const s=read(f);assert.ok(s.includes('css.t+" "+css.tCards'),f);assert.match(s,/data-label=\{head\[j\]/,f);assert.doesNotMatch(s,/className=\{css\.t\}/,f);
 }
 assert.match(read("components/pharmacy/drawn/pharmacy-drawn-overrides.module.css"),/@media\(max-width:767px\)\{\n \.host \.tCards,/);
});
test("the next service of an imaging machine is written as the hospital writes dates",()=>{
 assert.doesNotMatch(read("components/imaging-drawn/ImagingDrawnPages.tsx"),/nextServiceDate(\?\?|\|\|)"—"/);
});
test("the administration pages say the hospital's day and the kind of a backup in the reader's language",()=>{
 // 23:40 UTC on the 25th is 00:40 on the 26th in Douala: the cut text said the 25th under a history that said the 26th.
 const page=read("components/identity-and-access/admin-it/Register.tsx");
 assert.doesNotMatch(page,/row\.at\.slice\(0,10\)/);assert.ok(page.includes('showTime(row.at,{part:"date"})'));
 assert.ok(read("lib/identity-and-access/admin-it/bindings/reliability.ts").includes('FULL:["Full","Complète"]'));
});
test("a job that may not read insurer shares or batch costs does not ask for them",()=>{
 const status=read("lib/app-shell/module-status.mjs");
 assert.ok(status.includes('"read.insurerShares":["operations",["m19:coverage_approve"]]'));
 assert.ok(read("components/billing-and-cashier/InsurerSharesToCheck.tsx").includes('useMayRead("insurerShares")'));
 for(const f of ["components/pharmacy/PharmacyStockPages.tsx","components/pharmacy/drawn/Pharmacy360.tsx"])assert.ok(read(f).includes('useMayRead("billing")'),f);
});
test("the books: hospital days, French column words, and charges that wait are named",()=>{
 const words=read("components/billing-and-cashier/cx/words.ts"),books=read("components/billing-and-cashier/cx/Books.tsx");
 for(const w of ["Opening debit","Opening credit","Closing debit","Closing credit","Recorded, not yet posted"])assert.ok(words.includes('"'+w+'":"'),w);
 assert.match(books,/const day=\(iso:unknown\)=>\{[^\n]*facilityDayOf\(s\)/);
 assert.ok(read("components/billing-and-cashier/cx/Accounts.tsx").includes('w("Recorded, not yet posted")'));
 assert.match(read("components/billing-and-cashier/cx/Kit.tsx"),/matchMedia\("\(max-width:1100px\)"\)\.matches\)side\.current\?\.scrollIntoView/);
});
test("printed books use the currency's decimals and the days that were chosen",()=>{
 // 873 250 FCFA stood on the printed balance sheet as 8 732.50, whatever days were chosen on the screen.
 const s=readFileSync(new URL("../services/operations-core/src/main/java/org/medicuria/operations/billing/BillingPrintService.java",import.meta.url),"utf8").replace(/\r\n/g,"\n");
 const ledger=s.slice(s.indexOf("printLedgerReport(Cmd c,String view,String loc,String currency"),s.indexOf("printExitPass("));
 assert.doesNotMatch(ledger,/s,null,null,2,""\)/);assert.ok(ledger.includes("cur==null?0:dgOf(s)"));
 assert.ok(ledger.includes('"bilan".equals(v)||from==null?null:Timestamp.from(from)'));
 assert.equal(s.split("     booksPeriod(h,l,s);").length-1,3);
});
