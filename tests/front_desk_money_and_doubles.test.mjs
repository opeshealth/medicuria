// 2 January 2027: an arrival that cannot be read never holds an urgent patient; a paid ticket removed at reception asks for its refund by itself;
// refunds are added up over the whole period; similar patients are looked for while the form is filled in.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {load,mount,settle,press,change,serve,act,h} from "./one_press_harness.mjs";
import {isAllowed,safeQuery} from "../apps/web/lib/billing-and-cashier/proxy-policy.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const part=(s,from,to)=>{const a=s.indexOf(from),b=s.indexOf(to,a+from.length);assert.ok(a>=0&&b>a,from);return s.slice(a,b);};
const JAVA="services/operations-core/src/main/java/org/medicuria/operations/billing/";

test("an arrival that cannot be read is logged and answered on its own, never as a visit without an arrival",()=>{
 const src=read("services/clinical-core/src/main/java/org/medicuria/triage/ConsultationEligibility.java"),body=part(src,"public TriagePaymentClearance atTriage(){","static TriagePaymentClearance.Answer heldUnlessDeferred");
 assert.doesNotMatch(body,/catch\(RuntimeException unreadable\)\{arrival=null;\}/);
 assert.match(body,/WARNING/);assert.match(body,/whenUnreadable\(/);assert.match(body,/RECEPTION_EMERGENCY_VISIT_BYPASSES_PAYMENT/);
 // The words no longer blame billing alone.
 for(const f of ["apps/web/lib/dashboards/triage.mjs","apps/web/components/dashboards/office/ReceptionPages.tsx"]){const s=read(f);
  assert.doesNotMatch(s,/To be paid: billing did not answer/);assert.match(s,/To be paid: the payment could not be checked/);assert.match(s,/À payer : le paiement n’a pas pu être vérifié/);}
});

test("a paid ticket removed at reception asks for its refund in the transaction that lists it, and reception reads what follows",()=>{
 const src=read(JAVA+"ConsultationFeePoints.java"),list=part(src,"private boolean toCorrect(","/** True when nobody has acted on the fee");
 assert.match(list,/askRefund\(/);assert.match(src,/core\.nested\(/,"a refund that is refused never takes the entry off the list");
 const ask=part(src,"private void askRefund(","/** True when nobody has acted on the fee");
 assert.match(ask,/INSERT INTO "\+T\+"m19_refunds\(/);assert.match(ask,/"m19\.refund\.requested"/);assert.match(ask,/PaymentClearance\.VERIFIED/,"only money that has arrived");
 assert.doesNotMatch(ask,/APPROVED'?,|m19_journals|SETTLED',/,"it asks, it never approves or pays");
 const desk=part(read("apps/web/components/dashboards/office/ReceptionPages.tsx"),"const DESK_WORD","/** Words of the second round");
 assert.match(desk,/refund request to the cashier by itself/);assert.match(desk,/demande de remboursement à la caisse d’elle-même/);
});

test("refunds are added up by the service over the whole period",()=>{
 assert.ok(isAllowed("GET","refunds/totals"));assert.ok(safeQuery(new URLSearchParams({from:"2026-12-01",to:"2026-12-31"}),"refunds/totals"));
 const m=part(read(JAVA+"CashierService.java"),"public Map<String,Object> refundTotals(","\n }\n");
 assert.match(m,/a\.require\("m19:read"\)/);assert.doesNotMatch(m,/LIMIT/);assert.match(m,/m19_deposit_refunds/);assert.match(m,/NOT_RECEIVED/);assert.match(m,/period_too_long/);
 const paths=JSON.parse(read("contracts/openapi/medicuria-operations-m19-billing-v1.json")).paths,base="/api/v1/operations/M19/billing/";
 assert.deepEqual(paths[base+"refunds/totals"].get.parameters.map(p=>[p.name,p.required]),[["from",true],["to",true]]);
 for(const l of ["refunds","deposit-refunds"])assert.deepEqual(paths[base+l].get.parameters.map(p=>p.name),["status","from","to"]);
 const page=part(read("apps/web/components/billing-and-cashier/cx/Reports.tsx"),"function Refunds(","\n}\n");
 assert.match(page,/"refunds\/totals"/);assert.doesNotMatch(page,/All dates|all dates|are counted here/);
 assert.match(part(read("apps/web/components/print-lists/lists/billing.ts"),'id:"billing-refunds"','id:"billing-charge-codes"'),/monthDays\(c\.param\.month\)/);
});
test("the totals are read as they are, and an answer for other days is not shown",()=>{
 const {refundTotalsOf}=load("apps/web/lib/billing-and-cashier/given-back.ts");
 const data={from:"2026-12-01",to:"2026-12-31",currencies:[{currency:"XAF",asked:412,paidBackMinor:900,waitingMinor:20,refusedMinor:7,byReason:[{reason:"Wrong bill",amountMinor:900}]}]};
 assert.deepEqual(refundTotalsOf(data,{from:"2026-12-01",to:"2026-12-31"}),[{currency:"XAF",asked:412,paidBack:900,waiting:20,refused:7,byReason:[["Wrong bill",900]]}]);
 assert.equal(refundTotalsOf(data,{from:"2026-11-01",to:"2026-11-30"}),null);assert.equal(refundTotalsOf(null,{from:"a",to:"b"}),null);
});

const SAME="1f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",POINT="7f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b";
async function form(lang,search){
 const asked=[],saved=[];
 serve((url,init)=>{const body=init?.body?JSON.parse(init.body):null;
  if(url.endsWith("/registry/proxy/search")){asked.push(body);return search(body,asked.length);}
  if(url.endsWith("/registry/proxy/register")){saved.push(body);return {status:201,body:{patientId:SAME}};}
  if(url.includes("/registry/proxy/read/"))return {body:{patientId:SAME,legalName:"AWA NGONO",dateOfBirth:"1990-02-01",administrativeSex:"female",identityStatus:"VERIFIED"}};
  if(url.includes("/registry/proxy/attribut"))return {body:{items:[]}};
  if(url.includes("care-consents"))return {body:{required:false,guardianUnderAge:0}};
  return null;});
 const {ReceptionPage}=load("apps/web/components/dashboards/office/ReceptionPages.tsx");
 const ctx={lang,day:{kind:"ready",day:{arrivals:[],canIdentify:false,canRegister:false,points:[{pointId:POINT,nameEn:"General",nameFr:"General"}]}},read:async()=>{},points:{kind:"loading"},why:"",dayLine:"",dayWords:"",now:new Date(),timeZone:"Africa/Douala",can:()=>true,href:()=>undefined,
  appts:{phase:"loading",rows:[],left:null},go(){},charts:{},params:{get:()=>null}};
 const p=await mount(h(ReceptionPage,{page:"register",ctx}));await settle();
 return Object.assign(p,{asked,saved,set:(q,v)=>change(p.host.querySelector(q),v),early:()=>p.host.querySelector("[data-reception-early-match]")});
}
const pause=()=>act(async()=>{await new Promise(r=>setTimeout(r,1000));});
const hit=()=>({body:{items:[{patientId:SAME,identityStatus:"VERIFIED"}]}});
for(const [lang,words] of [["en",/look like this patient/],["fr",/ressemblent à ce patient/]])test("similar patients show after a pause, before Save ("+lang+")",async()=>{
 const p=await form(lang,hit);
 await p.set("#rx-reg-fn","Ngono");await p.set("#rx-reg-gn","Awa");await pause();
 assert.equal(p.asked.length,0,"a name alone is not searched");
 await p.set("#rx-reg-dob","01/02/199");await p.set("#rx-reg-dob","01/02/1990");
 assert.equal(p.asked.length,0,"nothing is asked while the person types");
 await pause();await settle();
 assert.ok(p.asked.length>0);assert.ok(p.early(),"shown without pressing Save");assert.match(p.early().textContent,words);assert.match(p.early().textContent,/AWA NGONO/);
 assert.equal(p.early().getAttribute("role"),"status","said quietly");assert.equal(p.host.querySelector("#rx-reg-fn").disabled,false);
 await p.set("#rx-reg-fn","Mballa");assert.equal(p.early(),null,"an answer for another name is taken away");
});
test("the phone starts the check too, a failed check says nothing, and Save checks again",async()=>{
 let down=true;const p=await form("en",()=>down?{status:503,body:{error:"unavailable"}}:hit());
 await p.set("#rx-reg-fn","Ngono");await p.set("#rx-reg-gn","Awa");await p.set("#rx-reg-ph","677001122");await pause();await settle();
 assert.ok(p.asked.length>0);assert.equal(p.early(),null);assert.equal(p.host.querySelector("[role=alert]"),null,"a quiet check never complains");
 down=false;const before=p.asked.length;
 await p.set("#rx-reg-dob","01/02/1990");await p.set("#rx-reg-sex","female");await p.set("[data-reception-id-type]","NONE");
 for(let i=0;i<2;i++){await press(p.host.querySelector("[data-reception-save-patient]"));for(let n=0;n<8;n++)await settle();}
 assert.ok(p.asked.length>before,"asked again at Save");assert.equal(p.saved.length,0,"a similar record still stops the save");
 assert.match(p.host.querySelector("[role=alert]").textContent,/Check before saving|look like this patient/);assert.equal(p.early(),null,"shown once");
});
