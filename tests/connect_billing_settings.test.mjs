// The billing pages follow the payment rule and the settings the hospital chose in the control panel (owner, 27 December 2026).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {clearanceStart,coverageKinds} from "../apps/web/lib/billing-and-cashier/clearance-now.ts";
import {ageLabels,agesOf,owedByAge,shortestReference} from "../apps/web/lib/billing-and-cashier/hospital-choices.ts";
import {CONFIG_FIELDS} from "../apps/web/lib/billing-and-cashier/i18n.ts";
const read=p=>readFileSync(new URL("../apps/web/components/"+p,import.meta.url),"utf8");
const NOW={status:"ACTIVE",routine_check:true,accept_insurance:true,accept_credit:false,accept_exemption:true,max_coverage_days:30,credit_currency:"XAF",max_credit_minor:50000};
test("a new payment rule starts from the rule in force, so a refusal of credit or a ceiling is not lost",()=>{
 const start=clearanceStart([{status:"RETIRED",accept_credit:true},NOW]);
 assert.deepEqual(start,{routineCheck:"true",acceptInsurance:"true",acceptCredit:"false",acceptExemption:"true",maxCoverageDays:"30",creditCurrency:"XAF",maxCreditMinor:"50000"});
 const names=CONFIG_FIELDS["clearance-policies"].map(f=>f.name);for(const k of Object.keys(start))assert.ok(names.includes(k),k);
 assert.deepEqual(names.filter(k=>!(k in start)),["basisRef"]);
 assert.deepEqual(clearanceStart([]),{});
 assert.match(read("billing-and-cashier/cx/Setup.tsx"),/clearanceStart\(rows\)/);
});
test("the cashier is offered only what the hospital accepts",()=>{
 assert.deepEqual(coverageKinds([NOW]),["EXEMPTION"]);assert.deepEqual(coverageKinds([]),["CREDIT","EXEMPTION"]);
 assert.deepEqual(coverageKinds([{...NOW,accept_exemption:false}]),[]);
 assert.match(read("billing-and-cashier/cx/CashierDesk.tsx"),/options:coverKinds\.map/);
});
test("a second person is named only when the hospital asks for one",()=>{
 assert.match(read("dashboards/cashier/BillingOfficerHome.tsx"),/issueNeedsSecond\(src\.settings\)\?t\.secondPerson:t\.toIssue/);
 assert.match(read("dashboards/cashier/finance-home.ts"),/x\?\.key==="invoice_issue_needs_second_person"/);
});
test("the billing pages keep the hospital's own clock",()=>{
 const data=read("billing-and-cashier/cx/data.tsx");
 assert.doesNotMatch(data,/timeZone:FALLBACK_ZONE/);assert.match(data,/useFacilityProfile\(\)\.timeZone/);
 assert.match(read("billing-and-cashier/cx/Insurance.tsx"),/facilityInstant\(d,"23:59"\)/);
});
test("the ages of debts are the hospital's own, on the ledger and on the reports",()=>{
 assert.deepEqual(ageLabels([30,60,90],false),["0–30 days","31–60 days","61–90 days","Over 90 days"]);
 assert.deepEqual(ageLabels([45],true),["0–45 jours","Plus de 45 jours"]);
 const now={ageLimits:[15,90],patientSummary:{byAge:[5,0,7],d0_30:5,d31_60:0,d61_90:0,d90p:7}};
 assert.deepEqual(agesOf(now,false),["0–15 days","16–90 days","Over 90 days"]);assert.deepEqual(owedByAge(now,"patientSummary"),[5,0,7]);
 // An earlier service: its fixed ages; no answer: no amounts, never zero.
 const before={patientSummary:{d0_30:1,d31_60:2,d61_90:3,d90p:4}};
 assert.equal(agesOf(before,false).length,4);assert.deepEqual(owedByAge(before,"patientSummary"),[1,2,3,4]);assert.equal(owedByAge(undefined,"patientSummary"),null);
 for(const f of ["Books","Reports"])assert.match(read(`billing-and-cashier/cx/${f}.tsx`),/agesOf\(aging\.data/);
});
test("the shortest transaction number is the hospital's setting, six as shipped",()=>{
 assert.equal(shortestReference(undefined),6);assert.equal(shortestReference([{key:"transaction_number_min_length",value:4}]),4);
 assert.equal(shortestReference([{key:"transaction_number_min_length",value:0}]),6);
 for(const f of ["Accounts","CashierDesk"])assert.doesNotMatch(read(`billing-and-cashier/cx/${f}.tsx`),/length<6/);
});
test("the insurer page names a second person only when the hospital asks for one, step by step",()=>{
 const page=read("billing-and-cashier/cx/Insurance.tsx");
 assert.match(page,/alone\?"Activate":"Second person: activate"/);assert.match(page,/"Confirmed by a second person\."/);
 const sql=readFileSync(new URL("../services/insurance-core/db/migration/V1301__m20_insurance_pages_follow_the_one_person_settings.sql",import.meta.url),"utf8");
 // Each step has its own setting, on until the hospital decides otherwise; the setting of the drawn registers opens none of them.
 for(const key of ["insurer_setup","insurer_agreement","claim_check","claim_payment_answer","claim_write_off"])assert.match(sql,new RegExp(`stamp\\('[a-z_]+','${key}_second_person'\\)`),key);
 const rule=sql.slice(sql.indexOf("CREATE FUNCTION medicuria_insurance.one_person_allowed"),sql.indexOf("ALTER TABLE medicuria_insurance.payers"));
 assert.match(rule,/setting_key=setting AND c\.status='APPROVED'/);assert.match(rule,/LIMIT 1\),false\)/);assert.doesNotMatch(rule,/register_single_person_allowed/);
 assert.match(page,/x\.key==="insurer_setup_second_person"\)\?\.value===false/);
 const setting=JSON.parse(readFileSync(new URL("../registers/facility-settings.d/drawn-registers-17.json",import.meta.url),"utf8")).find(s=>s.key==="claim_check_second_person");
 assert.equal(setting.default,true);assert.match(setting.helpEn,/^Check: .*Approve: /);assert.match(setting.helpFr,/^Vérifier : .*Approuver : /);
});
test("each money decision has a setting: two people as shipped, changed only by two people, checked by PostgreSQL",()=>{
 const root=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const money=JSON.parse(root("registers/facility-settings.d/money-second-person.json"));
 const java=root("services/operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java");
 const m19=root("services/operations-core/db/migration/V1740__m19_money_decisions_by_one_person_are_settings.sql");
 const m21=root("services/operations-core/db/migration/V1741__m21_supplier_invoice_by_one_person_is_a_setting.sql");
 const pairs=money.filter(s=>s.approval==="two-person");assert.equal(pairs.length,11);
 for(const s of pairs){
  assert.ok(s.default===1||s.default===true,s.key);assert.match(s.helpEn,/Risk when off: /,s.key);assert.match(s.helpFr,/Risque si désactivé : /,s.key);
  if(s.module==="M20")continue;
  assert.ok(java.includes(`"${s.module}/${s.key}"`),s.key+" is changed by two people");
  assert.match(java,new RegExp(`number\\("${s.key}"[^;]*?,1,0,1\\)`),s.key);assert.ok((s.module==="M19"?m19:m21).includes(`'${s.key}'`),s.key);
 }
 for(const sql of [m19,m21])assert.match(sql,/SET LOCAL lock_timeout/);
 // The writer never sets the stamp: it is read from the setting.
 assert.doesNotMatch(m19,/single_person_allowed:=true/);
});
test("the ages of unpaid supplier bills are the hospital's",()=>{
 assert.deepEqual(ageLabels([30,60],false,1),["1–30 days","31–60 days","Over 60 days"]);
 assert.deepEqual(ageLabels([15],true,1),["1–15 jours","Plus de 15 jours"]);
 assert.match(read("billing-and-cashier/cx/Books.tsx"),/setting\("supplier_ageing_days"\)/);
});
