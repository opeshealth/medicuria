// The second-person rules of the stores (M22) and of purchasing (M21) are settings of the hospital (27 December 2026). Each ships as two people, as the
// service always behaved. Static checks over database, service, contracts, register and screens. Nothing here runs PostgreSQL, Java or a browser.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
const url=p=>new URL("../"+p,import.meta.url),read=p=>readFileSync(url(p),"utf8").replaceAll("\r\n","\n");
const OPS="services/operations-core/",OJ=OPS+"src/main/java/org/medicuria/operations/",WEB="apps/web/";
const register=JSON.parse(read("registers/facility-settings.d/stores-and-purchasing-one-person.json"));
const S="_WITHOUT_SECOND_PERSON";
// Module, setting, constant of SecondPerson, migration, services that decide, actions written in the audit when one person decided.
const RULES=[
 ["M22","stock_count_needs_second_person","COUNT","V1720__m22_stock_count_by_one_person_is_a_setting",["StockOfficeService","OperationsIntegrationService"],["COUNT_SIGNED","STOCK_COUNT_REVIEWED"]],
 ["M22","stock_exit_needs_second_person","EXIT","V1721__m22_donation_loan_disposal_by_one_person_is_a_setting",["StockOfficeService"],["DONATION_DECIDED","LOAN_APPROVED","DISPOSAL_DECIDED","DISPOSAL_COMPLETED"]],
 ["M22","stock_hold_needs_second_person","HOLD","V1722__m22_recall_complaint_freeze_by_one_person_is_a_setting",["StockOfficeService"],["RECALL_CLOSED","QUALITY_COMPLAINT_CLOSED","COUNT_FREEZE_ENDED"]],
 ["M22","stock_check_needs_second_person","CHECK","V1723__m22_return_and_arrival_check_by_one_person_is_a_setting",["StockOfficeService","StockControlService"],["INTAKE_DECIDED","STOCK_RETURN_DECIDED"]],
 ["M22","stock_request_needs_second_person","REQUEST","V1724__m22_own_stock_request_by_one_person_is_a_setting",["StockRequestService"],["STOCK_REQUEST_HEAD_APPROVED","STOCK_REQUEST_HEAD_REJECTED","STOCK_REQUEST_APPROVED","STOCK_REQUEST_REJECTED","STOCK_SHORT_DELIVERY_CLOSED"]],
 ["M21","purchasing_rules_need_second_person","RULES","V1725__m21_purchasing_lists_by_one_person_is_a_setting",["ProcurementCodeService","ProcurementGovernanceService"],["PURCHASING_CODE_ACTIVATED","PURCHASING_POLICY_ACTIVATED"]],
 ["M21","supplier_approval_needs_second_person","SUPPLIER","V1726__m21_supplier_approval_by_one_person_is_a_setting",["ProcurementFormsService"],["SUPPLIER_FORM_DECIDED"]],
 ["M21","receipt_needs_second_person","RECEIPT","V1727__m21_receipt_by_the_orderer_is_a_setting",["ProcurementService"],["GOODS_RECEIVED"]],
 ["M22","stock_excursion_needs_second_person","EXCURSION","V1728__m22_temperature_excursion_by_one_person_is_a_setting",["StockOfficeService"],["EXCURSION_DECIDED","EXCURSION_CLOSED"]],
 ["M22","stock_month_needs_second_person","MONTH","V1729__m22_month_signed_by_one_person_is_a_setting",["StockOfficeService"],["PERIOD_SIGNED"]],
 ["M21","requisition_approval_needs_second_person","APPROVAL","V1730__m21_own_purchase_request_by_one_person_is_a_setting",["OperationsStore","ProcurementTwoSignatures"],["PURCHASE_REQUEST_DECIDED","PURCHASE_REQUEST_SIGNED"]],
 ["M21","two_signatures_need_second_person","SIGNATURES","V1731__m21_both_signatures_by_one_person_is_a_setting",["ProcurementGuards"],["PURCHASE_SIGNED_TWICE"]]];
const mig=r=>read(OPS+"db/migration/"+r[3]+".sql"),undo=r=>read(OPS+"db/undo/"+r[3].replace("V","U")+".sql"),java=read(OJ+"SecondPerson.java");

test("the control panel offers the twelve settings in both languages, two people by default",()=>{
 assert.deepEqual(register.map(s=>[s.module,s.key,s.default]),RULES.map(r=>[r[0],r[1],1]));
 const page=read(WEB+"lib/facility-configuration/facility-settings.json"),flows=read(WEB+"lib/facility-configuration/workflows.json");
 for(const s of register){for(const f of ["labelEn","labelFr","helpEn","helpFr","basis"])assert.ok(s[f]?.trim(),s.key+" "+f);
  assert.ok(page.includes('"key": "'+s.key+'"'),s.key+": run tools/build_facility_settings.py");assert.ok(flows.includes('"'+s.key+'"'),s.key+" is in no workflow");}
});
test("the service ships the same default and the same words as the register",()=>{
 const settings=read(OJ+"FacilitySettings.java"),plain=l=>l.replace(/ \(1 = yes, 0 = no: (.*)\)$/," (if not, $1)").replace(/ \(1 = oui, 0 = non : (.*)\)$/," (sinon, $1)").replace(/ \(1 = .*\)$/,"");
 for(const s of register){const at=settings.indexOf('SettingSpec.number("'+s.key+'"');assert.ok(at>0,s.key);
  const spec=settings.slice(at,settings.indexOf("0,1)",at)+4);assert.match(spec,/,1,0,1\)$/,s.key);assert.ok(spec.includes('"'+plain(s.labelEn)+'"')&&spec.includes('"'+plain(s.labelFr)+'"'),s.key+": "+spec);}
});
test("the database stamps the rule in force itself, before the guards, and every migration has its undo",()=>{
 for(const r of RULES){const sql=mig(r);
  assert.ok(sql.includes("'"+r[0]+"','"+r[1]+"',1)=0"),r[1]+": the default of the database is 1 too");
  assert.match(sql,/ADD COLUMN \w*single_person_allowed boolean/,r[1]);assert.match(sql,/CREATE TRIGGER a_\w+ BEFORE /,r[1]);
  const made=[...sql.matchAll(/CREATE FUNCTION (medicuria_operations\.\w+)\(\)/g)].map(m=>m[1]);assert.ok(made.length,r[1]);
  for(const f of made)assert.ok(sql.includes("REVOKE ALL ON FUNCTION "+f+"() FROM PUBLIC;"),f);
  assert.ok(!/\bGRANT\b|DISABLE|NO FORCE/.test(sql),r[1]);assert.ok(existsSync(url(OPS+"db/undo/"+r[3].replace("V","U")+".sql")),r[3]);
  for(const f of made)assert.ok(undo(r).includes(f+"()"),"undo of "+f);
 }
});
test("the service asks the setting, refuses the same person without it, and writes a decision by one person as a line of its own",()=>{
 const words=read(WEB+"lib/audit/activity-words.ts"),known=JSON.parse(read("tests/fixtures/activity-log-actions.json"));
 for(const r of RULES){const code=r[4].map(f=>read(OJ+f+".java")).join("\n");
  assert.ok(java.includes('"'+r[1]+'"'),r[1]);assert.ok(code.includes("SecondPerson."+r[2]),r[1]);
  for(const a of r[5]){assert.ok(code.includes(a+S)||a.startsWith("STOCK_REQUEST_")&&code.includes(S),a);assert.ok(words.includes(a+S+"|"),a);assert.ok(known.includes(a+S),a);assert.ok((a+S).length<=64,a);}}
 assert.match(java,/INSERT INTO medicuria_operations\.audit_events/);assert.ok(!/INSERT INTO medicuria_operations\.outbox/.test(java),"another service is never told twice");
});
test("the witness of controlled drugs did not become a setting, and an excursion keeps a choice of its own",()=>{
 const office=read(OJ+"StockOfficeService.java"),excursion=mig(RULES[8]);
 assert.match(excursion,/CASE WHEN NEW\.kind='EXCURSION' THEN 'stock_excursion_needs_second_person' ELSE 'stock_hold_needs_second_person' END/);
 assert.match(office,/"EXCURSION"\.equals\(rows\.getFirst\(\)\.get\("kind"\)\) \? SecondPerson\.EXCURSION : SecondPerson\.HOLD/);
 const all=RULES.map(mig).join("\n");for(const never of ["procurement_invoice","procurement_payment","procurement_supplier_payment","witness"])assert.ok(!new RegExp("(ALTER TABLE|CREATE TRIGGER|FUNCTION)[^;]*"+never).test(all),never);
 assert.ok(!read(OJ+"FacilitySettings.java").includes("controlled_witness_needs_second_person"));
});
test("a later migration keeps what an earlier one allowed, and each new switch says its risk and that two people switch it off",()=>{
 // V1741 writes the function of V1730 again.
 const clause="NEW.record_type='REQUISITION' AND NEW.status IN('APPROVED','REJECTED') AND COALESCE(NEW.approval_single_person_allowed,false)",later="V1741__m21_supplier_invoice_by_one_person_is_a_setting.sql";
 assert.ok(mig(RULES[10]).includes(clause));assert.ok(read(OPS+"db/migration/"+later).includes(clause));assert.ok(read(OPS+"db/undo/"+later.replace("V","U")).includes(clause));
 for(const s of register.slice(8)){assert.match(s.key,/second_person$/);assert.match(s.helpEn,/Risk when off: .*needs a reason and a second person\.$/);assert.match(s.helpFr,/Risque si désactivé : .*demande un motif et une seconde personne\.$/);}
 assert.equal(register.find(s=>s.key==="stock_excursion_needs_second_person").clinical,true);
 for(const r of RULES.slice(8))assert.match(mig(r),/SET LOCAL lock_timeout/);
});
test("the phone reads the rule for its note and keeps its earlier words when it cannot",()=>{
 const wire=f=>read("apps/workforce-mobile/src/drawn/wire/supply/"+f+".ts"),common=wire("common"),forms=["stores","stock","buying"].map(wire).join("\n");
 for(const k of ["stock_check","stock_exit","stock_hold","stock_excursion","supplier_approval"])assert.ok(new RegExp("noteRead: personNote\\('M2[12]',[^\n]*'"+k+"_needs_second_person'").test(forms),k);
 assert.match(forms,/onePersonMay\('M22', 'stock_month_needs_second_person'\)/);assert.ok(!forms.includes("unless the hospital lets one person"));
 assert.match(common,/unless the hospital lets one person do both\./);assert.match(common,/found\.every\(\(n\) => n === 0\) \? true : found\.every\(\(n\) => n === 1\) \? false : null/);
});
test("the screens follow the answer of the service: the own record is offered only where one person may decide",()=>{
 const page=f=>read(WEB+"components/"+f),drawn=page("stock-office/StockDrawnPages.tsx");
 assert.equal(drawn.split("ownDecisionAllowed").length-1>=4,true);assert.match(drawn,/useStockRuleOff\("stock_check_needs_second_person"\)/);
 for(const f of ["stock-office/StockLivePages.tsx","stores/ShortDeliveries.tsx","stores/StockRequestRecord.tsx","stock-requests/StockRequestDetail.tsx","ProcurementGovernancePanel.tsx","facility-configuration/control-panel/forms/PurchaseCodes.tsx"])
  assert.ok(page(f).includes("ownDecisionAllowed"),f);
 assert.match(page("stores/StockRequestRecord.tsx"),/if\(mayApprove&&!own\)openApprove\(\)/);
 assert.match(page("stock-office/StockDrawnForms.tsx"),/useStockRuleOff\("supplier_approval_needs_second_person","M21"\)/);
});
test("the contracts name the setting beside each refusal",()=>{
 const spec=f=>read("contracts/openapi/"+f+".json"),stores=spec("medicuria-operations-m22-stores-v1"),requests=spec("medicuria-operations-m22-stock-requests-v1");
 for(const k of ["stock_count","stock_exit","stock_hold","stock_check"])assert.ok(stores.includes("M22 "+k+"_needs_second_person to 0"),k);
 assert.ok(requests.includes("M22 stock_request_needs_second_person to 0"));assert.equal(requests.split('"ownDecisionAllowed"').length-1,2);
 assert.ok(spec("medicuria-m21-procurement-routes-v1").includes("M21 receipt_needs_second_person to 0"));assert.ok(spec("medicuria-operations-m21-procurement-forms-v1").includes("M21 supplier_approval_needs_second_person to 0"));
 for(const f of ["medicuria-m21-procurement-code-governance-routes-v1","medicuria-m21-procurement-governance-routes-v1"])assert.ok(spec(f).includes("M21 purchasing_rules_need_second_person to 0"),f);
});
