"use client";
/** Payment files (11-payroll.html): after approval the payment instructions, their confirmation or failure, and the reconciliation. Connected to the payroll service. */
import {facilityInputToIso} from "../../dashboards/kit";
import {BadgeCheck,Download,Eye,FileDown,Landmark,Printer,Scale,Send,X} from "lucide-react";
import {useState} from "react";
import {call,showMoney,validMoney} from "../../../lib/hr/client";
import type {Page} from "../../../lib/hr/client";
import {enumLabel} from "../../../lib/hr/i18n";
import {runState,runStateKey} from "../../../lib/hr/run-steps";
import {DwCard,DwEmpty,DwKv,DwPill} from "../dw/Dw";
import {fmtTime} from "../ui";
import {requestTone,runPeriod,runTone,type Payment,type Run} from "./data";
import {Acts,ActionFail,Crumb,Failed,Loading,M24,PayBtn,PayForm,PayHead,PayList,useApi,useCommand,usePay,refusal,type PayRow} from "./kit";
import {payHref} from "./routes";
import {notInstructed} from "../../../lib/hr/pay-items";

type RunMethods={instructions:{id:string;method:string;bankLayoutId?:string|null;bankName?:string|null}[];totals:{method:string;currency:string;people:number|string;total:string}[]};
const METHOD_KEY:Record<string,"pay.bank"|"pay.momo"|"pay.cash">={BANK:"pay.bank",MOBILE_MONEY:"pay.momo",CASH:"pay.cash"};
type Recon={expectedTotal:string;confirmedTotal:string;reconciled:boolean;discrepancies:{kind:string;staffNumber:string}[];lines:{staffId:string;staffNumber:string;familyName:string;expected:string;state:string}[]};

export function PaymentsList({embedded}:{embedded?:boolean}){
 const {t,lang}=usePay();
 const runs=useApi<Page<Run>>("runs",{page:0,size:100},[],true);
 const rows:PayRow[]=(runs.data?.items??[]).filter(r=>["APPROVED","RECONCILED"].includes(r.status)).map(r=>({key:r.id,search:runPeriod(r),
  status:{key:runStateKey(r),label:runState(lang,r),tone:runTone(r.status)},
  plain:[runPeriod(r),`${showMoney(r.totalNet,lang)} ${String(r.currency).trim()}`,runState(lang,r)],
  cells:[runPeriod(r),<b>{showMoney(r.totalNet,lang)} {String(r.currency).trim()}</b>,<DwPill tone={runTone(r.status)}>{runState(lang,r)}</DwPill>,
   <PayBtn label={t("c.open")} icon={Eye} href={payHref("payments",r.id)}/>]}));
 return <>
  {!embedded&&<PayHead title={t("pay.title")} sub={t("pay.sub")} icon={Landmark}/>}
  <PayList title={t("pay.title")} exportName="payment-files" cols={[t("c.month"),t("c.net"),t("c.state"),""]} rows={rows}
   loading={runs.phase==="loading"} failure={runs.phase==="failed"?runs.failure:null} onRetry={runs.reload}
   note={<p className="fnote">{t("pay.listNote")}</p>}/>
 </>;
}

export function PaymentDetail({runId}:{runId:string}){
 const {t,lang,say}=usePay();
 const run=useApi<Run>(`runs/${runId}`,undefined,[],true);
 const pays=useApi<{items:Payment[]}>(`runs/${runId}/payments`,undefined,[run.data?.version],true);
 const methods=useApi<RunMethods>(`runs/${runId}/payment-methods`,undefined,[run.data?.version,pays.data?.items.length],true);   // V521
 const recon=useApi<Recon>(["APPROVED","RECONCILED"].includes(run.data?.status??"")?`runs/${runId}/reconciliation`:null,undefined,[run.data?.version,pays.data?.items.length]);
 const cmd=useCommand();
 const [dlg,setDlg]=useState<null|{kind:"confirm"|"fail";p:Payment}>(null);
 const r=run.data;
 if(run.phase==="loading"&&!r)return <Loading/>;
 if(run.phase==="failed"&&run.failure&&!r)return <Failed failure={run.failure} onRetry={run.reload}/>;
 if(!r)return null;
 const c=String(r.currency).trim();
 const items=pays.data?.items??[];
 const label=`${runPeriod(r)} · ${showMoney(r.totalNet,lang)} ${c}`;
 const reload=()=>{run.reload();pays.reload();recon.reload();methods.reload();};
 const methodOf=new Map((methods.data?.instructions??[]).map(m=>[m.id,m]));
 const methodWord=(m?:string)=>m?t(METHOD_KEY[m]??"pay.bank"):"";
 const rows:PayRow[]=items.map(p=>({key:p.id,search:`${p.staffNumber} ${p.reference}`,status:{key:p.status,label:enumLabel(lang,"pay",p.status),tone:requestTone(p.status)},
  plain:[p.staffNumber,p.accountMask,`${showMoney(p.amount,lang)} ${String(p.currency).trim()}`,enumLabel(lang,"pay",p.status)],
  cells:[<b>{p.staffNumber}</b>,<>{methodOf.get(p.id)?<>{methodWord(methodOf.get(p.id)!.method)}{methodOf.get(p.id)!.bankName?` · ${methodOf.get(p.id)!.bankName}`:""} · </>:null}{p.accountMask}<small>{p.reference}</small></>,`${showMoney(p.amount,lang)} ${String(p.currency).trim()}`,
   <><DwPill tone={requestTone(p.status)}>{enumLabel(lang,"pay",p.status)}</DwPill>{p.providerRef&&<small>{p.providerRef}{p.confirmedAt?` · ${fmtTime(lang,p.confirmedAt)}`:""}</small>}{p.failureReason&&<small>{p.failureReason}</small>}</>,
   <Acts><PayBtn label={t("pay.confirm")} icon={BadgeCheck} need={M24.paymentConfirm} reason={p.status==="INSTRUCTED"?null:t("c.notPending")} onClick={()=>setDlg({kind:"confirm",p})}/>
    <PayBtn label={t("pay.failed")} icon={X} need={M24.paymentConfirm} reason={p.status==="INSTRUCTED"?null:t("c.notPending")} onClick={()=>setDlg({kind:"fail",p})}/></Acts>]}));
 return <>
  <Crumb label={t("pay.title")} href={payHref("payments")} id={r.id.slice(0,8)}/>
  <PayHead title={`${t("pay.payments")} ${runPeriod(r)}`} sub={`${showMoney(r.totalNet,lang)} ${c}`} icon={Landmark} acts={<>
   <DwPill tone={runTone(r.status)}>{runState(lang,r)}</DwPill>
   <PayBtn label={t("pay.openRun")} icon={Eye} href={payHref("runs",r.id)}/>
   <PayBtn kind="p" label={t("pay.instruct")} icon={Send} need={M24.paymentInstruct} busy={cmd.busy} confirmFor={label} reason={r.status==="APPROVED"?null:t("c.notPending")}
    onClick={()=>void cmd.run(()=>call<{created:number;missingAccounts?:string[]}>("POST",`runs/${r.id}/payments`,{body:{expectedVersion:r.version}}),d=>{
     const left=notInstructed(d.missingAccounts??[],r.lines??[]);
     say(left?t("pay.instructedSome",{n:d.created,who:left}):t("pay.instructed"));reload();})}/>
   {r.paymentFile!==false&&<PayBtn label={t("run.makeFile")} icon={FileDown} need={M24.exportRun} busy={cmd.busy} reason={["APPROVED","RECONCILED"].includes(r.status)?null:t("c.notPending")}
    onClick={()=>void cmd.run(()=>call<{filename:string;content:string;leftOut?:string[]}>("POST",`runs/${r.id}/export`,{body:{}}),d=>{
     const url=URL.createObjectURL(new Blob([d.content],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download=d.filename;a.rel="noopener";document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
     say(d.leftOut?.length?t("run.fileMadeSome",{who:notInstructed(d.leftOut,r.lines??[])}):t("run.fileMade"));})}/>}</>}/>
  <ActionFail failure={cmd.failure} onReload={()=>{reload();cmd.clear();}}/>
  <div className="grid3">{(["pay.bank","pay.momo","pay.cash"] as const).map(k=>{const tot=(methods.data?.totals??[]).filter(x=>METHOD_KEY[x.method]===k);return <DwCard key={k} title={t(k)}>
   {methods.phase==="failed"&&methods.failure?<Failed failure={methods.failure} onRetry={methods.reload}/>:null}
   <DwKv rows={[[t("pay.people"),methods.phase==="ready"?String(tot.reduce((n,x)=>n+Number(x.people),0)):"—"],[t("c.total"),methods.phase==="ready"?(tot.length?tot.map(x=>`${showMoney(x.total,lang)} ${String(x.currency).trim()}`).join(" · "):"0"):"—"]]}/>
   <div className="cx-row"><PayBtn label={t("pay.download")} icon={Download} reason={t("nc.doc")}/><PayBtn label={t("c.print")} icon={Printer} reason={t("nc.doc")}/></div></DwCard>;})}</div>
  <PayList title={t("pay.confirmations")} exportName={`payments-${runPeriod(r)}`} cols={[t("c.employee"),t("c.method"),t("c.amount"),t("c.state"),""]} rows={rows}
   loading={pays.phase==="loading"} failure={pays.phase==="failed"?pays.failure:null} onRetry={pays.reload}/>
  {pays.phase==="ready"&&items.length===0&&r.status==="APPROVED"&&<p className="fnote">{t("pay.notInstructed")}</p>}
  {["APPROVED","RECONCILED"].includes(r.status)&&<DwCard title={t("pay.reconciliation")}>
   {recon.phase==="loading"&&!recon.data?<Loading/>:recon.phase==="failed"&&recon.failure?<Failed failure={recon.failure} onRetry={recon.reload}/>:recon.data?<>
    <DwKv rows={[[t("pay.expected"),`${showMoney(recon.data.expectedTotal,lang)} ${c}`],[t("pay.confirmedTotal"),`${showMoney(recon.data.confirmedTotal,lang)} ${c}`]]}/>
    {recon.data.reconciled?<p><DwPill tone="ok">{t("pay.clean")}</DwPill></p>:recon.data.discrepancies.length>0&&<ul className="tl">{recon.data.discrepancies.map((d,i)=><li key={i}><b>{d.staffNumber}</b><small>{d.kind==="HELD_FOR_APPROVAL"?t("run.heldShort"):d.kind}</small></li>)}</ul>}
    <ul className="tl">{recon.data.lines.map(l=><li key={l.staffId}><b>{l.staffNumber} {l.familyName}</b><small>{showMoney(l.expected,lang)} · {enumLabel(lang,"recon",l.state)}</small></li>)}</ul>
    <Acts><PayBtn kind="p" label={t("pay.reconcile")} icon={Scale} need={M24.reconcile} busy={cmd.busy} confirmFor={label} reason={r.status==="APPROVED"?null:t("c.notPending")}
     onClick={()=>void cmd.run(()=>call("POST",`runs/${r.id}/reconcile`,{body:{expectedVersion:r.version}}),reload,t("pay.reconciled"))}/></Acts></>:<DwEmpty>—</DwEmpty>}
  </DwCard>}
  {dlg?.kind==="confirm"&&<PayForm title={t("pay.confirmTitle")} intro={`${dlg.p.staffNumber} · ${showMoney(dlg.p.amount,lang)} ${String(dlg.p.currency).trim()}`} submit={t("pay.confirm")} onClose={()=>setDlg(null)}
   initial={{currency:String(dlg.p.currency).trim()}}
   fields={[{name:"ref",label:t("pay.providerRef"),required:true,maxLength:120},{name:"amount",label:t("pay.confirmedAmount"),required:true},
    {name:"currency",label:t("run.currency"),required:true,maxLength:3,hint:t("pay.currencyHint")},{name:"at",label:t("pay.confirmedAt"),type:"datetime-local",required:true}]}
   onSubmit={async v=>{
    if(!/^[A-Za-z0-9._:/-]{6,120}$/.test(v.ref.trim()))return t("pay.refBad");
    if(!validMoney(v.amount.trim()))return t("pay.amountBad");
    const x=await call("POST",`payments/${dlg.p.id}/confirmation`,{body:{success:true,providerRef:v.ref.trim(),amount:v.amount.trim(),currency:v.currency.trim().toUpperCase(),confirmedAt:new Date(facilityInputToIso(v.at)).toISOString()}});
    if(x.ok){reload();return null;}return refusal(lang,x);}}/>}
  {dlg?.kind==="fail"&&<PayForm title={t("pay.failTitle")} intro={`${dlg.p.staffNumber} · ${showMoney(dlg.p.amount,lang)}`} submit={t("c.save")} onClose={()=>setDlg(null)}
   fields={[{name:"why",label:t("pay.bankSaid"),type:"area",required:true,maxLength:300}]}
   onSubmit={async v=>{const x=await call("POST",`payments/${dlg.p.id}/confirmation`,{body:{success:false,failureReason:v.why.trim()}});if(x.ok){reload();return null;}return refusal(lang,x);}}/>}
 </>;
}
