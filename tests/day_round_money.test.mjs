// Four smaller money faults seen on the demo on 26 December 2026: amounts read wrongly, an ended price still "Active", a missing price nobody named,
// and a button for a job that may not use it.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {amountHint,remittanceRows,wholeAmount} from "../apps/web/lib/programmes/whole-amount.ts";
import {priceStands} from "../apps/web/lib/billing-and-cashier/price-list.ts";
import {missingFor,priceExpected} from "../apps/web/lib/billing-and-cashier/price-missing.ts";
import {featureStatuses} from "../apps/web/lib/app-shell/module-status.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const web="apps/web/components/",cx=web+"billing-and-cashier/cx/";

test("an amount is read as written or refused, never read as another number",()=>{
 for(const [typed,minor] of [["15000",15000],["15 000",15000],["1 500 000",1500000],["1\u00a0500",1500],["1\u202f500",1500],[" 0 ",0],["999999999999",999999999999]])assert.deepEqual(wholeAmount(typed),{ok:true,minor},typed);
 for(const typed of ["1.500","1,500","1500.00","-5","1e3","15 00","1 5000","0x10","abc","1500 FCFA"])assert.deepEqual(wholeAmount(typed),{ok:false,reason:"format"},typed);
 assert.equal(wholeAmount("1000000000000").reason,"too_large");
 for(const empty of ["","  ",undefined,null])assert.equal(wholeAmount(empty).reason,"empty");
 for(const typed of ["","1.500","1000000000000"])assert.notEqual(amountHint(typed,"en"),amountHint(typed,"fr"));
 assert.match(amountHint("1,5","en"),/cannot be read/);
});
test("a remittance line that cannot be read is named and nothing is sent",()=>{
 assert.deepEqual(remittanceRows(["C-1 | 15 000 | 12000"],"en"),{rows:[{claimRef:"C-1",claimedMinor:15000,paidMinor:12000}],problem:null});
 for(const bad of ["C-2 | 1.500 | 1500","C-2 | 1500 |","C-2 | 1500","| 1 | 1","C-2 | 1 | 1 | 1"]){
  const en=remittanceRows(["C-1 | 1 | 1",bad],"en"),fr=remittanceRows(["C-1 | 1 | 1",bad],"fr");
  assert.deepEqual(en.rows,[],bad);assert.match(en.problem,/^Line 2 /);assert.match(fr.problem,/^La ligne 2 /);
 }
});
test("the finance and coverage pages use that reading for every amount",()=>{
 for(const f of ["FinanceWorkspace.tsx","UhcWorkspace.tsx"]){const s=read(web+"programmes/"+f);
  assert.doesNotMatch(s,/Number\(f\.(amount|direct|allocated)\)|Number\((claimed|paid)\)/);assert.match(s,/wholeAmount\(/);assert.match(s,/<AmountText /);}
 assert.match(read(web+"programmes/FinanceWorkspace.tsx"),/!direct\.ok\|\|!allocated\.ok/);
});
test("a price that was replaced is not in use any more",()=>{
 const now=Date.parse("2026-12-26T10:00:00Z"),p=(status,effectiveUntil)=>priceStands({status,effectiveUntil},now);
 assert.equal(p("ACTIVE",null),true);assert.equal(p("ACTIVE","2026-12-27T00:00:00Z"),true);
 assert.equal(p("ACTIVE","2026-12-26T09:00:00Z"),false);assert.equal(p("DRAFT",null),false);
 const page=read(cx+"PriceListPage.tsx");
 assert.match(page,/!priceStands\(r\)\?"Ended"/);assert.match(page,/const active=priceStands\(r\);/);assert.doesNotMatch(page,/chosen\?\.status==="ACTIVE"/);
});
test("Billing setup never draws the rows of the tab before",()=>{
 assert.match(read(cx+"data.tsx"),/data:r\.data,of:path\}/);
 assert.match(read(cx+"Setup.tsx"),/const own=short\.of===pathOf\(kind\);const rows=long\?paged\.rows:own\?listOf\(short\.data\):\[\]/);
});
test("a missing price is said by the name of the service, to the cashier and before a discharge is authorised",()=>{
 const items=[{patientRef:"p1",sourceKind:"IMAGING",sourceLabel:"SYNTHETIC knee X-ray"},{patientRef:"p1",sourceKind:"REGISTRATION",sourceLabel:"Registration"},{patientRef:"p1",sourceKind:"IMAGING",sourceLabel:"SYNTHETIC knee X-ray"},
  {patientRef:"p2",sourceKind:"BED",sourceLabel:""},{patientRef:"p3",sourceKind:"PROCEDURE",sourceLabel:"Free",reason:"zero_value_charge"}],kind=k=>"kind "+k;
 assert.deepEqual(missingFor(items,"p1",kind),["SYNTHETIC knee X-ray"]);assert.deepEqual(missingFor(items,"p2",kind),["kind BED"]);
 for(const none of ["p3","",undefined])assert.deepEqual(missingFor(items,none,kind),[]);
 assert.equal(priceExpected(items).length,2);
 // The kinds left out are those the billing service leaves out.
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/billing/DischargeClearance.java").match(/source_kind NOT IN\(([^)]*)\)/)[1];
 for(const k of java.replaceAll("'","").split(","))assert.equal(priceExpected([{sourceKind:k}]).length,0,k);
 const desk=read(cx+"CashierDesk.tsx");
 assert.match(desk,/<PriceMissing /);assert.match(desk,/a\.dischargeState==="DISPUTED"\|\|unpriced/);
 const ward=read(web+"wards-maternity/InpatientRecord.tsx");
 assert.match(ward,/form==="dcok"&&!read\.loading\?stayPaymentWords\(read\.outcome\?\.payment/);assert.match(ward,/\{pays&&<p /);
});
test("only a job that adds insurers is offered it",()=>{
 const of=permissions=>featureStatuses({insurance:{ok:true,permissions}})["read.insurerAdd"];
 assert.equal(of(["m20:read","m20:payer_activate"]),"role");assert.notEqual(of(["m20:read","m20:configure"]),"role");
 const page=read(cx+"Insurance.tsx");
 for(const id of ["newpay","rules","addrule"])assert.match(page,new RegExp('id:"'+id+'",disabled:noAdd'));
 // The second person approves a rule with another right (InsuranceStore.reviewRule): the finance manager keeps that button.
 const may=permissions=>featureStatuses({insurance:{ok:true,permissions}})["read.insurerActivate"];
 assert.notEqual(may(["m20:read","m20:payer_activate"]),"role");assert.equal(may(["m20:read","m20:configure"]),"role");
 assert.match(page,/disabled=\{!!noApprove\} reason=\{noApprove\} onClick=\{\(\)=>void post\("rule-review\//);
 assert.match(page,/disabled=\{!!noAdd\} reason=\{noAdd\} onClick=\{\(\)=>void retireRule\(r\)\}/);assert.match(page,/confirmEnding\([\s\S]{0,300}post\("rule-retire\//);
 assert.equal(page.match(/disabled=\{!!noAdd\}/g).length,1);
});
