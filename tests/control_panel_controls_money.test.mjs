/**
 * The settings of billing, insurance, purchasing, stock and maintenance each have a real control on the settings page: a switch, a number or a list
 * with its form. What each control sends is what the owning service accepts; the validator is read in its Java source beside every check.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {proposal,presentInput,valueAt} from "../apps/web/lib/facility-configuration/facility-settings.ts";
import {ownField,placeOf,whyField} from "../apps/web/lib/facility-configuration/setting-view.ts";
import {FORM_KEYS} from "../apps/web/lib/facility-configuration/setting-forms.ts";
import {decideRight,proposeRight} from "../apps/web/lib/facility-configuration/setting-rights.mjs";
import {featureStatuses} from "../apps/web/lib/app-shell/module-status.mjs";
import {billingBody,billingFields,billingKind,billingLine,codeSetBody,codeSetLines,intervalBody,intervalLines,refusedWords,reorderBody,reorderLine,ruleLine} from "../apps/web/lib/facility-configuration/money-lists.ts";
import {payerRuleBody} from "../apps/web/lib/insurance/settings.ts";
import {isAllowed} from "../apps/web/lib/billing-and-cashier/proxy-policy.ts";
import {policy as insurance} from "../apps/web/lib/insurance/proxy-policy.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const all=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json")),of=key=>all.find(s=>s.key===key);
const JAVA="services/operations-core/src/main/java/org/medicuria/operations/";
const ID="0b5f7c1e-3f6a-4c1d-9a2b-1c2d3e4f5a6b",AT="2026-12-26T09:00:00Z";
/** The fields a request may carry, as the billing service lists them (BillingConfigService.create, Body.of refuses any other). */
const taken=kind=>{const java=read(JAVA+"billing/BillingConfigService.java");
 const m=new RegExp('case "'+kind+'"->Body\\.of\\(raw,([^)]*)\\)').exec(java)??(kind==="tender-types"?/default->Body\.of\(raw,([^)]*)\)/.exec(java):null);
 return [...m[1].matchAll(/"(\w+)"/g)].map(x=>x[1]);};
const onlyTaken=(kind,body)=>{for(const k of Object.keys(body))assert.ok(taken(kind).includes(k),kind+" does not take "+k);};
const POLICIES=[{policy_id:ID,status:"RETIRED",routine_check:false,max_coverage_days:5,basis_ref:"old"},
 {policy_id:ID,status:"ACTIVE",routine_check:true,accept_insurance:true,accept_credit:false,accept_exemption:true,max_coverage_days:366,credit_currency:"XAF",max_credit_minor:500000,basis_ref:"Board 12/2026"}];
/** What the page sends when one value alone is changed: every other field as it was read. */
const change=(key,answer,typed,why={})=>{const s=of(key),f=ownField(s);return proposal(s.web.write,{...presentInput(s.web,answer),[f.name]:typed,...why},ID,answer);};

test("every setting of these modules has a control or its own list",()=>{
 const forms=read("apps/web/components/facility-configuration/control-panel/forms/index.ts");
 for(const s of all.filter(s=>["M19","M20","M21","M22","M23"].includes(s.module)&&s.state!=="installation"))
  assert.ok(s.web.write||s.web.module||forms.includes('"'+s.key+'"'),s.key);
});
test("one clearance rule is changed alone, and the rest of the policy goes back as read (BillingConfigService.create, clearance-policies)",()=>{
 const same={routineCheck:true,acceptInsurance:true,acceptCredit:false,acceptExemption:true,maxCoverageDays:366,creditCurrency:"XAF",maxCreditMinor:500000,basisRef:"Board 1/2027"};
 for(const [name,typed] of [["routineCheck",false],["acceptInsurance",false],["acceptCredit",true],["acceptExemption",false],["maxCoverageDays","30"]]){
  const s=of("m19.clearancePolicy."+name),r=change(s.key,POLICIES,typed,{basisRef:"Board 1/2027"});
  // The document behind the last change is never sent again for a new one: it is asked each time.
  assert.equal(whyField(s).name,"basisRef");assert.equal("basisRef" in presentInput(s.web,POLICIES),false);assert.deepEqual(change(s.key,POLICIES,typed),{bad:"basisRef"});
  assert.deepEqual(r.body,{...same,[name]:name==="maxCoverageDays"?30:typed},name);
  onlyTaken("clearance-policies",r.body);
  assert.equal(valueAt(POLICIES,s.web.valuePath),same[name],name);assert.equal(s.web.write.secondPerson,true);
 }
 // The service takes 1 to 366 days (Body.integer("maxCoverageDays",1,366)).
 assert.deepEqual(change("m19.clearancePolicy.maxCoverageDays",POLICIES,"367",{basisRef:"Board"}),{bad:"maxCoverageDays"});
 // No policy yet: nothing is guessed; the whole form is asked.
 assert.ok("bad" in change("m19.clearancePolicy.maxCoverageDays",[],"30"));
});
test("the number of quotations is a number (ProcurementGovernanceService.PolicyRequest: minQuotes 1 to 20 or none, reason, commandId)",()=>{
 assert.match(read(JAVA+"ProcurementGovernanceService.java"),/record PolicyRequest\(Integer minQuotes,String reason,UUID commandId\)/);
 const go=n=>change("m21.procurementPolicy",{minQuotes:2,versions:[]},n,{reason:"Board decision"});
 assert.deepEqual(go("3"),{body:{commandId:ID,minQuotes:3,reason:"Board decision"}});
 assert.deepEqual(go(""),{body:{commandId:ID,reason:"Board decision"}});
 assert.deepEqual(go("21"),{bad:"minQuotes"});
});
test("each billing list sends exactly what the service takes (BillingConfigService.create)",()=>{
 const digits={XAF:0,EUR:2},make=(kind,v)=>{const r=billingBody(kind,v,{digits,at:AT,today:"2026-12-26",start:d=>d+"T00:00:00Z"});if("body" in r)onlyTaken(kind,r.body);return r;};
 assert.deepEqual(make("currencies",{code:"xaf",minorDigits:"0"}),{body:{code:"XAF",minorDigits:0}});
 assert.deepEqual(make("currencies",{code:"XAF",minorDigits:"5"}),{bad:"minorDigits"});
 assert.deepEqual(make("tax-rates",{code:"TVA",rate:"19,25",basisRef:"Finance law"}),{body:{code:"TVA",rateBp:1925,basisRef:"Finance law"}});
 assert.deepEqual(make("tax-rates",{code:"TVA",rate:"1001",basisRef:"x"}),{bad:"rate"});
 assert.deepEqual(make("ledger-accounts",{code:"706",name:"Services",accountType:"REVENUE",normalSide:"CREDIT"}),{body:{code:"706",name:"Services",accountType:"REVENUE",normalSide:"CREDIT"}});
 assert.deepEqual(make("ledger-accounts",{code:"70 6",name:"Services",accountType:"REVENUE",normalSide:"CREDIT"}),{bad:"code"});
 assert.deepEqual(make("system-accounts",{role:"TAX_PAYABLE",accountCode:"443"}),{body:{role:"TAX_PAYABLE",accountCode:"443"}});
 assert.deepEqual(make("tender-types",{code:"CASH",kind:"CASH",requiresGateway:"",ledgerAccountCode:"571"}),{body:{code:"CASH",kind:"CASH",requiresGateway:false,ledgerAccountCode:"571"}});
 assert.deepEqual(make("charge-codes",{code:"LAB1",description:"Blood count",descriptionFr:"",currency:"XAF",taxCode:"",revenueAccountCode:"706",category:"LABORATORY",unit:"EACH"}),
  {body:{code:"LAB1",description:"Blood count",currency:"XAF",revenueAccountCode:"706",category:"LABORATORY",unit:"EACH"}});
 assert.deepEqual(make("tariff-prices",{item:"LAB1|EUR",price:"12,50",from:"2026-12-26",basisRef:"New tariff"}),{body:{chargeCode:"LAB1",currency:"EUR",unitPriceMinor:1250,effectiveFrom:AT,basisRef:"New tariff"}});
 assert.equal(make("tariff-prices",{item:"LAB1|XAF",price:"5 000",from:"2027-01-01",basisRef:"x"}).body.effectiveFrom,"2027-01-01T00:00:00Z");
 assert.deepEqual(make("tariff-prices",{item:"LAB1|XAF",price:"12,50",from:"2026-12-26",basisRef:"x"}),{bad:"price"});
 assert.deepEqual(make("tariff-prices",{item:"LAB1|XAF",price:"5000",from:"2026-12-25",basisRef:"x"}),{bad:"from"});
 // The ceiling and its currency are given together or not at all.
 const rule={routineCheck:"1",acceptInsurance:"1",acceptCredit:"",acceptExemption:"1",maxCoverageDays:"30",creditCurrency:"XAF",maxCredit:"500 000",basisRef:"Board"};
 assert.deepEqual(make("clearance-policies",rule).body,{routineCheck:true,acceptInsurance:true,acceptCredit:false,acceptExemption:true,maxCoverageDays:30,creditCurrency:"XAF",maxCreditMinor:500000,basisRef:"Board"});
 assert.deepEqual(make("clearance-policies",{...rule,maxCredit:""}),{bad:"maxCredit"});assert.deepEqual(make("clearance-policies",{...rule,creditCurrency:""}),{bad:"creditCurrency"});
 assert.equal("maxCreditMinor" in make("clearance-policies",{...rule,creditCurrency:"",maxCredit:""}).body,false);
 for(const kind of ["currencies","tariff-prices","charge-codes","tax-rates","tender-types","ledger-accounts","system-accounts","clearance-policies"]){
  for(const f of billingFields(kind,"en",{}))assert.ok(f.label&&billingFields(kind,"fr",{}).find(x=>x.name===f.name).label,kind);
  assert.ok(isAllowed("GET","config/"+kind)&&isAllowed("POST","config/"+kind)&&isAllowed("POST","config/"+kind+"/A1/approve")&&isAllowed("POST","config/"+kind+"/A1/retire"),kind);
 }
 assert.equal(billingKind("m19.clearancePolicy.maxCreditMinor"),"clearance-policies");assert.equal(billingKind("m19.tax-rates"),"tax-rates");
});
test("a billing line says its value in words, its state and whether the reader proposed it",()=>{
 const l=billingLine("tax-rates",{code:"TVA",rate_bp:1925,basis_ref:"Law",status:"DRAFT",proposedByMe:true},"fr",{});
 assert.equal(l.note,"19,25 % · Law");assert.equal(l.state,"wait");assert.equal(l.mine,true);
 assert.equal(billingLine("currencies",{code:"XAF",minor_digits:0,status:"ACTIVE"},"en",{}).state,"on");
 assert.equal(billingLine("tariff-prices",{priceId:ID,chargeCode:"A",description:"Visit",currency:"XAF",unitPriceMinor:5000,status:"ACTIVE",effectiveUntil:"2020-01-01T00:00:00Z"},"en",{digits:{XAF:0}}).state,"off");
});
test("a stock level carries its version (StockControlService.setReorderLevel)",()=>{
 assert.match(read(JAVA+"StockControlService.java"),/record ReorderRequest\(long reorderPoint,long reorderQuantity,Long maxLevel,Long expectedVersion\)/);
 assert.deepEqual(reorderBody({item:ID+"|3",reorderPoint:"10",reorderQuantity:"50",maxLevel:""}),{item:ID,body:{reorderPoint:10,reorderQuantity:50,maxLevel:null,expectedVersion:3}});
 assert.deepEqual(reorderBody({item:ID+"|0",reorderPoint:"10",reorderQuantity:"0",maxLevel:""}),{bad:"reorderQuantity"});
 assert.deepEqual(reorderBody({item:ID+"|0",reorderPoint:"10",reorderQuantity:"5",maxLevel:"9"}),{bad:"maxLevel"});
 assert.equal(reorderLine({itemId:ID,title:"Gloves",sku:"G1",reorderPoint:10,reorderQuantity:50,maxLevel:null,version:3,usableAvailable:4},"en").values.item,ID+"|3");
});
test("a maintenance interval sends its class and four numbers (MaintenanceService.PolicyRequest)",()=>{
 assert.match(read(JAVA+"MaintenanceService.java"),/record PolicyRequest\(String safetyClass,Integer intervalDays,Integer calibrationIntervalDays,Integer graceHours,Integer escalateAfterHours,UUID commandId\)/);
 const v={safetyClass:"HIGH",intervalDays:"60",calibrationIntervalDays:"",graceHours:"0",escalateAfterHours:"72"};
 assert.deepEqual(intervalBody(v),{body:{safetyClass:"HIGH",intervalDays:60,calibrationIntervalDays:null,graceHours:0,escalateAfterHours:72}});
 assert.deepEqual(intervalBody({...v,intervalDays:"731"}),{bad:"intervalDays"});
 const lines=intervalLines([{safetyClass:"HIGH",intervalDays:90,calibrationIntervalDays:180,graceHours:24,escalateAfterHours:72,source:"SAFE_DEFAULT",pending:{version:2,intervalDays:60,calibrationIntervalDays:null,graceHours:0,escalateAfterHours:72,proposedBy:"kofi"}}],"en","kofi");
 assert.deepEqual(lines.map(l=>[l.state,l.mine===true]),[["wait",true],["on",false]]);
});
test("a purchasing code is proposed, or its end is proposed (ProcurementCodeService.ProposalRequest)",()=>{
 assert.match(read(JAVA+"ProcurementCodeService.java"),/record ProposalRequest\(String code,Boolean active,String labelEn,String labelFr,String reason,UUID commandId\)/);
 const v={codeSet:"URGENCY",code:"HIGH",labelEn:"Urgent",labelFr:"Urgent",reason:"Usual words"};
 assert.deepEqual(codeSetBody(v),{set:"URGENCY",body:{code:"HIGH",active:true,labelEn:"Urgent",labelFr:"Urgent",reason:"Usual words"}});
 assert.deepEqual(codeSetBody({...v,code:"-x"}),{bad:"code"});assert.deepEqual(codeSetBody({...v,labelFr:""}),{bad:"labelFr"});
 const lines=codeSetLines({sets:[{codeSet:"URGENCY",active:[{code:"HIGH",version:2,label_en:"Urgent",label_fr:"Urgent"}]}],
  versions:[{code_set:"URGENCY",code:"HIGH",version:3,active:false,activated:false,proposed_by:"a"},{code_set:"URGENCY",code:"HIGH",version:2,active:true,activated:true},{code_set:"URGENCY",code:"HIGH",version:1,active:true,activated:false}]},"en","b");
 // Version 1 was overtaken by version 2: the service would refuse it, so it is not offered.
 assert.deepEqual(lines.map(l=>[l.state,l.id]),[["wait","URGENCY|HIGH|3"],["on","URGENCY|HIGH|2"]]);
});
test("an insurer's rule sends what the insurance service takes (InsuranceStore.addRule), through routes the browser may use",()=>{
 assert.deepEqual(payerRuleBody({kind:"AUTH_REQUIRED",system:"ICD-10",code:"B50",description:"",auth:"true"}),{ruleKind:"AUTH_REQUIRED",codeSystem:"ICD-10",code:"B50",description:null,requiresAuthorization:true});
 for(const r of ["rule-add/","rule-review/","rule-retire/"])assert.ok(insurance("POST",r+ID),r);
 assert.ok(insurance("GET","payers")&&insurance("GET","rules/"+ID));
 const row={id:ID,payer_id:"p",rule_kind:"CODE",code_system:"ICD-10",code:"B50",review_status:"PROPOSED",created_by:"me"};
 assert.equal(ruleLine(row,"CNPS","en","me").mine,true);assert.equal(ruleLine({...row,retired_at:AT},"CNPS","en","x").state,"off");
});
test("the purchasing, stock and maintenance routes are open in the browser proxy",()=>{
 const proxy=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");
 for(const part of ["M21\\/procurement\\/policy$","M21\\/procurement\\/code-sets$","/codes$","/versions/[1-9][0-9]{0,8}/activate$","|reorder-level)","M23\\/maintenance\\/policies(?:"])assert.ok(proxy.includes(part),part);
 assert.match(proxy,/extraPost\.push\([^;]*m21Policy/);
});
test("a refusal is said in words, never as a code",()=>{
 for(const code of ["maker_checker_violation","policy_looser_than_safe_default","policy_decision_pending","stale_version","something_new"])for(const l of ["en","fr"])assert.doesNotMatch(refusedWords(code,l),/_/,code);
});
test("no form asks a person for raw data",()=>{
 for(const f of ["ListEditor","BillingList","PayerRules","PurchaseCodes","ReorderLevels","MaintenanceIntervals"])assert.doesNotMatch(read("apps/web/components/facility-configuration/control-panel/forms/"+f+".tsx"),/JSON\.parse|type:"json"|textarea/,f);
});
test("a setting with its own dialog stands among the lists: the plain list of keys is the one of forms/index.ts",()=>{
 const index=read("apps/web/components/facility-configuration/control-panel/forms/index.ts"),keys=[...index.matchAll(/^ "([^"]+)":\w+/gm)].map(m=>m[1]);
 assert.deepEqual([...FORM_KEYS].sort(),keys.sort(),"add the key to lib/facility-configuration/setting-forms.ts too");
 for(const key of keys)assert.notEqual(placeOf(of(key)),"elsewhere",key);
 assert.equal(placeOf(of("m19.tariff-prices")),"lists");
});
test("what is changed in a dialog counts as what the reader can change, and what is only approved does not",()=>{
 const page=read("apps/web/components/facility-configuration/SettingsRegister.tsx");
 assert.match(page,/const mine=[^\n]*\|\|\(FORM_KEYS\.has\(s\.key\)&&readOf\(s\)\?\.state!=="denied"&&holds\(proposeRight\(s\.permission\)\)\)/);
 // The count beside the choice and the list it opens are the same rule.
 assert.match(page,/settings\.filter\(keeps\[f\]\)\.length,left=settings\.filter\(keeps\[filter\]\)/);
});
test("who only approves opens the dialog too, and is told apart from who proposes",()=>{
 const held=(key,service,permissions)=>{const s=of(key),st=featureStatuses({[service]:{ok:true,permissions}}),has=r=>st["set."+r]!=="role",d=decideRight(key,s.permission);assert.ok(d,key);return [has(proposeRight(s.permission)),has(d)];};
 for(const [key,service,proposer,...approvers] of [["m19.currencies","operations","m19:config","m19:config_approve"],["m19.clearancePolicy.maxCreditMinor","operations","m19:config","m19:config_approve"],["m19.tariff-prices","operations","m19:config","m19:config_approve","m19:price_approve"],
   ["m20.payerRules","insurance","m20:configure","m20:payer_activate"],["m23.maintenancePolicy","operations","m23:pm_propose","m23:pm_approve"],["m15.screening","operations","m15:policy_propose","m15:policy_approve"]]){
  assert.deepEqual(held(key,service,[proposer]),[true,false],key);for(const a of approvers)assert.deepEqual(held(key,service,[a]),[false,true],key+" "+a);assert.deepEqual(held(key,service,["x:read"]),[false,false],key);
 }
 // The right that decides a price decides nothing else in billing.
 assert.deepEqual(held("m19.currencies","operations",["m19:price_approve"]),[false,false]);
 assert.equal(decideRight("m21.codeSets",of("m21.codeSets").permission),null);
 assert.match(read(JAVA+"billing/BillingConfigService.java"),/contains\("m19:price_approve"\)\)a\.require\("m19:config_approve"\)/);
 const texts=read("apps/web/components/facility-configuration/text.ts");assert.ok(texts.includes('lookApprove:"Look and approve"')&&texts.includes('lookApprove:"Voir et approuver"'));
});
test("it is said before sending and before approving that a used system account can never be moved",()=>{
 // A name that was approved once is never proposed again (again(): only while approved_by IS NULL).
 assert.match(read(JAVA+"billing/BillingConfigService.java"),/approved_by IS NULL/);
 const list=read("apps/web/components/facility-configuration/control-panel/forms/BillingList.tsx");
 assert.match(list,/kind==="system-accounts"\?tr\("[^"]*can never be moved to another account/);assert.match(list,/ne pourra plus jamais passer à un autre compte/);assert.match(list,/:last\}/);assert.match(list,/ask:[^\n]*last\?" "\+last/);
});
