// Who pays a supplier bill, who carries cash to the bank and who locks a month: the hospital picks the jobs (M19 supplier_bill_payer,
// cash_banking_by, month_lock_by), and a month is locked or opened again by two people (V1880). Source-level: the PostgreSQL rules are in
// ExpensePgTest.theHospitalPicksWhoPaysAndTheOneWhoRecordedOrApprovedNeverPays, LedgerReportPgTest.theCountedCashOfAClosedShiftIsBankedOnceByAPickedPerson
// and LedgerReportPgTest.aMonthIsLockedByTwoPickedPeopleAndOpenedAgainWithAReasonAndASecondPerson.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {isAllowed} from "../apps/web/lib/billing-and-cashier/proxy-policy.ts";
import {NAV_CONDITIONS,conditionsOf,hiddenByCondition} from "../apps/web/lib/app-shell/nav-conditions.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const B="services/operations-core/src/main/java/org/medicuria/operations/";
const hands=read(B+"billing/MoneyHands.java"),expenses=read(B+"billing/ExpenseService.java"),ledger=read(B+"billing/LedgerReportService.java");
const asks=read(B+"billing/CorrectionRequestService.java"),cashier=read(B+"billing/CashierService.java"),specs=read(B+"FacilitySettings.java");
const mig=read("services/operations-core/db/migration/V1880__m19_who_pays_who_banks_and_the_month_lock.sql");
const undo=read("services/operations-core/db/undo/U1880__m19_who_pays_who_banks_and_the_month_lock.sql");
const contract=JSON.parse(read("contracts/openapi/medicuria-operations-m19-billing-v1.json")).paths;
const settings=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json"));
const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json")).drawn;
const books=read("apps/web/components/billing-and-cashier/cx/Books.tsx"),shift=read("apps/web/components/billing-and-cashier/cx/MyShift.tsx");
const words=read("apps/web/components/billing-and-cashier/cx/words.ts"),refusals=read("apps/web/components/billing-and-cashier/cx/refusal-words.ts");
const P="/api/v1/operations/M19/billing/";
const uuid="11111111-1111-4111-8111-111111111111";
const all=s=>(Array.isArray(s)?s:s.settings??Object.values(s)).flat?.()??[];
const setting=key=>all(settings).find(x=>x?.key===key&&x?.module==="M19");

test("the three picks and the two rules are registered settings with their shipped values and a topic",()=>{
 for(const [key,shipped] of [["supplier_bill_payer","CASHIER,FINANCE_MANAGER"],["cash_banking_by","CASHIER,FINANCE_MANAGER"],["month_lock_by","FINANCE_MANAGER"]]){
  const s=setting(key);assert.ok(s,key);assert.equal(s.type,"TEXT");assert.equal(s.default,shipped);
  assert.match(JSON.stringify(s),/Who may pay, bank and lock the month/);
  assert.match(specs,new RegExp('SettingSpec\\.text\\("'+key+'"[^;]*?"'+shipped+'",40,'));
 }
 for(const key of ["supplier_bill_payer_separate","month_lock_second_person"]){
  const s=setting(key);assert.ok(s,key);assert.equal(s.default,1);assert.equal(s.approval,"two-person");
  assert.match(specs,new RegExp('"M19/'+key+'"'),"changed by two people");
 }
 // The service and the setting accept the same jobs. There is no chief cashier job today, so it is not offered.
 const form='(CASHIER|FINANCE_MANAGER|DIRECTOR)';
 assert.ok(hands.includes('JOB="'+form+'"'));assert.ok(specs.includes('"'+form+'(,'+form+'){0,2}"'));
 assert.doesNotMatch(hands+specs,/CHIEF_CASHIER/);
});

test("a job is told from the verified rights, and the pick opens the step only",()=>{
 assert.match(hands,/p\.contains\("m19:cashier"\)\)out\.add\("CASHIER"\)/);
 assert.match(hands,/p\.contains\("m19:finance_manager"\)\)out\.add\("FINANCE_MANAGER"\)/);
 assert.match(hands,/else if\(p\.contains\("m19:cash_bank_read"\)\)out\.add\("DIRECTOR"\)/);
 assert.match(hands,/BillingException\.denied\("not_picked:"\+key\)/);
 // Paying: picked, not the recorder, signer or approver, and cash only out of the payer's own open shift (CashDrawer.takeOut is unchanged).
 const pay=expenses.slice(expenses.indexOf("public Map<String,Object> pay("));
 assert.match(pay,/MoneyHands\.require\(core,a,MoneyHands\.PAYER\)/);
 assert.match(pay,/payer_recorded_or_approved/);assert.match(pay,/m19_expense_signatures/);
 assert.match(pay,/"CASH"\.equals\(tt\.getFirst\(\)\.get\("kind"\)\)\?CashDrawer\.takeOut\(core,a,currency,total\):null/);
 assert.doesNotMatch(pay,/require\("m19:cashier"\)/);
 // Opening a shift and taking payments still need the cashier's right: the pick gives nobody a drawer.
 assert.match(cashier,/a\.require\("m19:cashier"\)/);assert.doesNotMatch(cashier,/MoneyHands\.(PAYER|MONTH)/);
 // The reads say what the person may do and why not.
 for(const k of ["canPay","payClosedReason","canPayCash","canPayBills"])assert.ok(expenses.includes('"'+k+'"'),k);
 for(const k of ["canBank","bankClosedReason","bankedMinor"])assert.ok(cashier.includes(k),k);
 for(const k of ["canMove","canLock","canDecide","secondPerson"])assert.ok(ledger.includes(k),k);
});

test("the counted cash of a closed shift is banked once, by a picked person, never more than counted",()=>{
 const move=ledger.slice(ledger.indexOf("void mayMove("),ledger.indexOf("/** Recent treasury transfers"));
 assert.match(move,/MoneyHands\.require\(core,a,MoneyHands\.BANKING\)/);
 for(const code of ["shift_of_another_cashier","invalid_closedShiftId","shift_not_closed","shift_already_banked","more_than_counted"])assert.ok(move.includes(code),code);
 assert.match(move,/if\(!asked\)mayMove\(a,closedShiftId\)/);
 // A transfer that waits for a second person is checked when it is asked, and carried out as the asker.
 assert.match(asks,/ledger\.mayMove\(a,b\.optUuid\("closedShiftId"\)\)/);assert.match(asks,/ledger\.transferMoney\(step,body,true\)/);
 assert.match(mig,/CREATE UNIQUE INDEX m19_transfers_banked_once[^;]*banked_shift_id\) WHERE banked_shift_id IS NOT NULL/);
 assert.match(mig,/s\.status='CLOSED' AND s\.currency=NEW\.currency AND s\.counted_cash_minor IS NOT NULL AND NEW\.amount_minor<=s\.counted_cash_minor/);
 assert.match(mig,/banked_shift_id IS NULL OR \(shift_id IS NULL AND kind='BANK_DEPOSIT'\)/);
 const op=contract[P+"ledger/transfers"].post;
 assert.ok("closedShiftId" in op.requestBody.content["application/json"].schema.properties);
 assert.equal(op["x-picked-job-setting"],"M19 cash_banking_by");
});

test("the database holds the payer rule from its stamp on the bill",()=>{
 assert.match(mig,/NEW\.payer_single_person_allowed:=medicuria_operations\.hospital_setting\(NEW\.cell_id,NEW\.facility_id,'M19','supplier_bill_payer_separate',1\)=0/);
 assert.match(mig,/CHECK\(paid_by IS NULL OR payer_single_person_allowed OR \(paid_by<>created_by AND \(approved_by IS NULL OR paid_by<>approved_by\)\)\) NOT VALID/);
 assert.match(undo,/DROP CONSTRAINT m19_expense_payer_is_another,DROP COLUMN payer_single_person_allowed/);
 assert.equal(contract[P+"expenses/{id}/pay"].post["x-picked-job-setting"],"M19 supplier_bill_payer");
});

test("a month is locked by a step another person confirms, and opened again only with a reason and two people",()=>{
 for(const [path,method] of [["ledger/periods","lockPeriod"],["ledger/periods/reopen","reopenPeriod"],["ledger/period-steps/{id}/decision","decidePeriodStep"]]){
  const op=contract[P+path].post;assert.equal(op["x-java-service-method"],"ledger."+method);assert.equal(op["x-picked-job-setting"],"M19 month_lock_by");
  const body=ledger.slice(ledger.indexOf("public Map<String,Object> "+method+"("));
  assert.match(body.slice(0,body.indexOf("\n }")),/MoneyHands\.require\(core,a,MoneyHands\.MONTH\)/,method);
 }
 assert.deepEqual(Object.keys(contract[P+"ledger/periods/reopen"].post.requestBody.content["application/json"].schema.properties).sort(),["period","reason"]);
 assert.match(ledger,/if\(a\.actor\(\)\.equals\(r\.get\("asked_by"\)\)\)throw BillingException\.denied\("maker_checker_violation"\)/);
 // Opening again never reads the setting of the lock: it always waits.
 const reopen=ledger.slice(ledger.indexOf("public Map<String,Object> reopenPeriod("),ledger.indexOf("public Map<String,Object> decidePeriodStep("));
 assert.doesNotMatch(reopen,/MONTH_SECOND|carryOut/);assert.match(reopen,/b\.text\("reason",240\)/);
 // A month opened again accepts entries; a locked one refuses them, in the ledger and in the stores import.
 assert.match(ledger,/period=\? AND reopened_at IS NULL/);
 assert.match(read(B+"billing/StoresJournalImportService.java"),/period=\? AND reopened_at IS NULL/);
 // The database: two people (one only for a lock, by the stamp), a reason to open again, and no change of a month without its confirmed step.
 assert.match(mig,/CHECK\(decided_by IS NULL OR decided_by<>asked_by OR \(kind='LOCK' AND single_person_allowed\)\)/);
 assert.match(mig,/CHECK\(kind='LOCK' OR length\(btrim\(reason\)\)>0\)/);
 assert.match(mig,/NEW\.single_person_allowed:=NEW\.kind='LOCK' AND medicuria_operations\.hospital_setting\(NEW\.cell_id,NEW\.facility_id,'M19','month_lock_second_person',1\)=0/);
 assert.match(mig,/q\.kind=wanted AND q\.status='CONFIRMED' AND q\.decided_at>=transaction_timestamp\(\)/);
 assert.match(mig,/IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_ledger_period_locked_forever'/);
 assert.match(mig,/FORCE ROW LEVEL SECURITY/);
});

test("the proxy lets the new steps through and nothing beside them",()=>{
 assert.equal(isAllowed("POST","ledger/periods/reopen"),true);
 assert.equal(isAllowed("POST","ledger/period-steps/"+uuid+"/decision"),true);
 assert.equal(isAllowed("POST","ledger/period-steps/x/decision"),false);
 assert.equal(isAllowed("GET","ledger/periods/reopen"),false);
 assert.equal(isAllowed("DELETE","ledger/periods"),false);
});

test("the menus: Approvals for the billing officer, Expenses for a cashier or billing officer only when picked to pay",()=>{
 const items=k=>nav[k].sections.flatMap(s=>s.items);
 for(const k of ["R26","JOB-BILLINGANDINSURANCEOFFICER"]){
  assert.ok(items(k).some(i=>i.en==="Approvals"&&i.href.endsWith("tab=approvals")&&!i.when),k);
  assert.ok(items(k).some(i=>i.en==="Expenses"&&i.when==="paysSupplierBills"),k);
 }
 const cash=items("R25");
 assert.ok(cash.some(i=>i.en==="Expenses"&&i.when==="paysSupplierBills"));assert.ok(!cash.some(i=>i.en==="Approvals"));
 // The finance manager keeps Expenses whatever the pick: the page says why a button is closed.
 assert.ok(items("JOB-FINANCEMANAGER").some(i=>i.en==="Expenses"&&!i.when));
 assert.deepEqual(conditionsOf(nav.R25),["paysSupplierBills"]);
 const c=NAV_CONDITIONS.paysSupplierBills;
 assert.equal(c.read,"/api/billing-and-cashier/proxy/expenses?limit=1");
 assert.equal(c.holds({canPayBills:true}),true);assert.equal(c.holds({canPayBills:false}),false);assert.equal(c.holds({}),false);
 const line=cash.find(i=>i.en==="Expenses");
 assert.equal(hiddenByCondition(line,null),true,"hidden until answered");assert.equal(hiddenByCondition(line,{paysSupplierBills:true}),false);
});

test("the pages close the button with the reason the service gave, in English and French",()=>{
 assert.match(books,/str\(e\.payClosedReason\)==="NOT_PICKED"/);assert.match(books,/str\(e\.payClosedReason\)==="OWN_BILL"/);
 assert.match(books,/e\.canPayCash!==false\|\|str\(x\.kind\)!=="CASH"/,"a person without a drawer is not offered cash");
 assert.match(books,/transfers\.data\?\.canMove===false/);assert.match(books,/periods\.data\?\.canLock/);
 assert.match(books,/"ledger\/periods\/reopen"/);assert.match(books,/"ledger\/period-steps\/"\+str\(st\.stepId\)\+"\/decision"/);
 assert.match(books,/p\.locked!==false/,"a month opened again is shown open");
 assert.match(shift,/closedShiftId:str\(s\.shiftId\)/);assert.match(shift,/s\.canBank===true/);assert.match(shift,/moves\.data\?\.canMove===false/);
 for(const en of ["Your job is not picked for this step. The control panel says who may.","You recorded or approved this bill: another person pays it.","Open a month again",
  "Sent. Another person must confirm.","Carry counted cash to the bank","Cash still to carry to the bank","More than was counted in this shift.","Locks and openings asked"]){
  assert.ok(words.includes(JSON.stringify(en)+":"),en);
 }
 for(const code of ['"not_picked:"',"payer_recorded_or_approved","shift_of_another_cashier","shift_already_banked","more_than_counted","shift_not_closed","period_step_waiting","period_not_locked"])
  assert.ok(refusals.includes(code+":["),code);
});
