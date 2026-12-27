// Four money faults of the workflow audit of 26 December 2026: a mobile payment that did not release the visit, approved credit that did not either, a claim
// that left out the consultation fee and the medicines, and an insurer's share that silently released nobody.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const B="services/operations-core/src/main/java/org/medicuria/operations/billing/",T="services/clinical-core/src/main/java/org/medicuria/triage/TriagePaymentClearance.java";

test("a recorded mobile payment releases the visit: a setting, on by default, the same in the service and the register",()=>{
 const key="consultation_accepts_unverified_transfer",s=JSON.parse(read("registers/facility-settings.d/consultation-fee.json")).find(x=>x.key===key);
 assert.equal(s.default,1);
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java");
 assert.match(java,new RegExp(`"${key}"[\\s\\S]{0,500}?",1,0,1\\)`));
 // The register says the two answers as "1 = yes, 0 = no: …"; the service says the same in a sentence.
 const plain=label=>label.replace(/ \(1 = (?:yes, 0 = no|oui, 0 = non)\)$/,"").replace(/ \(1 = yes, 0 = no: (.*)\)$/," (if not, $1)").replace(/ \(1 = oui, 0 = non : (.*)\)$/," (sinon, $1)");
 assert.ok(java.includes(plain(s.labelEn))&&java.includes(plain(s.labelFr)));
 assert.ok(read("apps/web/lib/facility-configuration/facility-settings.json").includes(key));
 const pay=read(B+"PaymentClearance.java");
 assert.match(pay,/cleared=d\.cleared\(\)\|\|recordedTransferCovers\(a,account,d\)&&[^\n]*TRANSFER_SETTING\)==1/);
 // money the operator has not confirmed, or a part of the bill, never counts; the state itself stays "not cleared"
 assert.match(pay,/p\.status NOT IN\('CONFIRMED','FAILED'\)/);assert.match(pay,/CLEARED=Set\.of\("PAID","INSURED","CREDIT","EXEMPT"\)/);
 assert.match(read(T),/cleared&&\([^\n]*UNCHECKED_TRANSFER\.equals\(state\)/);
 for(const f of ["apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx","apps/web/lib/dashboards/triage.mjs"]){
  const page=read(f);assert.ok(page.includes('UNVERIFIED_ELECTRONIC:"Transfer or mobile payment, not checked yet"'),f);assert.ok(page.includes('UNVERIFIED_ELECTRONIC:"Virement ou paiement mobile, pas encore contrôlé"'),f);
 }
});
test("approved credit releases the consultation as it releases the laboratory and the pharmacy",()=>{
 const line=read("deploy/synthetic/compose.e2e.yaml").match(/MEDICURIA_M03_PAYMENT_CLEARED_STATES: (\S+)/)[1].split(",").sort();
 assert.deepEqual(line,["CREDIT","EXEMPT","INSURED","NOT_REQUIRED","PAID"]);
});
test("a claim reads and shares all bills of the visit through one rule",()=>{
 const s=read(B+"BillingService.java"),rule=read(B+"VisitBills.java");
 assert.equal(s.match(/VisitBills\.of\(core,a,encounterRef\)/g).length,2);
 // as many values as question marks
 const sql=rule.slice(rule.indexOf("String SQL="),rule.indexOf("/** Call inside")),values=rule.slice(rule.indexOf("r.getBoolean(5)),")+17).replace(/\/\/[^\n]*/g,"").split(");")[0];
 assert.equal(sql.match(/\?/g).length,values.split(/,(?![^(]*\))/).filter(x=>x.trim()).length);
 assert.match(read("services/operations-core/db/migration/V1655__m19_bills_of_one_visit_indexes.sql"),/CREATE INDEX IF NOT EXISTS m19_bi_charge/);
});
test("the form says that a share without a claim reference does not release the patient",()=>{
 const page=read("apps/web/components/billing-and-cashier/cx/Accounts.tsx"),words=read("apps/web/components/billing-and-cashier/cx/words.ts");
 const said=page.match(/claimMissing=[^\n]*w\("([^"]+)"\)/)[1];
 assert.ok(words.includes(`"${said}":"Sans référence de la demande`));
 assert.match(page,/live:claimMissing/);assert.match(page,/live:v=><>\{claimMissing\(v\)\}/);
});
