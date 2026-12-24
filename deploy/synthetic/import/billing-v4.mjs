// SYNTHETIC-DEMO ONLY. M19 billing for the v4 dataset importer, through operations-core's own commands, as real billing personas:
//  orgeditor (administrator: makes billing configuration, m19:config), billingapprover (approves it, a different person),
//  cashier (charges, issues invoices, takes cash), billing (drafts invoices).
// Sign-in: issuer client_credentials clients created by add-billing-clients.sh, each carrying its persona's own actor id.
// The registration charge and its price come from the dataset ("Registration (invented demo tariff)", 500 XAF): demo values,
// labelled SYNTHETIC-DEMO, never hospital tariffs. Nothing is written with SQL.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";

const CFG=JSON.parse(readFileSync(process.env.IMPORT_CLIENTS??"/s/import/clients.json","utf8"));
const ISSUER=process.env.ISSUER??"https://oidc-synthetic.test";
const OPS=process.env.OPS??"http://operations-core:8094";
const B="/api/v1/operations/M19/billing";
const CUR="XAF";
/** Configuration is an administrator job: the maker holds m19:config, the checker m19:config_approve; never the same person. */
export const CONFIG_MAKER="orgeditor",CONFIG_CHECKER="billingapprover";
export const REG_CODE="SYN-DEMO-REGISTRATION",REG_PRICE=500;

const cache=new Map();
async function token(who){
 const hit=cache.get(who);if(hit&&hit.exp>Date.now()+60_000)return hit.tok;
 const c=CFG[who];
 const body=new URLSearchParams({grant_type:"client_credentials",client_id:c.client,client_secret:c.secret,audience:"medicuria-synthetic-operations",medicuria_facility:CFG.facility});
 const r=await fetch(ISSUER+"/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body});
 if(!r.ok)throw new Error("issuer refused "+who+": "+r.status);
 const j=await r.json();cache.set(who,{tok:j.access_token,exp:Date.now()+Math.min(500,(j.expires_in??300))*1000});
 return j.access_token;
}
function key(...p){const h=createHash("sha1").update(p.join("|")).digest("hex");return `${h.slice(0,8)}-${h.slice(8,12)}-5${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;}
export async function ops(who,method,path,body,idem){
 const headers={Authorization:"Bearer "+await token(who),Accept:"application/json"};
 if(method==="POST"){headers["Content-Type"]="application/json";headers["Idempotency-Key"]=idem??key(who,path,JSON.stringify(body??{}));}
 const r=await fetch(OPS+B+path,{method,headers,body:method==="POST"?JSON.stringify(body??{}):undefined});
 const t=await r.text();let j=null;try{j=t?JSON.parse(t):null;}catch{j=t;}
 return {status:r.status,body:j};
}

/** One-time configuration, each entry created by the configuration administrator (orgeditor) and approved by the billing approver. Existing ACTIVE entries are kept. */
export async function configure(log=console.log){
 if(CFG[CONFIG_MAKER]?.actor&&CFG[CONFIG_MAKER].actor===CFG[CONFIG_CHECKER]?.actor)throw new Error("configuration maker and approver are the same person");
 const steps=[
  ["currencies",{code:CUR,minorDigits:0},CUR],
  ["ledger-accounts",{code:"SYN-AR-PATIENT",name:"Patient receivable",accountType:"ASSET",normalSide:"DEBIT"},"SYN-AR-PATIENT"],
  ["ledger-accounts",{code:"SYN-REV-REG",name:"Registration revenue",accountType:"REVENUE",normalSide:"CREDIT"},"SYN-REV-REG"],
  ["ledger-accounts",{code:"SYN-CASH",name:"Cash drawer",accountType:"ASSET",normalSide:"DEBIT"},"SYN-CASH"],
  ["system-accounts",{role:"PATIENT_RECEIVABLE",accountCode:"SYN-AR-PATIENT"},"PATIENT_RECEIVABLE"],
  ["charge-codes",{code:REG_CODE,description:"Registration",currency:CUR,revenueAccountCode:"SYN-REV-REG"},REG_CODE],
  ["tariff-prices",{chargeCode:REG_CODE,currency:CUR,unitPriceMinor:REG_PRICE,effectiveFrom:new Date(Date.now()-3600_000).toISOString(),basisRef:"Invented price - not a hospital price"},null],
  ["tender-types",{code:"CASH",kind:"CASH",requiresGateway:false,ledgerAccountCode:"SYN-CASH"},"CASH"],
  // Mobile money recorded by the cashier against the operator's transaction reference (no provider gateway is connected in the demo).
  ["ledger-accounts",{code:"SYN-MOMO",name:"Mobile money clearing",accountType:"ASSET",normalSide:"DEBIT"},"SYN-MOMO"],
  ["tender-types",{code:"MOBILE_MONEY",kind:"MOBILE_MONEY",requiresGateway:false,ledgerAccountCode:"SYN-MOMO"},"MOBILE_MONEY"],
  // Advance deposits on patient folios need the deposits posting account (applied to bills or refunded, V511).
  ["ledger-accounts",{code:"SYN-DEP",name:"Patient advances held",accountType:"LIABILITY",normalSide:"CREDIT"},"SYN-DEP"],
  ["system-accounts",{role:"PATIENT_DEPOSITS",accountCode:"SYN-DEP"},"PATIENT_DEPOSITS"],
  // A supplier bill is owed from its approval (V512); without this account no bill can be approved.
  ["ledger-accounts",{code:"SYN-AP",name:"Owed to suppliers",accountType:"LIABILITY",normalSide:"CREDIT"},"SYN-AP"],
  ["system-accounts",{role:"SUPPLIER_PAYABLE",accountCode:"SYN-AP"},"SUPPLIER_PAYABLE"],
  // Bank transfers recorded against the bank's reference (expense payments and deposits in the dataset).
  ["ledger-accounts",{code:"SYN-BANK",name:"Bank account",accountType:"ASSET",normalSide:"DEBIT"},"SYN-BANK"],
  ["tender-types",{code:"BANK_TRANSFER",kind:"BANK_TRANSFER",requiresGateway:false,ledgerAccountCode:"SYN-BANK"},"BANK_TRANSFER"],
 ];
 for(const [kind,body,natural] of steps){
  const list=await ops(CONFIG_MAKER,"GET","/config/"+kind);
  const rows=Array.isArray(list.body)?list.body:[];
  const same=rows.find(r=>natural?Object.values(r).includes(natural):(r.charge_code??r.chargeCode)===body.chargeCode);
  if(same&&String(same.status)==="ACTIVE"){log(`config ${kind} ${natural??body.chargeCode}: already active`);continue;}
  let k=same?.key??same?.code??same?.role??same?.price_id??same?.priceId;
  if(!same){const c=await ops(CONFIG_MAKER,"POST","/config/"+kind,body);if(c.status!==200)throw new Error(`config ${kind} create ${c.status} ${JSON.stringify(c.body)}`);k=c.body.key;}
  const a=await ops(CONFIG_CHECKER,"POST",`/config/${kind}/${encodeURIComponent(k)}/approve`,{});
  if(a.status!==200)throw new Error(`config ${kind} approve ${a.status} ${JSON.stringify(a.body)}`);
  log(`config ${kind} ${k}: approved`);
 }
 // The cashier's own open cash shift (reused if already open).
 const open=await ops("cashier","GET","/shifts?status=OPEN");
 if(!(Array.isArray(open.body)&&open.body.length)){
  const s=await ops("cashier","POST","/shifts",{currency:CUR,openingFloatMinor:0});
  if(s.status!==200&&!(s.status===409))throw new Error("open shift "+s.status+" "+JSON.stringify(s.body));
 }
}

/** Registration paid in cash for one triage visit: account, charge, post, invoice (billing drafts, cashier issues), cash payment. */
export async function payRegistration(visitRef,patientRef){
 const steps=[];const rec=(s,r)=>{steps.push({step:s,status:r.status,code:r.body?.code??r.body?.error});return r.status===200||r.status===201;};
 let r=await ops("cashier","POST","/accounts",{patientRef,visitRef,currency:CUR},key("acct",visitRef));if(!rec("account",r))return {steps,ok:false};
 const accountId=r.body.accountId;
 r=await ops("cashier","POST","/charges",{accountId,chargeCode:REG_CODE,quantity:1,sourceKind:"SYNTHETIC_DEMO",sourceRef:visitRef},key("charge",visitRef));if(!rec("charge",r))return {steps,ok:false};
 const chargeId=r.body.chargeId;
 r=await ops("cashier","POST",`/charges/${chargeId}/post`,{},key("post",visitRef));if(!rec("post",r))return {steps,ok:false};
 r=await ops("billing","POST",`/accounts/${accountId}/invoices`,{},key("invoice",visitRef));if(!rec("invoice",r))return {steps,ok:false};
 const invoiceId=r.body.invoiceId,total=r.body.totalMinor;
 r=await ops("cashier","POST",`/invoices/${invoiceId}/issue`,{},key("issue",visitRef));if(!rec("issue",r))return {steps,ok:false};
 r=await ops("cashier","POST","/payments",{invoiceId,tenderCode:"CASH",amountMinor:total,receivedMinor:total,businessKey:"SYN-DEMO-"+visitRef},key("pay",visitRef));if(!rec("payment",r))return {steps,ok:false};
 return {steps,ok:true,accountId,invoiceId};
}
