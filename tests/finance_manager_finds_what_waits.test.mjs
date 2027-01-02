// Browser walk of 25 December 2026, finance manager and billing officer: a price change that could not be approved, counts that opened the whole
// list, a list that said "Nothing here" while it was still being read, and refusals shown as a code.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {REFUSALS,REFUSALS_FR,refusalWords} from "../apps/web/components/billing-and-cashier/cx/refusal-words.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const cx=f=>read("apps/web/components/billing-and-cashier/cx/"+f);

test("approving a changed price ends the old one in the same step, on the web and on both phone pages; refusing sends no such thing",()=>{
 assert.match(cx("PriceListPage.tsx"),/op==="approve"\?\{body:\{replacesCurrent:true\}\}:undefined/);
 assert.match(read("apps/workforce-mobile/src/drawn/wire/money/finance.ts"),/yes \? \{ replacesCurrent: true \} : \{\}/);
 assert.match(read("apps/workforce-mobile/src/doctor/adminApi.ts"),/\/approve`, \{ replacesCurrent: true \}/);
});
test("a new price starts today unless another day is chosen, by the hospital's clock",()=>{
 const p=cx("PriceListPage.tsx");
 assert.match(p,/label:w\("Starts on"\),type:"date",def:facilityToday\(\)/);
 // At once when it is today: the start of the day would be before a price that was set this morning.
 assert.match(p,/day===facilityToday\(\)\?new Date\(\)\.toISOString\(\):facilityInstant\(day,"00:00"\)/);
 assert.doesNotMatch(p,/v\.from\+"T00:00:00Z"/);
});
test("nobody approves their own price unless the hospital allows it, and a job without the right is told so and not that it proposed the price",()=>{
 const p=cx("PriceListPage.tsx");
 assert.match(p,/disabled=\{barred\|\|!flow\.can\("m19:config_approve"\)\} reason=\{barred\?w\("You proposed it: another person approves"\):w\("Your job does not approve prices\."\)\}/);
});
test("each count on Approvals opens the entries it counted",()=>{
 const a=cx("Approvals.tsx");
 for(const x of ["invoice-review-and-issue?view=draft","invoice-review-and-issue?view=disputed",'"&view=proposed"','"?view="+setupAt'])assert.ok(a.includes(x),x);
 assert.match(cx("Accounts.tsx"),/startChip=\{\(\{draft:"Draft",disputed:"Disputed"\}/);
 assert.match(cx("PriceListPage.tsx"),/if\(view==="proposed"\)setChip\(PROPOSED\)/);assert.match(cx("Setup.tsx"),/if\(asked\)\{setKind\(asked\);setChip\("Proposed"\);\}/);
});
test("a list that is still being read never says that it is empty",()=>{
 const acc=cx("Accounts.tsx");
 assert.equal([...acc.matchAll(/<List label=\{w\("(?:Patient accounts|Charges|Invoices)"\)\} loading=/g)].length,3);
 assert.match(cx("Approvals.tsx"),/<List label=\{w\("Approvals"\)\} loading=/);
});
test("a service charged automatically that waits for approval stands first in its long list",()=>{
 assert.match(cx("Setup.tsx"),/autoWaiting=useCursorList\("config\/service-tariffs\/page",\{status:"DRAFT"\}/);assert.match(cx("Setup.tsx"),/autoRows=\[\.\.\.autoWaiting\.rows,/);
});
test("a refusal in Billing setup is shown as a refusal, not as something done",()=>{
 assert.match(cx("Setup.tsx"),/if\(!x\.ok\)\{toast\.fail\(refusal\(w,x\.code\)\);return;\}done\(w\("Saved"\)\);/);
});
test("the refusals are said in English and French, with or without a detail after the code",()=>{
 for(const [code,[en,fr]] of Object.entries(REFUSALS)){assert.ok(en&&fr&&en!==fr,code);assert.equal(REFUSALS_FR[en],fr,code+": one English sentence, one French sentence");assert.doesNotMatch(en+fr,/_/,code);}
 assert.equal(refusalWords("period_locked:2026-11"),REFUSALS["period_locked:"][0]);
 assert.equal(refusalWords("self_approval_refused"),REFUSALS.self_approval_refused[0]);
 assert.equal(refusalWords("something_new"),undefined);
 assert.match(cx("CashierDesk.tsx"),/m\[code\]\?\?refusalWords\(code\)/);assert.match(cx("words.ts"),/\.\.\.REFUSALS_FR/);
});
test("every code in the list is one the service really sends",()=>{
 const dir=new URL("../services/operations-core/src/main/java/org/medicuria/operations/billing/",import.meta.url);
 const java=readdirSync(dir).filter(f=>f.endsWith(".java")).map(f=>readFileSync(new URL(f,dir),"utf8")).join("\n");
 // The database's own refusals (m19_…) are passed on by the service as they are.
 // "invalid_:" stands for every "invalid_"+field of the service that has no sentence of its own.
 assert.deepEqual(Object.keys(REFUSALS).filter(c=>!c.startsWith("m19_")&&!java.includes(c==="invalid_:"?'bad("invalid_"+':'"'+c)),[]);
 assert.equal(refusalWords("invalid_reason"),REFUSALS["invalid_:"][0]);
});
test("the list of refunds says for whom and by whom, as every other list of requests",()=>{
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/billing/CashierService.java");
 const sql=java.slice(java.indexOf("public List<Map<String,Object>> refunds("),java.indexOf("private Map<String,Object> lockRefund"));
 assert.match(sql,/AS \\"requestedByMe\\"/);assert.match(sql,/AS \\"patientRef\\"/);assert.match(sql,/a\.actor\(\),a\.cell\(\),a\.facility\(\),status,status/);
});
test("invoices: from the 51st invoice on, drafts, unpaid and disputed ones are still counted and found",()=>{
 const a=cx("Accounts.tsx");
 for(const x of ['usePaged("invoices",{status:"DRAFT"},[tick],200)','usePaged("invoices",{status:"ISSUED"},[tick],200)','useGet<R[]>("disputes",undefined,[tick])','String(openIds.length)'])assert.ok(a.includes(x),x);
 assert.doesNotMatch(a,/v:list\.more\.has\?"—"/);
});
test("approvals: what waits stands first",()=>assert.match(cx("Approvals.tsx"),/rows\.sort\(\(x,y\)=>Number\(str\(y\.status\)==="REQUESTED"\)-Number\(str\(x\.status\)==="REQUESTED"\)\)/));
test("a charge step pressed before the account is read reads the version first, instead of being refused",()=>{
 const a=cx("Accounts.tsx");assert.match(a,/const v=async\(\)=>\{if\(ch\.version!=null\)return numv\(ch\.version\);/);
 assert.equal((a.match(/expectedVersion:await v\(\)/g)??[]).length,3);
});
test("credit or exemption: the opened account is filled in, and an account found by the search can be chosen",()=>{
 const a=cx("Accounts.tsx");assert.ok(a.includes("<FolioExtras accounts={seen} chosen={sel}"));assert.ok(a.includes("options:acctOpts,def:openAcct}"));
});
test("a job without the print right sees closed print buttons with the reason, and no refusal shows its bare code",()=>{
 for(const page of ["Books.tsx","MyShift.tsx","Reports.tsx"])assert.ok(cx(page).includes('const noPrint=flow.can("m19:print")?undefined:w("Your job does not print these papers.")'),page);
 assert.doesNotMatch(cx("Books.tsx"),/disabled=\{pr\.busy\}/);assert.match(cx("MyShift.tsx"),/label=\{w\("Reprint"\)\}[^/]*\/>\} disabled=\{!!noPrint\} reason=\{noPrint\}/);
 assert.match(cx("words.ts"),/"Your job does not print these papers\.":"Votre poste/);assert.match(cx("refusal-words.ts"),/capability_denied:\["Your job does not allow this step/);
});
test("the ledger counts the accounts of the ways to pay as money held",()=>assert.ok(cx("Books.tsx").includes('r.cls==="5"||isMoney.has(r.code)')));
test("no 36-sign reference in Billing setup or in the recent documents, and each document says what it is",()=>{
 assert.match(cx("CheckDocument.tsx"),/const shortRef=/);assert.ok(cx("CheckDocument.tsx").includes('w(NAME[str(x.docCode)])+" ":""}{numberOf(x)}'));
 assert.ok(!cx("Setup.tsx").includes('· {str(r.source_code??"")}'));
});
test("Retire asks before it acts, in every list of Billing setup",()=>{
 const setup=cx("Setup.tsx"),fee=cx("ConsultationFee.tsx");
 assert.equal((setup.match(/<RetireAsk /g)??[]).length,2);assert.equal((fee.match(/<RetireAsk /g)??[]).length,1);
 assert.doesNotMatch(setup+fee,/<Btn label=\{w\("Retire"\)\}/);assert.match(cx("words.ts"),/"It is not used any more from now on\./);
});
test("the ledger of one account is read with its running balance, through the proxy",async()=>{
 const {isAllowed}=await import("../apps/web/lib/billing-and-cashier/proxy-policy.ts");
 assert.equal(isAllowed("GET","ledger/movements/PPH-REV-PHARMACY"),true);assert.equal(isAllowed("POST","ledger/movements/PPH-REV-PHARMACY"),false);
 assert.equal(isAllowed("GET","ledger/movements/a/b"),false);
});
test("the hours of today count deposits like the day does",async()=>{
 const {totalsOf}=await import("../apps/web/lib/billing-and-cashier/totals.ts");
 assert.equal(totalsOf({currencies:[{currency:"XAF",byHour:[{hour:9,amountMinor:500,depositsMinor:300}]}]})[0].byHour[0].amountMinor,800);
});
test("supplier bills nobody has approved are counted on Approvals and open as drafts",()=>{
 assert.match(cx("Approvals.tsx"),/"Supplier bills to approve"/);assert.match(cx("Approvals.tsx"),/tab=expenses&view=draft/);
 assert.match(cx("Books.tsx"),/^import .*\buseStartView\b.* from "\.\/data";/m);
 assert.match(cx("Books.tsx"),/startChip=\{startView==="draft"\?"Draft":undefined\}/);
});
test("with several drawers waiting, the one to count can be chosen, and what was handed over stands first",()=>{
 const m=cx("MyShift.tsx");
 assert.match(m,/offered\.length>1&&<Card title=\{w\("Choose the shift to count"\)\}/);assert.match(m,/s\.canClose===true\)\.sort\(/);
 assert.match(cx("words.ts"),/"Choose the shift to count":"Choisissez/);assert.match(cx("words.ts"),/"Handed over":"/);
});
test("Billing setup lets the ledger account be chosen, not typed from memory",()=>{
 const s=cx("Setup.tsx");assert.match(s,/options:isAccount\(f\.name\)\?accounts/);assert.match(s,/label\.toLowerCase\(\),accounts,/);
});
test("Billing setup says which posting roles have no account yet",()=>{
 assert.match(cx("Setup.tsx"),/rolesLeft\.length>0&&<Note tone="warn">/);assert.match(cx("words.ts"),/"No account chosen yet, so the steps that need it are refused:":"Aucun/);
});
test("a missing posting account closes the form before money is taken; a list that was not read closes nothing",async()=>{
 const {accountMissing,ACCOUNT_MISSING}=await import("../apps/web/lib/billing-and-cashier/posting-account.ts");
 const receivable={role:"PATIENT_RECEIVABLE",status:"ACTIVE"};
 assert.equal(accountMissing([receivable],"PATIENT_DEPOSITS"),true);assert.equal(accountMissing([],"SUPPLIER_PAYABLE"),true);
 assert.equal(accountMissing([{role:"PATIENT_DEPOSITS",status:"DRAFT"}],"PATIENT_DEPOSITS"),true,"proposed is not approved");
 assert.equal(accountMissing([{role:"PATIENT_DEPOSITS",status:"ACTIVE"}],"PATIENT_DEPOSITS"),false);assert.equal(accountMissing(undefined,"PATIENT_DEPOSITS"),false);
 for(const x of Object.values(ACCOUNT_MISSING)){assert.match(x,/Billing setup, under System accounts/);assert.ok(cx("words.ts").includes('"'+x+'":"'),x);}
 // Deposit on the desk, direct payment, deposit on an account: the words are shown and saving is off.
 assert.equal((cx("CashierDesk.tsx").match(/disabled:noDeposits/g)??[]).length,2);assert.equal((cx("CashierDesk.tsx").match(/info:noDeposits/g)??[]).length,2);
 assert.match(cx("Accounts.tsx"),/disabled:noDeposits,info:noDeposits\?\?/);assert.match(cx("Books.tsx"),/disabled:noSupplier,info:noSupplier\?\?/);
 assert.match(read("apps/workforce-mobile/src/drawn/wire/money/cashier.ts"),/await advancesAccount\(ctx\); return METHOD\.options/);
});
test("the director reads why a supplier bill or a price cannot be approved",()=>{
 const f=read("apps/web/components/analytics/director/Forms.tsx");
 assert.match(f,/code\.startsWith\("posting_account_not_configured"\)/);assert.match(f,/charge_code_not_active:\[/);
 assert.match(read("services/operations-core/src/main/java/org/medicuria/operations/billing/M19ApprovalsSource.java"),/tp\.status='DRAFT' AND cc\.status='ACTIVE'/);
});
test("a transfer never received is in no sum of money received, and the daily report counts deposits",()=>{
 const j=f=>read("services/operations-core/src/main/java/org/medicuria/operations/billing/"+f);
 assert.equal((j("CashierService.java").match(/\+ARRIVED_(PAYMENT|DEPOSIT)/g)??[]).length,7);
 // The takings of a chosen period leave it out as today's do: payments, deposits and the money given back.
 const period=j("CashierService.java").split("totals(OperationWorkflow.Actor a,int days,String from,String to)")[1];
 assert.match(period,/String where="[^"]*"\+ARRIVED_PAYMENT;\s+String kept="[^"]*"\+ARRIVED_DEPOSIT;/);assert.match(period,/String back="[^"]*IS DISTINCT FROM 'NOT_RECEIVED'/);
 assert.equal((j("M19MoneyFigures.java").match(/CashierService\.ARRIVED_/g)??[]).length,6);assert.equal((j("M19MoneyFigures.java").match(/IS DISTINCT FROM 'NOT_RECEIVED'/g)??[]).length,5);
 assert.match(j("BillingPrintService.java"),/e\.getValue\(\)\[0\]\+e\.getValue\(\)\[2\]-e\.getValue\(\)\[1\]/);
});
test("the notes written with a charge are accepted by the service, kept with it and shown again",()=>{
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/billing/BillingService.java"),web=cx("Accounts.tsx");
 // Every field the form sends is one the service takes: an unknown one is refused, and the charge with it.
 const sent=web.match(/call\("POST","charges",\{body:\{([^}]*)\}/)[1].split(",").map(x=>x.split(":")[0].trim()),taken=java.match(/capture\(Cmd c[\s\S]*?Body\.of\(raw,([^)]*)\)/)[1];
 for(const k of sent)assert.ok(taken.includes('"'+k+'"'),k+" is accepted");
 const doc=JSON.parse(read("contracts/openapi/medicuria-operations-m19-billing-v1.json")).paths["/api/v1/operations/M19/billing/charges"].post.requestBody.content["application/json"].schema;
 assert.deepEqual(Object.keys(doc.properties).sort(),[...sent].sort());
 assert.match(java,/b\.optText\("notes",240\)/);assert.match(web,/str\(ch\.notes\)\?\[\[w\("Notes"\)/);assert.match(cx("words.ts"),/"Notes: at most 240 characters":"Notes : 240 caractères au plus"/);
});
test("each waiting thing has its next step: draft an account's invoice, open the bill of a request, print a slip or a closed reconciliation",()=>{
 const a=cx("Accounts.tsx"),p=cx("Approvals.tsx"),b=cx("Books.tsx");
 // One form for the draft invoice, on the account and in "Not yet invoiced"; never offered there while a charge still has to be posted.
 assert.equal(a.split('"/interim-bill"').length-1,1);
 assert.match(a,/if\(str\(r\.status\)!=="POSTED"\)m\[k\]\.toPost=true;/);
 assert.match(a,/flow\.can\("m19:invoice"\)&&<td>\{!x\.toPost&&<Actions items=\{\[draft\(/);
 assert.match(a,/recordPath\("invoice",str\(i\.invoiceId\)\)/);
 assert.match(p,/r\.kind==="Refund"\?recordPath\("payment",str\(r\.paymentId\)\)/);assert.match(p,/r\.kind==="Credit note"\|\|r\.kind==="Payer share"\?recordPath\("invoice",str\(r\.subjectId\)\)/);
 // The petty cash voucher keeps its one drawn button; a closed reconciliation and a transfer print with the print right only.
 assert.match(b,/str\(r\.kind\)!=="PETTY_CASH"&&<Btn label=\{w\("Print"\)\}[^\n]*disabled=\{pr\.busy\|\|!!noPrint\}[^\n]*"print\/transfer-slips\/"/);
 assert.match(b,/st\(r\)==="Closed"&&<Row><Btn label=\{w\("Print"\)\}[^\n]*disabled=\{pr\.busy\|\|!!noPrint\}[^\n]*"print\/bank-reconciliation-statements\/"/);
 for(const x of ["vendorBillNumber","billDate","categoryName","paymentRef"])assert.ok(b.includes("e."+x),x);
});
