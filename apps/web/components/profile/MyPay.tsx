"use client";
import {Eye,EyeOff,Wallet} from "lucide-react";
import {useState} from "react";
import {Panel} from "../dashboards/kit";
import {HIDDEN_AMOUNT,shownAmount} from "../../lib/hr/client";
import {COPY,day,Facts,label,NotYet} from "./profile-ui";
import type {Lang} from "./profile-ui";
import styles from "./profile.module.css";

export type Pay={contract:{employerCode:string;currency:string;payBasis:string;baseAmount:string;effectiveFrom:string;effectiveTo:string|null}|null;accountMask:string|null};

const copy={
 en:{hidden:"Only you can see your pay. Amounts are hidden on this screen.",shown:"Amounts are showing. Hide them before you leave the screen.",
  show:"Show amounts",hide:"Hide amounts",payslips:"Payslips",
  noPayslips:"Your monthly payslips (gross, deductions, net pay and payment date) are not available here yet. Ask human resources for a copy."},
 fr:{hidden:"Vous seul voyez votre paie. Les montants sont masqués sur cet écran.",shown:"Les montants sont affichés. Masquez-les avant de quitter l’écran.",
  show:"Afficher les montants",hide:"Masquer les montants",payslips:"Bulletins de paie",
  noPayslips:"Vos bulletins mensuels (brut, retenues, net et date de paiement) ne sont pas encore disponibles ici. Demandez une copie aux ressources humaines."}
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
  <Panel title={p.payslips} headingLevel={2}><NotYet lang={lang} what={p.noPayslips}/></Panel>
 </>;
}
