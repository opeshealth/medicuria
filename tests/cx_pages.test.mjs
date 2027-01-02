// The drawn cashier, billing officer and finance manager pages (apps/web/components/billing-and-cashier/cx, 13 Dec 2026): the drawing's own CSS,
// every drawn word in French, money only added (POST), nobody deciding their own request, and the drawn page as the only UI on its route.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync,readdirSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {REFUSALS_FR} from "../apps/web/components/billing-and-cashier/cx/refusal-words.ts";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const dir=path.join(root,"apps/web/components/billing-and-cashier/cx");
const read=f=>readFileSync(path.join(dir,f),"utf8");
const pages=readdirSync(dir).filter(f=>f.endsWith(".tsx"));

test("every drawn word has its French",()=>{
 const words=read("words.ts");
 const fr=new Set([...words.matchAll(/^\s*"((?:[^"\\]|\\.)*)":"/gm)].map(m=>m[1]));
 for(const line of words.split("\n"))for(const m of line.matchAll(/,"((?:[^"\\]|\\.)*)":"/g))fr.add(m[1]);
 // The sentences of a refusal stand in refusal-words.ts and are part of the same list (words.ts spreads them).
 assert.match(words,/\.\.\.REFUSALS_FR/);for(const k of Object.keys(REFUSALS_FR))fr.add(k);
 const missing=[];
 for(const f of pages)for(const m of read(f).matchAll(/\bw\("((?:[^"\\]|\\.)*)"\)/g))if(!fr.has(m[1]))missing.push(f+": "+m[1]);
 assert.deepEqual(missing,[]);
});
test("the drawing's own sheet (through Dw1) is the only styling of the drawn pages; the app adds only its overrides",()=>{
 for(const f of pages){const s=read(f);
  assert.doesNotMatch(s,/drawn\.module\.css|DrawnKit|styles\.\w+/,f+" uses old styling");
  if(f!=="Kit.tsx")assert.doesNotMatch(s,/style=\{\{(?!color:"var\(--muted\)")/,f+" has inline styling beyond the drawn muted text (chart sizes in Kit.tsx are data)");}
 const kit=read("Kit.tsx");
 assert.match(kit,/import \{Dw1\} from "\.\.\/\.\.\/drawn\/Dw1";/);assert.match(kit,/<Dw1>/);
 assert.ok(!existsSync(path.join(dir,"cx.module.css")),"the module copy of the drawing's CSS is gone");
 const sheet=readFileSync(path.join(root,"apps/web/styles/drawn/1-cashier-billing-finance.css"),"utf8");
 for(const sel of [".dw-1 .cx-head",".dw-1 .cx-kpi",".dw-1 .cx-chips",".dw-1 .cx-panel","#cx-preview .pv-bar"])assert.ok(sheet.includes(sel),sel);
 const css=read("cx-overrides.css");
 assert.ok(css.includes(".dw-1 .cx-chips button"));assert.doesNotMatch(css,/#cx-preview|\.mcv/,"the preview of a paper is the one of components/print");
 assert.doesNotMatch(css,/box-shadow:(?!none)/,"flat: no shadows");
});
test("day totals come from the service's own sum, a used transaction number is named, and Reverse says why it cannot be used",()=>{
 for(const f of ["CashierDesk.tsx","Reports.tsx","ReceiptsRefunds.tsx"])assert.match(read(f),/"payments\/totals"/,f);
 assert.doesNotMatch(read("Reports.tsx"),/"payments",\{status:"CONFIRMED"\}/);
 assert.match(read("CashierDesk.tsx"),/external_ref_reused[^\n]*was already used"\)\+": "\+number/);
 const books=read("Books.tsx"),words=read("words.ts");
 for(const x of ["IS_REVERSAL","OTHER_DOCUMENT","REVERSED","SAME_PERSON"])assert.ok(books.includes('b==="'+x+'"'),x);
 for(const [,s] of books.slice(books.indexOf("const noReversal"),books.indexOf("const cols",books.indexOf("const noReversal"))).matchAll(/return "([^"]+)";/g))assert.ok(words.includes('"'+s+'":'),"in French: "+s);
 for(const f of ["CheckPayment.tsx","Accounts.tsx"])assert.match(read(f),/"deposits\/"\+str\(\w+\.checkId\)\+"\/verification"/,f+" checks a transferred deposit like a payment");
 // One check for both screens: the checker types the statement's number, and can say the money never came.
 for(const f of ["Approvals.tsx","ReceiptsRefunds.tsx"])assert.match(read(f),/checkPaymentActs\(/,f);
 assert.doesNotMatch(read("CheckPayment.tsx"),/evidenceRef:str\(/);assert.match(read("CheckPayment.tsx"),/"\/not-received"/);
});
test("money is only added: payments, refunds, shifts and decisions are POSTs; nothing edits or deletes",()=>{
 for(const f of pages)assert.doesNotMatch(read(f),/"(PUT|PATCH|DELETE)"/,f);
 const desk=read("CashierDesk.tsx"),rr=read("ReceiptsRefunds.tsx"),sh=read("MyShift.tsx"),ap=read("Approvals.tsx");
 assert.match(desk,/call<Row>\("POST","payments",/);assert.match(desk,/"payments\/batch"/);
 assert.match(rr,/"payments\/"\+str\(p\.paymentId\)\+"\/refunds"/);assert.match(rr,/"refunds\/"\+str\(refund\.refundId\)\+"\/settle"/);
 assert.match(sh,/"shifts\/"\+str\(current\?\.shiftId\)\+"\/close"/);assert.match(sh,/expectedVersion/);
 assert.match(ap,/r\.path\+"\/decision"/);
});
test("nobody decides their own request; a refusal needs its reason",()=>{
 const ap=read("Approvals.tsx");
 assert.match(ap,/const asked=r\.requestedByMe===true\|\|r\.capturedByMe===true,alone=asked&&r\.ownDecisionAllowed===true,mine=asked&&!alone;/);assert.match(ap,/const closed=mine\?w\("You asked for it: another person decides\."\)/);
 // Two presses: choose the request, then Approve. Both buttons are closed for the person who asked, and a refusal still needs its reason.
 assert.equal((ap.match(/disabled:closed\?\?\(deciding/g)??[]).length,2);assert.match(ap,/onClick:\(\)=>\{if\(busyRef\.current\)return;/);
 assert.match(ap,/if\(!v\.n\?\.trim\(\)\)return w\("Give the reason for refusing"\);const e=await decide\("REJECT"/);
 const pl=read("PriceListPage.tsx");assert.match(pl,/const barred=r\.proposedByMe===true&&!alone;/);assert.match(pl,/disabled=\{barred\|\|!flow\.can\("m19:config_approve"\)\}/);
});
test("where the hospital allows one person, the page says so and opens the decision",()=>{
 const ap=read("Approvals.tsx"),pl=read("PriceListPage.tsx"),line="You decide your own request: this hospital allows one person";
 // Only on a request that waits, and only for a person whose job may decide it.
 assert.ok(ap.includes('{alone&&!closed&&st(r)==="Waiting"&&<Note>{w("'+line+'")}</Note>}'));
 assert.ok(pl.includes('{alone&&flow.can("m19:config_approve")&&<Note>{w("'+line+'")}</Note>}'));
 // The item itself always needs a second person: the price of a new item is not offered to its proposer.
 assert.match(pl,/alone=r\.proposedByMe===true&&r\.ownDecisionAllowed===true&&\(r\.chargeCodeStatus!=="DRAFT"\|\|r\.ownItemAllowed===true\)/);
 assert.ok(read("words.ts").includes('"'+line+'":"Vous décidez de votre propre demande : cet hôpital l’autorise à une seule personne"'));
 // No other billing setup may be approved by the person who proposed it.
 // The lists of the setup follow their own answer of the service (billing_setup_needs_second_person); accounts and taxes never carry it.
 assert.match(read("Setup.tsx"),/barred=\(r:R\)=>r\.proposedByMe===true&&!alone\(r\)/);
});
test("the drawn page is the only UI on every billing route; the older screens are deleted",()=>{
 const old=path.join(dir,"..");const bench=readFileSync(path.join(old,"BillingWorkbench.tsx"),"utf8");
 for(const [tab,page] of Object.entries({S01:"PatientAccounts",folios:"PatientAccounts",S02:"DrawnCharges",S03:"DrawnInvoices",S04:"CashierDesk",S05:"ReceiptsRefunds",S06:"ReceiptsRefunds",S07:"MyShift",approvals:"DrawnApprovals",
  ledger:"DrawnLedger",expenses:"ExpensesOrReconciliation",verify:"CheckDocument",setup:"BillingSetup",prices:"PriceListPage",reports:"DrawnReports",help:"DrawnHelp",stock:"DrawnStock"}))assert.match(bench,new RegExp("[{,\\s]"+tab+":"+page+"[,}]"),tab);
 assert.match(bench,/return <BillingFlow\.Provider value=\{flow\}><Page\/><\/BillingFlow\.Provider>;/);
 assert.doesNotMatch(bench,/useDrawnSidebar|role="tablist"|HeadSlot/);
 for(const f of ["Screens.tsx","ApprovalsScreen.tsx","ConsultationFeeQueue.tsx","DrawnInsights.tsx","DrawnKit.tsx","ExpensesReconciliationScreen.tsx","LedgerScreen.tsx","PatientFoliosScreen.tsx","PrintPreview.tsx","drawn-heads.ts","drawn.module.css"])
  assert.ok(!existsSync(path.join(old,f)),f+" is deleted");
});
test("what only the older screens could do is on the drawn pages",()=>{
 const acc=read("Accounts.tsx"),rr=read("ReceiptsRefunds.tsx"),setup=read("Setup.tsx");
 // an open account without a visit is tied to one, once, by a person who may capture charges
 assert.match(acc,/"accounts\/"\+id\+"\/visit",\{body:\{visitRef:ref\}\}/);assert.match(acc,/!linked&&link/);assert.match(acc,/str\(x\.patientId\)===patientRef/,"only this patient's visits are offered");
 // a payment without an answer is listed, never counted as received, and asked about again
 assert.match(rr,/status:"UNKNOWN_PENDING_LOOKUP"/);assert.match(rr,/status:"INITIATED"/);assert.match(rr,/"payments\/"\+str\(p\.paymentId\)\+"\/lookup"/);
 assert.match(rr,/<ReceiptCharts rows=\{read\.filter\(p=>stateOf\(p\)!=="Waiting"\)\} tick=\{tick\}\/>/);
 // services charged automatically: proposed, approved by another person, retired
 assert.match(setup,/proposeForm\("service-tariffs"/);for(const op of ["approve","retire"])assert.ok(setup.includes('step(r,"'+op+'","service-tariffs")'),op);
 // the record pages stay reachable
 assert.match(acc,/recordPath\("invoice",id\)/);assert.match(rr,/recordPath\("payment",str\(p\.paymentId\)\)/);
});
test("the cashier is told money was received only when the payment is confirmed",()=>{
 const desk=read("CashierDesk.tsx");
 assert.match(desk,/if\(str\(res\.data\.status\)==="FAILED"\)return w\("The operator refused this payment\. Nothing was taken\."\)/);
 assert.match(desk,/WAITING_FOR_OPERATOR=\["INITIATED","UNKNOWN_PENDING_LOOKUP"\]/);
 assert.match(desk,/legs\.some\(l=>str\(l\.status\)!=="CONFIRMED"\)/);
 const state=readFileSync(new URL("../apps/web/lib/billing-and-cashier/receipt-state.ts",import.meta.url),"utf8");
 assert.match(state,/WAITING=\["INITIATED","UNKNOWN_PENDING_LOOKUP"\]/);assert.match(state,/if\(WAITING\.includes\(str\(p\.status\)\)\)return "Waiting";/);
});
test("a drawn control without a backend stays drawn, disabled, with its reason for screen readers",()=>{
 const kit=read("Kit.tsx");assert.match(kit,/aria-describedby/);
 assert.match(read("CashierDesk.tsx"),/discount-requests/,"whole-bill discount is wired to the billing service");
 assert.match(read("MyShift.tsx"),/BANK_DEPOSIT/,"deposit to bank is wired to the ledger transfers");
});

// The owner's rule of 24 December 2026: one press opens the payment of that patient, filled in; one press records it.
test("taking a payment: the button opens that patient's form, filled in, and the receipt opens at the desk",()=>{
 const read=p=>readFileSync(new URL("../apps/web/components/"+p,import.meta.url),"utf8");
 const desk=read("billing-and-cashier/cx/CashierDesk.tsx"),home=read("dashboards/cashier/CashierHome.tsx"),kit=read("billing-and-cashier/cx/Kit.tsx");
 // 28 Dec 2026 (launch test C5): the "Quick actions" row, which repeated the sidebar, is gone from the home; "Take next payment" stays.
 assert.match(home,/label:t\.takeNext,icon:Play,href:nextPay/);assert.doesNotMatch(home,/t\.takePayment,nextPay/);
 assert.match(desk,/setOpen\(k\?"pay":null\)/);assert.doesNotMatch(desk,/Paying for"\),type/);
 assert.match(desk,/label:w\("Way to pay"\),type:"select",options:tenderOpts,def:usual/);assert.match(desk,/label:w\("Cash received"\),type:"money" as const,def:dueText/);
 // 28 Dec 2026: the receipts of one payment for several bills open one after the other, so the desk prints from its list of receipts to open.
 assert.match(desk,/receipt\.print\("payments\/"\+next\+"\/receipt\/print"/);assert.match(kit,/open===a\.id&&a\.kind!=="p"\?null:a\.id/);
});
// 25 Dec 2026: the money forms open ready to confirm; nothing is asked that the system knows.
test("a bill or a shift of an earlier day shows its day, and an invoice number says what it is",()=>{
 const desk=read("CashierDesk.tsx");
 assert.match(desk,/f\.when\(myShift\.openedAt\)/);assert.match(desk,/f\.when\(g\.lead\.createdAt/);assert.match(read("MyShift.tsx"),/f\.when\(current\.openedAt\)/);
 assert.match(desk,/w\("Invoice"\)\+" "\+str\(g\.lead\.invoiceNumber\)/);   // 28 Dec 2026: a row is a patient (g), named by its first bill
});
test("cashier desk: while it is read, no shift is called closed and nothing is called empty",()=>{
 const desk=read("CashierDesk.tsx");
 assert.match(desk,/shiftRead\?w\("Closed"\):"—"/);assert.match(desk,/info:!shift&&shiftRead\?/);assert.match(desk,/debt\.data\?w\("Nothing to show\."\):w\("Loading…"\)/);
});
test("direct payment and pay back: the way, the exact cash and the slip are filled in",()=>{
 const desk=read("CashierDesk.tsx"),rr=read("ReceiptsRefunds.tsx"),dep=read("Deposits.tsx"),words=read("words.ts");
 assert.match(desk,/def:usualWay\}/);assert.equal((desk.match(/toMinor\(\(v\.got\?\?""\)\.trim\(\)\|\|v\.amt,dec\)/g)||[]).length,2,"no cash typed = the exact amount");
 assert.match(rr,/def:paidCash&&p\.receiptNumber!=null\?receiptNo\(p\.receiptNumber\):undefined/);assert.match(dep,/type:"text",def:slip\}/);
 assert.match(words,/"Money is given back the way it was paid\."/);
});
test("every cashier page shows the money of the day as My shift counts it: payments and deposits, and what was given back",async()=>{
 const {totalsOf,mainTotals,receiptsToday}=await import("../apps/web/lib/billing-and-cashier/totals.ts");
 const one={currency:"XAF",todayMinor:5000,todayReceipts:1,todayDepositsMinor:3000,todayDepositReceipts:2,todayGivenBackMinor:1000,byDay:[{day:"2026-12-25",amountMinor:5000,depositsMinor:3000}],depositsByTender:[{tenderCode:"CASH",amountMinor:3000,receipts:2}]};
 const [t]=totalsOf({currencies:[one]});
 assert.equal(t.receivedMinor,8000);assert.equal(t.givenBackMinor,1000);assert.equal(receiptsToday([t]),3);assert.equal(t.byDay[0].amountMinor,8000,"the bar of today is the figure of today");
 assert.deepEqual(t.depositsByTender,[{tenderCode:"CASH",amountMinor:3000}]);
 assert.equal(mainTotals(totalsOf({currencies:[{currency:"EUR",todayReceipts:2},one]})).currency,"XAF","deposits count when the main currency is chosen");
 assert.equal(totalsOf({currencies:[{currency:"XAF",todayMinor:5000,todayReceipts:1}]})[0].receivedMinor,5000,"an answer without deposits still reads");
 for(const f of ["CashierDesk.tsx","Reports.tsx"]){assert.match(read(f),/receivedMinor\?\?0/,f);assert.match(read(f),/w\("Given back"\)/,f);assert.doesNotMatch(read(f),/todayMinor/,f);}
 for(const f of ["ReceiptsRefunds.tsx","Reports.tsx"])assert.match(read(f),/depositsByTender/,f);
 assert.match(read("words.ts"),/"Given back":"Rendu"/);
 const schema=JSON.parse(readFileSync(new URL("../contracts/openapi/medicuria-operations-m19-billing-v1.json",import.meta.url),"utf8")).components.schemas.PaymentTotals.properties.currencies.items;
 for(const k of ["todayDepositsMinor","todayDepositReceipts","todayGivenBackMinor","depositsByTender"])assert.ok(schema.required.includes(k)&&schema.properties[k],k);
 assert.ok(schema.properties.byDay.items.properties.depositsMinor);
});
test("the payment form opens only when the ways to pay are known, and charts name the money as the pages do",()=>{
 const desk=read("CashierDesk.tsx");assert.match(desk,/open==="pay"&&!tenders\.known\?null:open/);assert.equal((desk.match(/<DeskPanel /g)||[]).length,1);
 assert.match(read("ReceiptsRefunds.tsx"),/unit=\{currencyName\(cur\)\}/);assert.equal((read("Reports.tsx").match(/unit=\{currencyName\(cur(Today)?\)\}/g)||[]).length>=4,true);
});
test("the desk names automatic charges, an approved exemption and a discount that comes too late",()=>{
 const desk=read("CashierDesk.tsx");assert.match(desk,/autoReady&&readyCharge\(c\)/);assert.match(desk,/Exemption approved: the patient goes on without paying\./);assert.match(desk,/toIssue\?undefined:w\("This bill is already issued/);assert.match(desk,/The deposit is saved, but its receipt was not printed\./);
 assert.equal((read("CheckDocument.tsx").match(/numberOf\((hit|x)\)/g)||[]).length,2);
});
// Changed 28 Dec 2026 (launch test C8, NW11): a patient with two bills is one row with one payment, no longer two rows with "Open the other bill".
test("a patient with two bills is counted once and is one row with all the bills; Close never covers the name",()=>{
 const desk=read("CashierDesk.tsx");assert.match(desk,/String\(patients\?\?unpaid\.total\)/);assert.match(desk,/billsByPatient\(rows,rowOf\)/);assert.match(desk,/All bills of this patient/);assert.doesNotMatch(desk,/others=\{otherBills\(r\)\}/);
 assert.match(read("cx-overrides.css"),/\.cx-panel \{\s*padding-top: 62px/);
});
test("the cashier desk reads everyone who waits, so the search finds the last arrival",()=>{
 assert.match(read("CashierDesk.tsx"),/usePaged\("worklists\/unpaid",\{\},\[tick\],1000\)/);
});
test("the help and the shift page say what the cashier really does at the end of the day",()=>{
 assert.match(read("Help.tsx"),/My shift → Count and close/);assert.match(read("words.ts"),/"My shift → Count and close":"Mon poste → Compter et clôturer"/);assert.match(read("MyShift.tsx"),/alone\|\|!current\?"Open, take payments, count and close\."/);
});
