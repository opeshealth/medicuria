"use client";
import {Eye,EyeOff,FileText,Printer,Wallet} from "lucide-react";
import {useEffect,useState} from "react";
import {Panel,StateMessage,WorklistTable} from "../dashboards/kit";
import type {Column} from "../dashboards/kit";
import {usePreview} from "../drawn-support/DualPreview";
import {payslipDoc} from "../hr/pay/docs";
import {call,HIDDEN_AMOUNT,shownAmount} from "../../lib/hr/client";
import type {Result} from "../../lib/hr/client";
import {payslipParts} from "../../lib/hr/my-payslips";
import type {MyPayslip,MyPayslips} from "../../lib/hr/my-payslips";
import {COPY,day,Facts,label,LoadFailure} from "./profile-ui";
import type {Lang} from "./profile-ui";
import styles from "./profile.module.css";

export type Pay={contract:{employerCode:string;currency:string;payBasis:string;baseAmount:string;effectiveFrom:string;effectiveTo:string|null}|null;accountMask:string|null};

const copy={
 en:{hidden:"Only you can see your pay. Amounts are hidden on this screen.",shown:"Amounts are showing. Hide them before you leave the screen.",
  show:"Show amounts",hide:"Hide amounts",payslips:"Payslips",
  noPayslips:"No approved payslip yet. It appears here when the month is approved.",unlinked:"Your account is not linked to a staff record yet. Ask human resources to link it.",reading:"Reading your payslips…",
  period:"Month",gross:"Gross",deductions:"Deductions",net:"Net pay",document:"Payslip",open:"View and print"},
 fr:{hidden:"Vous seul voyez votre paie. Les montants sont masqués sur cet écran.",shown:"Les montants sont affichés. Masquez-les avant de quitter l’écran.",
  show:"Afficher les montants",hide:"Masquer les montants",payslips:"Bulletins de paie",
  noPayslips:"Aucun bulletin approuvé pour le moment. Il apparaît ici quand le mois est approuvé.",unlinked:"Votre compte n’est pas encore associé à un dossier du personnel. Demandez aux ressources humaines de l’associer.",reading:"Lecture de vos bulletins…",
  period:"Mois",gross:"Brut",deductions:"Retenues",net:"Net à payer",document:"Bulletin",open:"Voir et imprimer"}
};

/** The person's own contract pay and pay account. Read-only: only human resources change it, with a second person's approval. */
export function MyPay({lang,pay}:{lang:Lang;pay:Pay|undefined}){
 const t=COPY[lang],p=copy[lang];
 const [visible,setVisible]=useState(false);
 const c=pay?.contract;
 return <>
  <Panel title={t.pay} icon={Wallet} description={t.payNote}>
   <div className={styles.notice} role="status">
    {visible?<Eye aria-hidden="true" className="icon-md"/>:<EyeOff aria-hidden="true" className="icon-md"/>}
    <span>{visible?p.shown:p.hidden}</span>
    <button type="button" className={visible?"button-secondary":"button-primary"} aria-pressed={visible} onClick={()=>setVisible(v=>!v)}>
     {visible?<EyeOff aria-hidden="true"/>:<Eye aria-hidden="true"/>}{visible?p.hide:p.show}</button>
   </div>
   {c?<Facts rows={[[t.employer,c.employerCode],[t.basis,label(c.payBasis,lang)],
     [t.amount,shownAmount(c.baseAmount,lang,visible)+" "+c.currency],[t.from,day(c.effectiveFrom)],[t.to,day(c.effectiveTo)]]}/>
    :<p>{t.noContract}</p>}
   <Facts rows={[[t.account,pay?.accountMask?(visible?pay.accountMask:HIDDEN_AMOUNT):t.noAccount]]}/>
  </Panel>
  <MyPayslipList lang={lang} visible={visible}/>
 </>;
}

/** The person's own approved payslips (GET me/payslips; the service finds the person from the sign-in). Amounts follow the Show button above; the document shows them. */
function MyPayslipList({lang,visible}:{lang:Lang;visible:boolean}){
 const p=copy[lang],preview=usePreview(lang);
 const [state,setState]=useState<Result<MyPayslips>|null>(null),[tick,setTick]=useState(0);
 useEffect(()=>{
  const control=new AbortController();
  void call<MyPayslips>("GET","me/payslips",{signal:control.signal}).then(r=>{if(!control.signal.aborted)setState(r);});
  return()=>control.abort();
 },[tick]);
 const mine=state?.ok?state.data:null,items=mine?.items??[];
 const amount=(v:string,x:MyPayslip)=>shownAmount(v,lang,visible)+" "+String(x.currency).trim();
 const columns:Column<MyPayslip>[]=[
  {key:"period",label:p.period,render:x=>day(x.periodStart)+" – "+day(x.periodEnd)},
  {key:"gross",label:p.gross,numeric:true,render:x=>amount(x.gross,x)},
  {key:"deductions",label:p.deductions,numeric:true,render:x=>amount(x.totalDeductions,x)},
  {key:"net",label:p.net,numeric:true,render:x=>amount(x.net,x)},
  {key:"open",label:p.document,render:x=><button type="button" className={styles.secondary} onClick={()=>{const {run,line}=payslipParts(x,mine?.staff,mine?.slipLanguage);preview.open(payslipDoc(lang,run,line));}}><Printer size={18} aria-hidden="true"/>{p.open}</button>},
 ];
 return <Panel title={p.payslips} icon={FileText} headingLevel={2}>
  {!state&&<StateMessage kind="loading" message={p.reading}/>}
  {state&&!state.ok&&<LoadFailure failure={state} lang={lang} onRetry={()=>{setState(null);setTick(n=>n+1);}}/>}
  {mine&&!mine.linked&&<StateMessage kind="unavailable" message={p.unlinked}/>}
  {mine?.linked&&(items.length===0?<StateMessage kind="empty" message={p.noPayslips}/>:<WorklistTable caption={p.payslips} columns={columns} rows={items} rowKey={x=>x.id}/>)}
  {preview.node}
 </Panel>;
}
