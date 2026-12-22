"use client";
/**
 * The one-time passwords just made, shown once with a slip to print for each person. They exist only in this open window: closing it drops them,
 * nothing is written to the browser's storage, and the print record carries the title only. The slip is in English and French on one sheet.
 */
import {useRef} from "react";
import {printElement} from "../../consultation/print-document";
import {LetterheadStyles,PrintLetterhead,usePrintLetterhead} from "../../print/Letterhead";
import {showTime} from "../../../lib/facility-profile";
import type {Lang,OneTimePassword,StaffAccount} from "../../../lib/identity-and-access/staff-accounts";
import {refusalText} from "../../../lib/identity-and-access/staff-accounts";
import {Btn,Dialog,Ico} from "./ui";
import css from "./admin-it.module.css";

export type Slip={account:StaffAccount;password:OneTimePassword};
const row={display:"flex",flexWrap:"wrap" as const,gap:"4px 16px",padding:"6px 0",borderBottom:"1px solid #999"},term={minWidth:"15rem"},big={fontSize:"16pt",letterSpacing:".08em",fontFamily:"ui-monospace,monospace"};

export function OneTimeSlips({slips,refused,lang,onClose}:{slips:Slip[];refused:{name:string;code:string}[];lang:Lang;onClose:()=>void}){
 const t=(en:string,fr:string)=>lang==="fr"?fr:en;
 const paper=useRef<HTMLDivElement>(null),head=usePrintLetterhead(lang);
 // The address staff type: the hospital's configured web address, which is the one this page is served from.
 const address=typeof window==="undefined"?"":window.location.origin;
 return <Dialog title={slips.length===1?t("One-time password","Mot de passe à usage unique"):t("One-time passwords","Mots de passe à usage unique")} onClose={onClose} closeLabel={t("Close","Fermer")}>
  {slips.length>0&&<div className="crit" role="alert"><Ico name="alert-triangle"/><div><b>{t("Shown only once","Affiché une seule fois")}</b>
   <span>{t("Print or hand over now. After this window is closed nobody can read a password again; you would make a new one.","Imprimez ou remettez maintenant. Une fois cette fenêtre fermée, personne ne peut relire un mot de passe ; il faudrait en créer un autre.")}</span></div></div>}
  {refused.length>0&&<div className={css.nc} role="alert"><Ico name="alert-triangle"/><div><b>{t("No password for:","Pas de mot de passe pour :")}</b>{refused.map(x=><span key={x.name}>{x.name}: {refusalText(lang,x.code)}</span>)}</div></div>}
  {slips.length>0&&<div className="cx-row"><Btn primary label={slips.length===1?t("Print the slip","Imprimer la fiche"):t(`Print ${slips.length} slips`,`Imprimer ${slips.length} fiches`)} icon="printer"
   onClick={()=>paper.current&&printElement(paper.current,"First sign-in / Première connexion",lang)}/></div>}
  <div ref={paper} lang={lang}><LetterheadStyles/>{slips.map(({account:a,password:p},i)=><article key={a.account_id} className="mc-lh-paper" style={{breakAfter:i<slips.length-1?"page":"auto",marginTop:16}}>
   <PrintLetterhead model={head} lang={lang}/>
   <h3>First sign-in / Première connexion</h3>
   <dl style={{display:"block"}}>
    <div style={row}><dt style={term}>Name / Nom</dt><dd><b>{a.given_name} {a.family_name}</b></dd></div>
    <div style={row}><dt style={term}>Staff ID / Matricule</dt><dd style={big}><b>{p.staff_id}</b></dd></div>
    <div style={row}><dt style={term}>One-time password / Mot de passe à usage unique</dt><dd style={big}><b>{p.one_time_password}</b></dd></div>
    <div style={row}><dt style={term}>Works until / Valable jusqu’au</dt><dd>{showTime(p.expires_at)}</dd></div>
    <div style={row}><dt style={term}>Address / Adresse</dt><dd>{address}</dd></div>
   </dl>
   <p lang="en"><b>Change it at your first sign-in:</b> open the address, type your staff ID and this password, then choose your own. This password was shown only once and works only once. Give it to nobody.</p>
   <p lang="fr"><b>Changez-le à la première connexion :</b> ouvrez l’adresse, saisissez votre matricule et ce mot de passe, puis choisissez le vôtre. Ce mot de passe a été affiché une seule fois et ne sert qu’une fois. Ne le donnez à personne.</p>
  </article>)}</div>
 </Dialog>;
}
