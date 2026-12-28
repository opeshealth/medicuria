"use client";
/**
 * Approvals, as drawn (PAGES["Approvals"]): "Discounts, credit, exemptions, cancellations and refunds"; the requests list (Request, Patient,
 * Amount, Reason, Asked by, State; chips Waiting, Approved, Refused) and the chosen request's panel with Approve and Refuse (changed on
 * 25 December 2026: two presses instead of the drawn four; a refusal needs its reason). The person who asked can never decide: the billing service refuses it, and the panel says so before anyone tries.
 * The requests come from the service's own reads: refunds of a payment and of a deposit, discount requests, credit and
 * exemption (coverage) requests and invoice cancellation requests, each decided through its own service route. The write-offs of
 * refused claims come from the insurance service (M20), which also decides them and has billing give the share back to the patient.
 */
import {checkPaymentActs} from "./CheckPayment";
import {useEffect,useRef,useState} from "react";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {CheckCheck,Clock,FileText,Flag,Settings,Tags,Wallet,X} from "lucide-react";
import {call} from "../../../lib/billing-and-cashier/client";
import {useBilling,useBillingFlow} from "../ui";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {Actions,Amount,Badge,Btn,Card,Chart,Donut,Grid2,HBars,Head,KV,List,Note,Page,Row,Who,useToast} from "./Kit";
import {SETUP_TABS} from "./Setup";
import type {Act,Col} from "./Kit";
import {listOf,numv,receiptNo,stateWord,str,useFmt,useGet,useTenders} from "./data";
import type {Row as R} from "./data";
import {refusal} from "./CashierDesk";
import {RecordLink} from "../../record-detail/RecordDetail";
import {recordPath} from "../../record-detail/detail-routes.mjs";
import {atLeast} from "../../dashboards/cashier/finance-home";
import {WrittenOff,useIns} from "./Insurance";
import {api as insApi} from "../../../lib/insurance/client";
import {insuranceRefusal} from "../../../lib/insurance/settings";
import {useW} from "./words";
import {readFailed} from "../../../lib/billing-and-cashier/read-failed";

/** The corrections a hospital may want a second person for, by the service's kind. */
const CORRECTIONS:Record<string,Req["kind"]>={CREDIT_NOTE:"Credit note",CHARGE_REVERSAL:"Charge reversal",TREASURY_TRANSFER:"Money transfer",PAYER_SHARE:"Payer share"};
type Req=R&{kind:"Refund"|"Deposit refund"|"Discount"|"Cancellation"|"Credit"|"Exemption"|"Write-off"|"Credit note"|"Charge reversal"|"Money transfer"|"Payer share";path:string};
/** The bill or the receipt a request is about, so that it can be read before it is decided. Null when the request names neither. */
const subjectPath=(r:Req):string|null=>r.kind==="Refund"?recordPath("payment",str(r.paymentId)):r.kind==="Cancellation"?recordPath("invoice",str(r.invoiceId))
 :r.kind==="Credit note"||r.kind==="Payer share"?recordPath("invoice",str(r.subjectId)):null;
export function Approvals(){
 const w=useW();const f=useFmt();const flow=useBillingFlow();const {lang}=useBilling();const toast=useToast();
 const [tick,setTick]=useState(0);const [sel,setSel]=useState<string|null>(null);const [open,setOpen]=useState<string|null>(null);
 // One decision at a time: a second press while the first is being saved does nothing.
 const [deciding,setDeciding]=useState(false);const busyRef=useRef(false);
 // New requests appear by themselves, not while a decision is being written.
 useAutoRefresh(()=>setTick(n=>n+1),open===null);
 const a=useGet<R[]>("refunds",undefined,[tick]);const b=useGet<R[]>("deposit-refunds",undefined,[tick]);
 const d=useGet<R[]>(flow.can("m19:discount_approve")?"worklists/discount-requests":null,undefined,[tick]);
 const cxReq=useGet<R[]>("worklists/cancellation-requests",undefined,[tick]);
 const corr=useGet<R[]>("worklists/correction-requests",undefined,[tick]);
 const covR=useGet<R[]>(flow.can("m19:coverage_approve")?"worklists/coverage-requests":null,undefined,[tick]);
 // A person with no insurance grant is refused this read: then there is no write-off for them to decide, and nothing is said. Any other failure is shown.
 const wo=useIns("claim-writeoffs",{limit:100},[tick]);const woFailed=!!wo.failure&&!["permission_denied","grant_denied","identity_denied","module_not_authorized","insurance_not_configured"].includes(wo.failure);
 const invAll=useGet<R[]>("invoices",{limit:100},[tick]);const invById=new Map(listOf(invAll.data).map(x=>[str(x.invoiceId),x]));
  // The drawn shortcut row (PAGES["Approvals"], after the head): shifts counted, draft invoices, disputes, price changes and setup proposals, each counted from its own read and opening its page. A count that could not be read shows a dash, never a number.
  const sh=useGet<R[]>("shifts",{status:"SUBMITTED"},[tick]);const inv=useGet<R[]>("invoices",{status:"DRAFT",limit:200},[tick]);const dsp=useGet<R[]>("disputes",undefined,[tick]);const bl=useGet<{items?:R[]}>("expenses",{status:"DRAFT",limit:200},[tick]);
  // Waiting entries are counted by the service: the price list itself is never read here.
  const tp=useGet<{total?:number}>("config/tariff-prices/page",{status:"DRAFT",limit:1},[tick]);const sv=useGet<{total?:number}>("config/service-tariffs/page",{status:"DRAFT",limit:1},[tick]);
  const [setupN,setSetupN]=useState<number|null>(null);const [setupAt,setSetupAt]=useState("");
  useEffect(()=>{let live=true;void (async()=>{const rs=await Promise.allSettled(SETUP_TABS.map(([k])=>k==="print-templates"?call<unknown>("GET","print/templates"):call<unknown>("GET","config/"+k+"/page",{query:{status:"DRAFT",limit:1}})));if(!live)return;let n=0,ok=0,at="";rs.forEach((r,k)=>{if(r.status!=="fulfilled"||!r.value.ok)return;ok++;const page=r.value.data as {total?:number}|R[];const some=Array.isArray(page)?page.filter(x=>str(x.status)==="DRAFT").length:numv(page.total);if(some&&!at)at=SETUP_TABS[k][0];n+=some;});setSetupAt(at);setSetupN(ok===SETUP_TABS.length?n:null);})();return()=>{live=false;};},[tick]);
 const names=usePatientNames([...listOf(a.data),...listOf(b.data),...listOf(d.data),...listOf(cxReq.data),...listOf(covR.data),...listOf(corr.data)].filter(x=>!x.patientName).map(x=>str(x.patientRef)).concat(wo.rows.map(x=>str(x.patient_ref))));
 const named=(r:R)=>{const n=str(r.patientName)||(r.patientRef?names(r.patientRef):"");return n==="—"?"":n;};
 const rows:Req[]=[...listOf(a.data).map(r=>({...r,patientName:named(r),kind:"Refund" as const,path:"refunds/"+str(r.refundId)})),...listOf(b.data).map(r=>({...r,patientName:named(r),refundId:r.refundId??r.depositRefundId,kind:"Deposit refund" as const,path:"deposit-refunds/"+str(r.refundId??r.depositRefundId)})),
  ...listOf(d.data).map(x=>({...x,refundId:x.chargeId,amountMinor:x.discountRequestedMinor,reason:x.discountRequestBasis,patientName:str(x.patientName)||(()=>{const n=names(x.patientRef);return n&&n!=="—"?n:"";})(),status:"REQUESTED",kind:"Discount" as const,path:"charges/"+str(x.chargeId)+"/discount"})),
  ...listOf(cxReq.data).map(x=>{const inv=invById.get(str(x.invoiceId));return {...x,refundId:x.requestId,amountMinor:inv?numv(inv.totalMinor):undefined,currency:inv?str(inv.currency):undefined,reason:x.reason,patientName:str(x.patientName)||(()=>{const n=names(x.patientRef);return n&&n!=="—"?n:"";})(),kind:"Cancellation" as const,path:"cancellation-requests/"+str(x.requestId)};}),
  ...listOf(covR.data).map(x=>({...x,refundId:x.coverageId,amountMinor:x.limitMinor??undefined,reason:x.basisRef,patientName:str(x.patientName)||(()=>{const n=names(x.patientRef);return n&&n!=="—"?n:"";})(),kind:(str(x.kind)==="EXEMPTION"?"Exemption":"Credit") as Req["kind"],path:"coverages/"+str(x.coverageId)})),
  ...listOf(corr.data).filter(x=>!!CORRECTIONS[str(x.kind)]).map(x=>({...x,refundId:x.requestId,patientName:str(x.patientName)||(()=>{const n=x.patientRef?names(x.patientRef):"";return n&&n!=="—"?n:"";})(),kind:CORRECTIONS[str(x.kind)],path:"correction-requests/"+str(x.requestId)})),
  ...wo.rows.map(x=>({...x,refundId:x.claim_id,amountMinor:x.amount_minor,patientName:(()=>{const n=names(x.patient_ref);return n&&n!=="—"?n:"";})(),requestedBy:x.requested_by,requestedByMe:x.requested_by_me===true,ownDecisionAllowed:x.own_decision_allowed===true,decisionNote:x.decision_note,kind:"Write-off" as const,path:"claim-writeoff-decision/"+str(x.id)}))];
 // What waits for a decision stands first; the rest keeps its order.
 rows.sort((x,y)=>Number(str(y.status)==="REQUESTED")-Number(str(x.status)==="REQUESTED"));
 const st=(r:R)=>stateWord(r.status);const dir=useStaffDirectory();
 const asker=(r:R)=>r.requestedByMe===true||r.capturedByMe===true?w("You"):dir.find(str(r.requestedBy))?.displayName?.trim()||"—";
 const cols:Col<Req>[]=[{t:w("Request"),f:r=><><b>{w(r.kind)}</b><small>{str(r.refundId).slice(0,8).toUpperCase()}</small></>,sort:r=>r.kind},
  {t:w("Patient"),f:r=>str(r.patientName)?<Who n={str(r.patientName)}/>:"—"},{t:w("Amount"),num:true,f:r=>r.amountMinor==null?"—":f.money(r.amountMinor,r.currency),sort:r=>numv(r.amountMinor)},
  {t:w("Reason"),f:r=>str(r.reason)||"—"},{t:w("Asked by"),f:r=>asker(r)},{t:w("State"),f:r=><Badge s={st(r)}/>,sort:r=>st(r)}];
 /** The chosen request with its decision. Whoever asked cannot decide, unless the service says that this hospital allows one person (ownDecisionAllowed); a refusal needs a note, and the version read is sent except for refunds, where
  * the service checks the state. An approved credit or exemption can be revoked with a reason. */
 const panel=(r:Req)=>{const asked=r.requestedByMe===true||r.capturedByMe===true,alone=asked&&r.ownDecisionAllowed===true,mine=asked&&!alone;const perm=r.kind==="Discount"?"m19:discount_approve":r.kind==="Credit"||r.kind==="Exemption"?"m19:coverage_approve":"m19:refund_approve";
  const noPerm=r.kind==="Credit"||r.kind==="Exemption"?w("Your job does not decide credit or exemptions."):w("Your job does not decide refunds.");
  // The billing permissions say nothing about insurance: for a write-off the insurance service answers when the job may not decide.
  const closed=mine?w("You asked for it: another person decides."):r.kind==="Write-off"||flow.can(perm)?undefined:noPerm;
  /** Saves the decision; the answer is empty, or the refusal in words. */
  const decide=async(decision:"APPROVE"|"REJECT",note?:string):Promise<string>=>{
   if(r.kind==="Write-off"){const y=await insApi("POST",r.path,{body:{expectedVersion:numv(r.version),decision,note:note||null}});return y.ok?"":insuranceRefusal(y.error,lang);}
   const x=await call("POST",r.path+"/decision",{body:{decision,note:note||undefined,...(r.kind!=="Refund"&&r.kind!=="Deposit refund"?{expectedVersion:r.version}:{})}});return x.ok?"":refusal(w,x.code);};
  // Two presses: choose the request, then Approve. A refusal opens its reason, because the person who asked must know why.
  const approve:Act={id:"approve",label:w("Approve"),icon:<CheckCheck aria-hidden="true"/>,kind:"p",disabled:closed??(deciding?w("Working…"):undefined),
   onClick:()=>{if(busyRef.current)return;busyRef.current=true;setDeciding(true);void decide("APPROVE").then(e=>{if(e)toast.fail(e);else{setOpen(null);toast.show(w("Saved"));}setTick(t=>t+1);}).finally(()=>{busyRef.current=false;setDeciding(false);});}};
  const refuse:Act={id:"refuse",label:w("Refuse"),icon:<X aria-hidden="true"/>,disabled:closed??(deciding?w("Working…"):undefined),
   form:{title:w("Refuse"),ok:w("Refuse"),icon:<X aria-hidden="true"/>,fields:[{k:"n",label:w("Give the reason for refusing"),type:"area"}],
    run:async v=>{if(!v.n?.trim())return w("Give the reason for refusing");const e=await decide("REJECT",v.n.trim());if(!e)setTick(t=>t+1);return e;}}};
  const revoke:Act={id:"revoke",label:w("Revoke"),icon:<CheckCheck aria-hidden="true"/>,disabled:mine?w("You asked for it: another person decides."):flow.can("m19:coverage_approve")?undefined:w("Your job does not decide credit or exemptions."),
   form:{title:w("Revoke this credit or exemption"),ok:w("Revoke"),info:w("The coverage stops. The debt is owed again from the account figures."),
    fields:[{k:"n",label:w("Reason"),type:"area"}],
    run:async v=>{const x=await call("POST",r.path+"/revoke",{body:{reason:v.n.trim(),expectedVersion:r.version}});if(!x.ok)return refusal(w,x.code);setTick(t=>t+1);return "";}}};
  return <>
   <Who n={str(r.patientName)||w(r.kind)} sub={str(r.refundId).slice(0,8).toUpperCase()+" · "+w(r.kind)}/>
   <Amount label={w(r.kind)}>{r.amountMinor==null?"—":f.money(r.amountMinor,r.currency)}</Amount>
   <KV rows={[[w("Reason"),str(r.reason)||"—"],[w("Asked by"),asker(r)],[w("State"),<Badge key="s" s={st(r)}/>],...(str(r.decisionNote)?[[w("Note"),str(r.decisionNote)] as [string,string]]:[])]}/>
   {r.kind==="Write-off"&&st(r)==="Waiting"&&<Note>{w("If you approve, the claim is closed and the insurer's share goes back to what the patient owes.")}</Note>}
   {r.kind==="Write-off"&&st(r)==="Approved"&&<WrittenOff r={r}/>}
   {alone&&!closed&&st(r)==="Waiting"&&<Note>{w("You decide your own request: this hospital allows one person")}</Note>}
   <Actions items={[st(r)==="Waiting"&&approve,st(r)==="Waiting"&&refuse,(r.kind==="Credit"||r.kind==="Exemption")&&st(r)==="Approved"&&revoke]} open={open} setOpen={setOpen} onDone={m=>{setTick(t=>t+1);toast.show(m);}}/>
   {subjectPath(r)&&<Row><RecordLink href={subjectPath(r)} label={w("Open record")}/></Row>}
  </>;};
 const withN=(label:string,n:number|string|null)=>label+": "+(n===null?"—":n);
 const shN=sh.failure||sh.data===undefined?null:listOf(sh.data).length;
 // The list is read up to 200: a full one says "200+", never a number that stops there.
 const invN=inv.failure||inv.data===undefined?null:atLeast(listOf(inv.data).length);
 // Supplier bills nobody has approved yet. They are signed on the Expenses page, where the bill can be read; this count opens only those.
 const billN=bl.failure||bl.data===undefined?null:listOf(bl.data).length;
 const dspN=dsp.failure||dsp.data===undefined?null:listOf(dsp.data).filter(x=>str(x.status)==="OPEN").length;
 // The two are decided on two pages: a price on the price list, a service charged automatically in Billing setup. Each count opens the page that has its entries.
 const prN=tp.failure||tp.data===undefined?null:numv(tp.data.total);const autoN=sv.failure||sv.data===undefined?null:numv(sv.data.total);const setN=setupN===null||autoN===null?null:setupN+autoN;
 return <Page>
  <Head icon={<CheckCheck/>} title={w("Approvals")} sub={w("Discounts, credit, exemptions, cancellations and refunds")}/>
   <Row>
    <Btn label={withN(shN===1?w("Shift to close"):w("Shifts to close"),shN)} icon={<Clock aria-hidden="true"/>} onClick={()=>{window.location.href="/workforce/billing/cashier-shift-reconciliation";}}/>
    <Btn label={withN(w("Draft invoices"),invN)} icon={<FileText aria-hidden="true"/>} onClick={()=>{window.location.href="/workforce/billing/invoice-review-and-issue?view=draft";}}/>
    <Btn label={withN(w("Disputes"),dspN)} icon={<Flag aria-hidden="true"/>} onClick={()=>{window.location.href="/workforce/billing/invoice-review-and-issue?view=disputed";}}/>
    <Btn label={withN(w("Supplier bills to approve"),billN)} icon={<Wallet aria-hidden="true"/>} onClick={()=>{window.location.href="/workforce/billing/billing-account?tab=expenses&view=draft";}}/>
    <Btn label={withN(w("Price changes"),prN)} icon={<Tags aria-hidden="true"/>} onClick={()=>{window.location.href="/workforce/billing/billing-account?tab=prices"+(prN?"&view=proposed":"");}}/>
    <Btn label={withN(w("Setup proposals"),setN)} icon={<Settings aria-hidden="true"/>} onClick={()=>{window.location.href="/workforce/billing/prices-and-billing-setup"+(setupAt?"?view="+setupAt:"");}}/>
   </Row>
  {(a.failure||b.failure||corr.failure)&&<Note tone="urg">{w(readFailed(a.failure??b.failure??corr.failure))}</Note>}
  {woFailed&&<Note tone="warn">{w("The write-offs of refused claims could not be read.")}</Note>}
  <List label={w("Approvals")} loading={[a,b,d,cxReq,corr,covR].some(x=>x.loading&&x.data===undefined)} rows={rows} cols={cols} rowKey={r=>r.path} search={r=>str(r.refundId)+" "+str(r.patientName)+" "+r.kind}
   chips={["Waiting","Approved","Refused"].map(k=>({key:k,label:w(k)}))} chipOf={r=>[st(r)==="Settled"?"Approved":st(r)]} sel={sel} onSel={k=>{setSel(k);setOpen(null);}} panel={panel} empty={w("Nothing to decide")}/>
  <MobileCheckCard tick={tick} done={m=>{setTick(t=>t+1);toast.show(m);}}/>
  <Grid2 insight>
   <Chart title={w("Requests by kind")} sub={w("Number")}><HBars rows={Object.entries(rows.reduce<Record<string,number>>((m,r)=>{const k=w(r.kind);m[k]=(m[k]??0)+1;return m;},{}))} fmt={String} none={w("Nothing yet")}/></Chart>
   <Chart title={w("Amount asked, by state")} sub={str(rows[0]?.currency)}><Donut rows={Object.entries(rows.filter(r=>str(r.currency)===str(rows[0]?.currency)).reduce<Record<string,number>>((m,r)=>{const k=w(st(r));m[k]=(m[k]??0)+numv(r.amountMinor);return m;},{}))} label={w("Requests by state")} fmt={n=>f.money(n,str(rows[0]?.currency))} short={n=>f.short(n,str(rows[0]?.currency))} unit={str(rows[0]?.currency)} none={w("Nothing yet")}/></Chart>
  </Grid2>
  {toast.node}
 </Page>;
}

/** Payments and deposits still waiting for a supervisor's check: each read marks each one verified or not (cash and gateway-confirmed payments are already verified by the service). Checking records the evidence reference; the service refuses the person who took the money. */
function MobileCheckCard({tick,done}:{tick:number;done:(m:string)=>void}){
 const w=useW();const f=useFmt();const flow=useBillingFlow();const tenders=useTenders();
 const [open,setOpen]=useState<string|null>(null);
 // The service is asked for the unchecked payments only, oldest first: none is hidden behind newer cash receipts.
 const pays=useGet<R[]>("payments",{unchecked:"true"},[tick]);const deps=useGet<{items?:R[]}>("deposits",{limit:200},[tick]);
 const rows:R[]=[...listOf(pays.data).filter(p=>p.verified===false).map(p=>({...p,checkId:str(p.paymentId)})),
  // A deposit given back in full has nothing left to check.
  ...listOf(deps.data).filter(d=>d.verified===false&&numv(d.refundedMinor)<numv(d.amountMinor)).map(d=>({...d,checkId:str(d.depositId),deposit:true}))];
 const names=usePatientNames(rows.filter(p=>!p.patientName).map(p=>str(p.patientRef)).filter(Boolean));
 return <Card title={w("Mobile money, card and bank payments to check")}>
  {!pays.failure&&deps.failure&&<Note tone="warn">{w("The deposits could not be read, so they are missing from this list.")}</Note>}
  {pays.failure?<Note tone="urg">{w(readFailed(pays.failure))}</Note>
   :pays.loading&&pays.data===undefined?<p style={{color:"var(--muted)"}}>{w("Working…")}</p>
   :!rows.length?<p style={{color:"var(--muted)"}}>{w("Nothing to check")}</p>
   :<table className="list-rows cx-tb"><caption className="sr">{w("Mobile money, card and bank payments to check")}</caption>
    <thead><tr><th scope="col">{w("Receipt")}</th><th scope="col">{w("Patient")}</th><th scope="col">{w("How")}</th><th scope="col">{w("Reference")}</th><th scope="col">{w("Amount")}</th><th scope="col"><span className="sr">{w("Action")}</span></th></tr></thead>
    <tbody>{rows.map(p=><tr key={str(p.checkId)}><td data-l={w("Receipt")}>{receiptNo(p.receiptNumber,p.deposit===true)||"—"}{p.deposit===true&&<small>{w("Deposit")}</small>}</td><td data-l={w("Patient")}>{p.patientRef?<Who n={str(p.patientName)||names(p.patientRef)}/>:"—"}</td><td data-l={w("How")}>{tenders.name(p.tenderCode)}</td>
     <td data-l={w("Reference")}>{str(p.externalRef)||"—"}</td><td data-l={w("Amount")}>{f.money(p.amountMinor,p.currency)}</td>
     <td><Actions items={checkPaymentActs(p,w,flow.can("m19:payment_verify"))} open={open} setOpen={setOpen} onDone={done}/></td></tr>)}</tbody></table>}
 </Card>;
}
