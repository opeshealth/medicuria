"use client";
/**
 * Approvals, as drawn (PAGES["Approvals"]): "Discounts, credit, exemptions, cancellations and refunds"; the requests list (Request, Patient,
 * Amount, Reason, Asked by, State; chips Waiting, Approved, Refused) and the chosen request's panel with Decide (Decision, Note; a refusal
 * needs a note). The person who asked can never decide: the billing service refuses it, and the panel says so before anyone tries.
 * The requests the service records are refunds of a payment and refunds of a deposit; discounts, credit, exemptions and cancellations
 * reach this list when the service records them (backend).
 */
import {useState} from "react";
import {CheckCheck,ShieldCheck} from "lucide-react";
import {call} from "../../../lib/billing-and-cashier/client";
import {useBillingFlow} from "../ui";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {Actions,Amount,Badge,Card,Chart,Donut,Grid2,HBars,Head,KV,List,Note,Page,Who,useToast} from "./Kit";
import type {Act,Col} from "./Kit";
import {listOf,numv,stateWord,str,useFmt,useGet} from "./data";
import type {Row as R} from "./data";
import {refusal} from "./CashierDesk";
import {useW} from "./words";

type Req=R&{kind:"Refund"|"Deposit refund"|"Discount";path:string};
export function Approvals(){
 const w=useW();const f=useFmt();const flow=useBillingFlow();const toast=useToast();
 const [tick,setTick]=useState(0);const [sel,setSel]=useState<string|null>(null);const [open,setOpen]=useState<string|null>(null);
 const a=useGet<R[]>("refunds",undefined,[tick]);const b=useGet<R[]>("deposit-refunds",undefined,[tick]);
 const d=useGet<R[]>(flow.can("m19:discount_approve")?"worklists/discount-requests":null,undefined,[tick]);
 const names=usePatientNames(listOf(d.data).map(x=>str(x.patientRef)));
 const rows:Req[]=[...listOf(a.data).map(r=>({...r,kind:"Refund" as const,path:"refunds/"+str(r.refundId)})),...listOf(b.data).map(r=>({...r,refundId:r.refundId??r.depositRefundId,kind:"Deposit refund" as const,path:"deposit-refunds/"+str(r.refundId??r.depositRefundId)})),
  ...listOf(d.data).map(x=>({...x,refundId:x.chargeId,amountMinor:x.discountRequestedMinor,reason:x.discountRequestBasis,patientName:(()=>{const n=names(x.patientRef);return n&&n!=="—"?n:"";})(),status:"REQUESTED",kind:"Discount" as const,path:"charges/"+str(x.chargeId)+"/discount"}))];
 const st=(r:R)=>stateWord(r.status);const dir=useStaffDirectory();
 const asker=(r:R)=>r.requestedByMe===true||r.capturedByMe===true?w("You"):dir.find(str(r.requestedBy))?.displayName?.trim()||"—";
 const cols:Col<Req>[]=[{t:w("Request"),f:r=><><b>{w(r.kind)}</b><small>{str(r.refundId).slice(0,8).toUpperCase()}</small></>,sort:r=>r.kind},
  {t:w("Patient"),f:r=>str(r.patientName)?<Who n={str(r.patientName)}/>:"—"},{t:w("Amount"),num:true,f:r=>f.money(r.amountMinor,r.currency),sort:r=>numv(r.amountMinor)},
  {t:w("Reason"),f:r=>str(r.reason)||"—"},{t:w("Asked by"),f:r=>asker(r)},{t:w("State"),f:r=><Badge s={st(r)}/>,sort:r=>st(r)}];
 const panel=(r:Req)=>{const mine=r.requestedByMe===true||r.capturedByMe===true;const perm=r.kind==="Discount"?"m19:discount_approve":"m19:refund_approve";
  const dec:Act={id:"dec",label:w("Decide"),icon:<CheckCheck aria-hidden="true"/>,kind:"p",disabled:mine?w("You asked for it: another person decides."):flow.can(perm)?undefined:w("Your job does not decide refunds."),
   form:{title:w("Decide"),ok:w("Save decision"),info:w("The person who asked can never decide."),icon:<ShieldCheck aria-hidden="true"/>,
    fields:[{k:"d",label:w("Decision"),type:"select",options:[{v:"APPROVE",l:w("Approve")},{v:"REJECT",l:w("Refuse")}]},{k:"n",label:w("Note"),type:"area",optional:true}],
    run:async v=>{if(v.d==="REJECT"&&!v.n?.trim())return w("Give the reason for refusing");const x=await call("POST",r.path+"/decision",{body:{decision:v.d,note:v.n?.trim()||undefined,...(r.kind==="Discount"?{expectedVersion:r.version}:{})}});
     if(!x.ok)return refusal(w,x.code);setTick(t=>t+1);return "";}}};
  return <>
   <Who n={str(r.patientName)||w(r.kind)} sub={str(r.refundId).slice(0,8).toUpperCase()+" · "+w(r.kind)}/>
   <Amount label={w(r.kind)}>{f.money(r.amountMinor,r.currency)}</Amount>
   <KV rows={[[w("Reason"),str(r.reason)||"—"],[w("Asked by"),asker(r)],[w("State"),<Badge key="s" s={st(r)}/>],...(str(r.decisionNote)?[[w("Note"),str(r.decisionNote)] as [string,string]]:[])]}/>
   <Actions items={[st(r)==="Waiting"&&dec]} open={open} setOpen={setOpen} onDone={m=>{setTick(t=>t+1);toast.show(m);}}/>
  </>;};
 return <Page>
  <Head icon={<CheckCheck/>} title={w("Approvals")} sub={w("Discounts, credit, exemptions, cancellations and refunds")}/>
  {(a.failure||b.failure)&&<Note tone="urg">{w("The billing service is not answering")}</Note>}
  <List label={w("Approvals")} rows={rows} cols={cols} rowKey={r=>r.path} search={r=>str(r.refundId)+" "+str(r.patientName)+" "+r.kind}
   chips={["Waiting","Approved","Refused"].map(k=>({key:k,label:w(k)}))} chipOf={r=>[st(r)]} sel={sel} onSel={k=>{setSel(k);setOpen(null);}} panel={panel} empty={w("Nothing to decide")}/>
  <Card title={w("Mobile money, card and bank payments to check")}><p style={{color:"var(--muted)"}}>{w("Not available yet: the payments list does not say which payments still need a supervisor's check. Check one from its receipt on Receipts & refunds.")}</p></Card>
  <Grid2 insight>
   <Chart title={w("Requests by kind")} sub={w("Number")}><HBars rows={Object.entries(rows.reduce<Record<string,number>>((m,r)=>{const k=w(r.kind);m[k]=(m[k]??0)+1;return m;},{}))} fmt={String} none={w("Nothing yet")}/></Chart>
   <Chart title={w("Amount asked, by state")} sub={str(rows[0]?.currency)}><Donut rows={Object.entries(rows.filter(r=>str(r.currency)===str(rows[0]?.currency)).reduce<Record<string,number>>((m,r)=>{const k=w(st(r));m[k]=(m[k]??0)+numv(r.amountMinor);return m;},{}))} label={w("Requests by state")} fmt={n=>f.money(n,str(rows[0]?.currency))} short={n=>f.short(n,str(rows[0]?.currency))} unit={str(rows[0]?.currency)} none={w("Nothing yet")}/></Chart>
  </Grid2>
  {toast.node}
 </Page>;
}
