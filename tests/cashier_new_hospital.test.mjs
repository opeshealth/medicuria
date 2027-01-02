// The cashier and billing pages on a new hospital (28 December 2026): what is not set up yet, refused, slow or outside working time is said for what it
// is, the rest of the page stays usable, and no money rule is loosened by it.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const web=new URL("../apps/web/",import.meta.url),read=p=>readFileSync(new URL(p,web),"utf8").replace(/\r\n/g,"\n");
const cx="components/billing-and-cashier/cx/";
const {READS,REFUSALS,REFUSALS_FR,refusalWords}=await import(new URL(cx+"refusal-words.ts",web));

test("a hospital without a currency or a way to pay is told what to set up and where, in both languages, before a form is filled in",()=>{
 for(const pair of [...Object.values(READS),...Object.values(REFUSALS)]){assert.equal(pair.length,2);assert.notEqual(pair[0],pair[1]);assert.ok(REFUSALS_FR[pair[0]],pair[0]);}
 assert.match(READS.noCurrency[0],/finance manager .*Billing setup/);assert.match(READS.noTender[0],/finance manager .*Billing setup/);
 for(const f of ["CashierDesk.tsx","MyShift.tsx"])assert.match(read(cx+f),/<MoneySetup tenders=\{tenders\}\/>/,f);
 const desk=read(cx+"CashierDesk.tsx");
 assert.equal((desk.match(/disabled:noDeposits\?\?noWay/g)??[]).length,2,"deposit and direct payment");
 assert.match(desk,/until the currency list is read\."\):noWay,/);
 for(const code of ["workforce_shift_inactive","module_not_authorized","currency_not_configured"])assert.ok(refusalWords(code),code);
});
test("a list that was not read is not called empty, zero or closed",()=>{
 assert.match(read(cx+"Kit.tsx"),/more\?\.failed&&!rows\.length\?<Empty[^\n]*READS\.notRead/);
 assert.match(read(cx+"CashierDesk.tsx"),/\(unpaid\.loading\|\|unpaid\.failure\)&&!unpaid\.items\.length\?"—"/);
 assert.match(read(cx+"MyShift.tsx"),/!current&&shifts\.data===undefined\?!shifts\.failure&&/);
});
test("cash is still refused without an open shift; only the reason differs while the shift is not read",()=>{
 const desk=read(cx+"CashierDesk.tsx");
 assert.match(desk,/if\(isCash&&!shift\)return noShift;/);assert.match(desk,/if\(!shift\)return noShift;/);assert.match(desk,/if\(!shiftOpen\)return w\(/);assert.match(desk,/if\(cash&&!shift\)return /);
});
test("a slow first answer is waited for: the 4 second refresh never stops a read on its way, and only reads are repeated",()=>{
 const desk=read(cx+"CashierDesk.tsx");
 // Every 4 seconds only the short mark is asked; lib/billing-and-cashier/watch-list.test.mts proves that a read on its way is left to finish.
 assert.match(desk,/watchList\(\(\)=>call<[^>]+>\("GET","worklists\/unpaid\/mark"\),\(\)=>reading\.current\)/);assert.match(desk,/useAutoRefresh\(\(\)=>watch\.look\(unpaid\.reload\),!open,4000\)/);
 assert.match(desk,/useAutoRefresh\(\(\)=>\{if\(!reading\.current\)unpaid\.reload\(\);\},!open\)/);assert.doesNotMatch(desk,/useAutoRefresh\(unpaid\.reload/);
 assert.match(read("components/billing-and-cashier/BillingWorkbench.tsx"),/worklists\/unpaid\/mark"\),\(\)=>queueBusy\.current\)/);
 assert.match(read(cx+"data.tsx"),/window\.addEventListener\(READS_BACK,again\)/);
});
test("a cashier is not made to ask for the triage queue: the visit number is typed",()=>{
 assert.match(read(cx+"Accounts.tsx"),/if\(!may\)\{setS\(\{state:"closed",rows:\[\]\}\);return;\}[\s\S]{0,200}facility-queue/);
});
test("My work says which of the reasons it is: off duty, not switched on, no right, not answering, still loading",()=>{
 const s=read("components/dashboards/cashier/finance-home.ts");
 const body=n=>{const at=s.indexOf("export function "+n);return s.slice(s.indexOf("{\n",at)+1,s.indexOf("\n}",at));};
 const no=s.match(/const NO_SHIFT="([^"]+)"/)[1];
 const phaseOf=new Function("NO_SHIFT","f",body("phaseOf")).bind(null,no),closed=new Function("status","insurance",body("closedPhase"));
 assert.equal(phaseOf({kind:"forbidden",code:"workforce_shift_inactive"}),"shift");assert.equal(phaseOf({kind:"unavailable",code:"module_not_authorized"}),"billingOff");
 assert.equal(phaseOf({kind:"forbidden",code:"capability_denied"}),"denied");assert.equal(phaseOf({kind:"unavailable",code:"billing_unavailable"}),"failed");
 assert.equal(closed(undefined,true),"loading");assert.equal(closed("role",true),"denied");assert.equal(closed("off",true),"off");assert.equal(closed("off",false),"billingOff");
 for(const k of ["billingOff","noWorkTime"])assert.equal((s.match(new RegExp(k+':"',"g"))??[]).length,2,k+" in both languages");
});
