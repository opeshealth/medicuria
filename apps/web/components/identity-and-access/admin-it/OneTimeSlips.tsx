"use client";
/**
 * The one-time passwords just made, shown once with a slip to print for each person. They exist only in this open window: closing it drops them,
 * nothing is written to the browser's storage, and the print record carries the title only. The slip is in English and French on one sheet.
 */
import {printDocument} from "../../print/PrintPreview";
import {escapeText} from "../../print/print-text";
import type {PrintDoc} from "../../print/print-doc";
import {showTime} from "../../../lib/facility-profile";
import type {Lang,OneTimePassword,StaffAccount} from "../../../lib/identity-and-access/staff-accounts";
import {refusalText} from "../../../lib/identity-and-access/staff-accounts";
import {Btn,Dialog,Ico} from "./ui";
import css from "./admin-it.module.css";

export type Slip={account:StaffAccount;password:OneTimePassword};
type Fact=[label:{en:string;fr:string},value:string,/** Read letter by letter: large, in a typeface where 0 and O differ. */code?:boolean];
const TITLE={en:"First sign-in",fr:"Première connexion"};
const HOW={en:"Change it at your first sign-in: open the address, type your staff ID and this password, then choose your own. This password was shown only once and works only once. Give it to nobody.",
 fr:"Changez-le à la première connexion : ouvrez l’adresse, saisissez votre matricule et ce mot de passe, puis choisissez le vôtre. Ce mot de passe a été affiché une seule fois et ne sert qu’une fois. Ne le donnez à personne."};
const SLIP_CSS=".mp-slip{border:1px solid var(--border);margin:4px 0 14px}.mp-slip div{display:grid;grid-template-columns:42% 1fr;gap:12px;align-items:center;padding:9px 12px;border-bottom:1px solid var(--border)}.mp-slip div:last-child{border-bottom:0}.mp-slip dt{color:var(--print-muted)}.mp-slip dd{font-weight:600;overflow-wrap:anywhere}.mp-slip .c{font:700 20px ui-monospace,Consolas,monospace;letter-spacing:.08em}";
/** One slip for each person, each on a sheet of its own with the whole letterhead, in both languages. The print record carries the title only. */
function slipsPaper(slips:Slip[],facts:(a:StaffAccount,p:OneTimePassword)=>Fact[]):PrintDoc{
 return {kind:"document",title:TITLE.fr+" / "+TITLE.en,record:{kind:"ONE_TIME_SLIP",title:"First sign-in / Première connexion"},
  sections:slips.flatMap(({account,password},i)=>[...(i?[{type:"sheet" as const}]:[]),
   {type:"drawing" as const,css:SLIP_CSS,html:'<dl class="mp-slip">'+facts(account,password).map(([k,v,code])=>"<div><dt>"+escapeText(k.fr+" / "+k.en)+"</dt><dd"+(code?' class="c"':"")+">"+escapeText(v)+"</dd></div>").join("")+"</dl>"},
   {type:"text" as const,text:HOW.fr},{type:"text" as const,text:HOW.en}])};
}

export function OneTimeSlips({slips,refused,lang,onClose}:{slips:Slip[];refused:{name:string;code:string}[];lang:Lang;onClose:()=>void}){
 const t=(en:string,fr:string)=>lang==="fr"?fr:en;
 // The address staff type: the hospital's configured web address, which is the one this page is served from.
 const address=typeof window==="undefined"?"":window.location.origin;
 const facts=(a:StaffAccount,p:OneTimePassword):Fact[]=>[[{en:"Name",fr:"Nom"},a.given_name+" "+a.family_name],[{en:"Staff ID",fr:"Matricule"},p.staff_id,true],
  [{en:"One-time password",fr:"Mot de passe à usage unique"},p.one_time_password,true],[{en:"Works until",fr:"Valable jusqu’au"},showTime(p.expires_at)],[{en:"Address",fr:"Adresse"},address]];
 return <Dialog title={slips.length===1?t("One-time password","Mot de passe à usage unique"):t("One-time passwords","Mots de passe à usage unique")} onClose={onClose} closeLabel={t("Close","Fermer")}>
  {slips.length>0&&<div className="crit" role="alert"><Ico name="alert-triangle"/><div><b>{t("Shown only once","Affiché une seule fois")}</b>
   <span>{t("Print or hand over now. After this window is closed nobody can read a password again; you would make a new one.","Imprimez ou remettez maintenant. Une fois cette fenêtre fermée, personne ne peut relire un mot de passe ; il faudrait en créer un autre.")}</span></div></div>}
  {refused.length>0&&<div className={css.nc} role="alert"><Ico name="alert-triangle"/><div><b>{t("No password for:","Pas de mot de passe pour :")}</b>{refused.map(x=><span key={x.name}>{x.name}: {refusalText(lang,x.code)}</span>)}</div></div>}
  {slips.length>0&&<div className="cx-row"><Btn primary label={slips.length===1?t("Print the slip","Imprimer la fiche"):t(`Print ${slips.length} slips`,`Imprimer ${slips.length} fiches`)} icon="printer"
   onClick={()=>printDocument(slipsPaper(slips,facts),lang)}/></div>}
  {slips.map(({account:a,password:p})=><article key={a.account_id} className={css.slip}>
   <h3>{TITLE.en} / {TITLE.fr}</h3>
   <dl>{facts(a,p).map(([k,v,big])=><div key={k.en}><dt>{k.en} / {k.fr}</dt><dd className={big?css.slipCode:undefined}><b>{v}</b></dd></div>)}</dl>
   <p lang="en">{HOW.en}</p><p lang="fr">{HOW.fr}</p>
  </article>)}
 </Dialog>;
}
