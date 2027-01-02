"use client";
/**
 * The drawn payroll kit (11-payroll.html): frame, buttons with the reason written under them, the form dialog (#veil > #box), the searchable
 * list with chips, sort, export and print, the pending banner, KPI tiles, timeline and the "Not connected" line. It emits the drawing's own
 * class names inside `.dw-11`; pay.module.css holds only the few app rules that differ (flat, icon scale, control heights, focus).
 */
import {SavedNotice,useSavedNotice} from "../../ui/SavedNotice";
import {DateInput} from "../../ui/DateInput";
import {Check,CircleAlert,Download,Plug,Printer,X,type LucideIcon} from "lucide-react";
import Link from "next/link";
import {createContext,useCallback,useContext,useEffect,useId,useMemo,useRef,useState,type ReactNode} from "react";
import {DwBar,DwChips,DwEmpty,DwHead,DwNote,DwPages,DwPill,DwRoot,DwSelect,DwTable,type PillTone} from "../dw/Dw";
import styles from "./pay.module.css";
import {StateMessage,useConfirmDialog} from "../../dashboards/kit";
import {OutsideShell} from "../../app-shell/ShellControls";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {facilityCurrencyCode,useFacilityProfile} from "../../../lib/facility-profile";
import {AMOUNT_WORDS,typedMajor} from "../../../lib/typed-amount";
import {notAllowedReason,useCapabilities,type Capabilities} from "../../ui/ActionButton";
import {colleague,useStaffNames} from "../../notes/use-staff-names";
import {usePreview} from "../../drawn-support/DualPreview";
import {call} from "../../../lib/hr/client";
import type {Failure,Page,Result} from "../../../lib/hr/client";
import {toCsv} from "../../../lib/hr/pay-money";
import {pt} from "../../../lib/hr/pay-i18n";
import type {PayKey,PayVars} from "../../../lib/hr/pay-i18n";
import {safetyLabel,translate} from "../../../lib/hr/i18n";
import type {Key as HrKey,Lang} from "../../../lib/hr/i18n";
import {M24,useLoad} from "../ui";

export {useLoad,M24};
export type {PillTone};

/* ------------------------------------------------------------------ context */
type Ask=ReturnType<typeof useConfirmDialog>["ask"];
export type PayCtx={lang:Lang;t:(k:PayKey,v?:PayVars)=>string;/** A pair of words for a label used once: English, French. */l:(en:string,fr:string)=>string;/** A word of the shared HR dictionary (lib/hr/i18n.ts). */hrt:(k:HrKey,v?:PayVars)=>string;online:boolean;caps:Capabilities;ask:Ask;who:(id:string|null|undefined)=>string|null;say:(m:string)=>void};
const PayContext=createContext<PayCtx|null>(null);
export function usePay():PayCtx{
 const c=useContext(PayContext);
 if(!c)throw new Error("PayProvider is missing");
 return c;
}
const PAYROLL_READ="m24:payroll_read";
const COMP_READ="m24:comp_read";
const PERMS=[...Object.values(M24),PAYROLL_READ,COMP_READ];

/** Language, permissions, names, confirmation and toast for the payroll screens. It draws nothing of its own. */
export function PayProvider({children}:{children:ReactNode}){
 const [lang]=useShellLanguage();
 useFacilityProfile();
 const names=useStaffNames();
 const {ask,dialog}=useConfirmDialog(lang);
 const caps=useCapabilities("hr",PERMS);
 const [online,setOnline]=useState(true);
 const notice=useSavedNotice(),say=notice.say;
 useEffect(()=>{
  setOnline(navigator.onLine);
  const up=()=>setOnline(true),down=()=>setOnline(false);
  window.addEventListener("online",up);window.addEventListener("offline",down);
  return()=>{window.removeEventListener("online",up);window.removeEventListener("offline",down);};
 },[]);
 const t=useCallback((k:PayKey,v?:PayVars)=>pt(lang,k,v),[lang]);
 const who=useCallback((id:string|null|undefined)=>{
  if(!id)return null;
  const found=colleague(names,String(id));
  return found?.displayName??(lang==="fr"?"Nom non disponible":"Name not available");
 },[names,lang]);
 const l=useCallback((en:string,fr:string)=>lang==="fr"?fr:en,[lang]);
 const hrt=useCallback((k:HrKey,v?:PayVars)=>translate(lang,k,v),[lang]);
 const value=useMemo(()=>({lang,t,l,hrt,online,caps,ask,who,say}),[lang,t,l,hrt,online,caps,ask,who,say]);
 return <PayContext.Provider value={value}>{children}{dialog}<SavedNotice notice={notice} id="toast"/></PayContext.Provider>;
}

/** The page frame of a payroll route: the drawing's own scope, the language switch outside the shell, the offline banner. */
export function PayFrame({screen,children}:{screen:string;children:ReactNode}){
 return <PayProvider><PayShell screen={screen}>{children}</PayShell></PayProvider>;
}
function PayShell({screen,children}:{screen:string;children:ReactNode}){
 const {lang,online,t}=usePay();
 const [,setLang]=useShellLanguage();
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 return <section className={styles.page} lang={lang} data-screen-id={screen} aria-labelledby="pay-heading">
  <DwRoot n={11}>
   <OutsideShell><div className={styles.langBar}><select aria-label="Language / Langue" value={lang} onChange={e=>setLang(e.target.value==="fr"?"fr":"en")}>
    <option value="en">English</option><option value="fr">Français</option></select></div></OutsideShell>
   {!online&&<DwNote tone="warn">{t("c.offline")}</DwNote>}
   {children}
  </DwRoot>
 </section>;
}

/** Which of the drawing's five roles this person's permissions match. Presentation only (it picks the home); the service checks every command. Unknown: the officer's. */
export type PayRoleName="officer"|"accountant"|"director"|"hr"|"staff";
export function usePayRole():PayRoleName{
 const {caps}=usePay();
 if(caps.phase!=="known")return "officer";
 if(caps.can(PAYROLL_READ)===false)return "staff";
 if(caps.can(M24.payrollPrepare))return "officer";
 if(caps.can(M24.paymentInstruct)||caps.can(M24.paymentConfirm)||caps.can(M24.reconcile))return "accountant";
 if(caps.can(M24.payrollApprove))return "director";
 // m24:payroll_read alone (the nurse job) is for the own pay: the service refuses everybody else's.
 if(caps.can(COMP_READ)||caps.can(M24.exportRun)||caps.can(M24.staffManage)||caps.can(M24.staffApprove)||caps.can(M24.rulesManage)||caps.can(M24.rulesApprove))return "hr";
 return "staff";
}

/* ------------------------------------------------------------------ head, crumb, banners */
export function PayHead({title,sub,icon,acts}:{title:string;sub?:string;icon:LucideIcon;acts?:ReactNode}){
 return <DwHead id="pay-heading" title={title} sub={sub} icon={icon} acts={acts}/>;
}
export function Crumb({label,href,id}:{label:string;href:string;id:string}){
 return <p className="crumb"><Link className="lnk" href={href}>{label}</Link> / {id}</p>;
}
/** The drawing's pending banner (.tbb) used for "Not connected". Always says why. */
export function NotConnected({reason}:{reason?:string}){
 const {t}=usePay();
 return <div className="tbb" role="note"><Plug aria-hidden="true"/><b>{t("nc.title")}</b><span>{reason?.replace(/^(Not connected|Non relié)\s*:\s*(.)/i,(_m,_p,c:string)=>c.toUpperCase())||t("nc.noService")}</span></div>;
}
export function Alert({title,text,acts}:{title:string;text:string;acts?:ReactNode}){
 return <div className="crit" role="alert"><CircleAlert aria-hidden="true"/><div><b>{title}</b><span>{text}</span></div>{acts}</div>;
}
export function Kpis({items}:{items:{label:string;value:ReactNode;icon:LucideIcon;tone?:"ok"|"warn"|"urg";href?:string;off?:boolean}[]}){
 return <div className="cx-kpis">{items.map((k,i)=>{
  const inner=<><span><k.icon aria-hidden="true"/></span><div><small>{k.label}</small><b>{k.value}</b></div></>;
  const cls=`cx-kpi ${k.tone??""}`;
  return k.href?<Link key={i} className={cls} href={k.href}>{inner}</Link>:<div key={i} className={cls}>{inner}</div>;
 })}</div>;
}
export type TimelineItem={what:string;when?:string;by?:string|null;note?:string|null};
export function Timeline({items,empty}:{items:TimelineItem[];empty:string}){
 if(!items.length)return <DwEmpty>{empty}</DwEmpty>;
 return <ul className="tl">{items.map((l,i)=><li key={i}><b>{l.what}</b>{(l.when||l.by)&&<small>{[l.when,l.by].filter(Boolean).join(" · ")}</small>}{l.note&&<span>{l.note}</span>}</li>)}</ul>;
}

/* ------------------------------------------------------------------ states */
export function Loading(){const {t}=usePay();return <StateMessage kind="loading" message={t("c.loading")}/>;}
export function Failed({failure,onRetry}:{failure:Failure;onRetry?:()=>void}){
 const {t,lang}=usePay();
 if(failure.kind==="unauthorized")return <StateMessage kind="login" title={t("c.signedOut")} message={t("c.signedOutHint")}
  action={<a className="button-primary" href="/login?workspace=operations">{t("c.signIn")}</a>}/>;
 if(failure.kind==="forbidden")return <StateMessage kind="denied" title={t("c.notAllowed")} message={t("c.notAllowedHint")}/>;
 const title=failure.kind==="notfound"?"c.notFound":failure.kind==="offline"?"c.offline":failure.kind==="notconfigured"?"c.notConfigured":"c.error";
 return <StateMessage kind="error" lang={lang} title={t(title)} message={t("c.errorHint")} onRetry={onRetry} retryLabel={t("c.tryAgain")}/>;
}
export function ActionFail({failure,onReload}:{failure:Failure|null;onReload?:()=>void}){
 const {t,lang}=usePay();
 if(!failure)return null;
 if(failure.kind==="unauthorized")return <Failed failure={failure}/>;
 return <div className="crit" role="alert"><CircleAlert aria-hidden="true"/><div><b>{errorWords(lang,failure.code,failure.details)}</b>
  {failure.details.length>0&&<span>{failure.details.map(d=>safetyLabel(lang,d)).join(" · ")}</span>}</div>
  {failure.code==="stale_version"&&onReload&&<button type="button" className="button-secondary b" onClick={onReload}><span>{t("c.reload")}</span></button>}</div>;
}
const ERR:Record<string,[string,string]>={
 payment_file_off:["Payment files of this kind are switched off in the payroll settings.","Les fichiers de paiement de ce type sont désactivés dans les réglages de la paie."],
 advance_person_left:["This person has left, or their final settlement is already entered. The advance can no longer be handed over: stop it in Payroll.","Cette personne est partie, ou son solde de tout compte est déjà saisi. L’avance ne peut plus être versée : arrêtez-la dans la Paie."],
 settlement_debts_changed:["The advances and deductions changed since this settlement was entered. Send it back and enter it again.","Les avances et retenues ont changé depuis la saisie de ce solde. Renvoyez-le et saisissez-le de nouveau."],
 run_takes_stopped_debt:["An advance or deduction in this run was stopped after it was calculated, or a final settlement takes it. Refuse the run and calculate it again.","Une avance ou une retenue de cette paie a été arrêtée après le calcul, ou un solde de tout compte la prend. Refusez la paie et recalculez-la."],
 stale_version:["This record changed. Reload it and try again.","Cette fiche a changé. Rechargez-la et réessayez."],
 approver_must_be_independent:["Another person must approve: nobody approves their own work.","Une autre personne doit approuver : personne n’approuve son propre travail."],
 reason_required:["A reason is needed.","Un motif est nécessaire."],
 invalid_transition:["This step is not possible in the current state.","Cette étape n’est pas possible dans cet état."],
 duplicate_record:["This already exists.","Cela existe déjà."],
 run_already_live:["A run for this month is already in progress.","Une paie de ce mois est déjà en cours."],
 period_locked:["That month is locked.","Ce mois est verrouillé."],
 forbidden:["Your role does not include this action.","Votre rôle ne comprend pas cette action."],
 not_found:["Not found.","Introuvable."],
 hr_answer_lost:["We do not know yet whether it was saved. Press again: it will not be recorded twice.","Nous ne savons pas encore si c’est enregistré. Appuyez de nouveau : rien ne sera enregistré deux fois."],hr_unavailable:["The payroll service did not answer. Try again.","Le service de paie n’a pas répondu. Réessayez."],
 hr_not_configured:["Payroll is not switched on for this hospital.","La paie n’est pas activée pour cet hôpital."],
 offline:["You are offline.","Hors connexion."],
 invalid_rule_set:["The rule set is not valid.","Le jeu de règles n’est pas valide."],
 evidence_mismatch:["The stored lines no longer match the batch: recalculate.","Les lignes ne correspondent plus au lot : recalculez."],
 attendance_overlap:["Attendance overlaps: recalculate the run.","Présences en double : recalculez la paie."],
 reversal_requires_correction:["Money was already confirmed: a correcting run is needed.","Des paiements sont confirmés : une paie rectificative est nécessaire."],
 decider_must_be_independent:["Another person must decide: nobody decides their own request.","Une autre personne doit décider : personne ne décide sa propre demande."],
 own_pay_unknown:["Your sign-in is not linked to a staff file. Open the payroll and confirm there that none of its lines is your own pay.","Votre connexion n’est pas liée à un dossier du personnel. Ouvrez la paie et confirmez-y qu’aucune ligne n’est votre propre paie."],
 own_pay_waiting:["Only the approver's own pay is left. The hospital administrator or the finance manager approves it on the payroll page first.","Il ne reste que la paie de l’approbateur. L’administrateur de l’hôpital ou le responsable financier l’approuve d’abord sur la page de la paie."],
 second_person_no_account:["Another person must approve this. One person alone can do it only when your own staff file and this file both have a linked account, so that nobody approves their own.","Une autre personne doit approuver. Une seule personne ne suffit que si votre propre dossier et celui-ci ont chacun un compte lié, pour que personne n’approuve le sien."],
 decider_is_subject:["Nobody approves their own request.","Personne n’approuve sa propre demande."],
 reviewer_must_be_independent:["Another person must review: nobody reviews their own work.","Une autre personne doit vérifier : personne ne vérifie son propre travail."],
 attachment_too_large:["The file is larger than the hospital allows.","Le fichier dépasse la taille admise par l’hôpital."],
 attachment_type_refused:["The hospital does not accept this kind of file here.","L’hôpital n’accepte pas ce type de fichier ici."],
 attachment_type_mismatch:["The content of this file is not what its name says. Save it again and attach the new copy.","Le contenu de ce fichier ne correspond pas à son type. Enregistrez-le à nouveau et joignez la nouvelle copie."],
 content_digest_mismatch:["The file changed while it was being sent. Attach it again.","Le fichier a changé pendant l’envoi. Joignez-le à nouveau."],
 contract_missing:["No active contract was found. Record it in the staff file with the same employer and country codes, and have it approved.","Aucun contrat actif trouvé. Enregistrez-le dans le dossier du personnel avec les mêmes codes employeur et pays, puis faites-le approuver."],
 pay_rates_old_meaning:["These pay rates were approved when some figures meant something else (council surtax, income tax, broadcasting fee, local tax). Nobody is paid with them: in Statutory deductions, propose the rates again and have another person approve them.","Ces taux de paie ont été approuvés quand certains chiffres avaient un autre sens (CAC, IRPP, RAV, TDL). Personne n’est payé avec eux : dans Retenues légales, proposez de nouveau les taux et faites-les approuver par une autre personne."],
 rules_not_approved:["No approved pay rates cover this whole month. In Statutory deductions, propose rates that start on or before its first day; another person approves them.","Aucun taux de paie approuvé ne couvre tout ce mois. Dans Retenues légales, proposez des taux qui commencent au plus tard le premier jour ; une autre personne les approuve."],
 effective_date_conflict:["Approved rates already start on that day or later. Choose a later first day.","Des taux approuvés commencent déjà ce jour-là ou plus tard. Choisissez une date plus tardive."],
 currency_mismatch:["The currency differs between the contract, the rates and the month. They must be the same.","La devise diffère entre le contrat, les taux et le mois. Elle doit être la même."],
 invalid_period:["Check the month: capital-letter codes, and 31 days at most.","Vérifiez le mois : codes en majuscules, et 31 jours au plus."],
 negative_net:["For this person the deductions are more than the pay. Correct the deductions, then calculate again.","Pour cette personne, les retenues dépassent la paie. Corrigez les retenues, puis recalculez."],
 staff_record_not_linked:["This account is not linked to a staff record. Ask HR to link it.","Ce compte n’est lié à aucune fiche du personnel. Demandez aux RH de le relier."],
 setting_not_approved:["This setting is not approved yet.","Ce paramètre n’est pas encore approuvé."],
 permission_denied:["Your role does not include this action.","Votre rôle ne comprend pas cette action."],
 amount_has_decimals:["Write the amount without decimals, for example 25000 or 25 000. A point is not used for thousands.","Écrivez le montant sans décimales, par exemple 25000 ou 25 000. Le point ne sert pas pour les milliers."],
 invalid_advance:["Check the advance amount and months.","Vérifiez le montant et la durée de l’avance."],
 invalid_repayment:["Check the repayment amount.","Vérifiez le montant du remboursement."],
 invalid_settlement:["Check the final settlement details.","Vérifiez les éléments du solde de tout compte."],
 invalid_part_month:["Check the days worked in the month.","Vérifiez les jours travaillés dans le mois."],
 invalid_question:["Write the question (it cannot be empty).","Écrivez la question (elle ne peut pas être vide)."],
 invalid_field:["Check the values.","Vérifiez les valeurs."],
 invalid_status:["This filter is not valid.","Ce filtre n’est pas valide."],
 invalid_pagination:["This page of the list is no longer valid. Load the list again.","Cette page de la liste n’est plus valide. Rechargez la liste."],
 malformed_request:["The request was not understood. Nothing was saved.","La demande n’a pas été comprise. Rien n’a été enregistré."],
 idempotency_key_required:["The request was not understood. Nothing was saved.","La demande n’a pas été comprise. Rien n’a été enregistré."],
};
/** details: contract_missing also covers a person without a payment account, and invalid_field a hospital that does not pay in cash: other things to do. */
export function errorWords(lang:Lang,code:string,details:readonly string[]=[]):string{
 if(code==="contract_missing"&&details.some(d=>d.startsWith("NO_ACCOUNT")))return lang==="fr"?"Aucun compte de paiement approuvé. Ajoutez-le dans Changements de compte et faites-le approuver.":"No approved payment account. Add it under Account changes and have it approved.";
 if(details.includes("CASH_NOT_ALLOWED"))return lang==="fr"?"Cet hôpital ne paie pas en espèces. Choisissez un autre mode de paiement.":"This hospital does not pay in cash. Choose another way of payment.";
 const e=ERR[code];
 return e?e[lang==="fr"?1:0]:(lang==="fr"?"Action refusée par le service ("+code+").":"The service refused this ("+code+").");
}

/* ------------------------------------------------------------------ buttons */
export type BtnProps={label:string;icon:LucideIcon;onClick?:()=>void;href?:string;kind?:"p"|"s";need?:string;reason?:string|null;busy?:boolean;confirmFor?:string;wide?:boolean};
/** A drawn button. Disabled it says why, in words, under itself: never enabled only to be refused after the click. */
export function PayBtn({label,icon:Icon,onClick,href,kind="s",need,reason,busy,confirmFor,wide}:BtnProps){
 const {online,t,lang,ask,caps}=usePay();
 const why=caps.can(need)===false?notAllowedReason(lang):reason??(onClick&&!online?t("c.offlineReason"):null);
 const id=`why-${useId()}`;
 const cls=`${kind==="p"?"button-primary":"button-secondary"} b${wide?" wide":""}`;
 if(href&&!why)return <Link className={cls} href={href}><Icon aria-hidden="true"/><span>{label}</span></Link>;
 const act=async()=>{
  if(!onClick)return;
  if(confirmFor&&!(await ask({title:label,message:t("c.confirm",{action:label,what:confirmFor}),confirmLabel:label,tone:"primary"})))return;
  onClick();
 };
 return <span className={styles.action}>
  <button type="button" className={cls} disabled={!!why||busy||(!onClick&&!href)} aria-busy={busy||undefined} aria-describedby={why?id:undefined} onClick={()=>void act()}>
   <Icon aria-hidden="true"/><span>{label}</span></button>
  {why&&<span id={id} className={styles.why}>{why}</span>}
 </span>;
}
export function Acts({children}:{children:ReactNode}){return <div className={styles.stackActs}>{children}</div>;}

/* ------------------------------------------------------------------ dialog and forms */
/** The drawing's slide-over: #veil > #box.page.cx. Escape and the Close button leave it; focus returns to the button that opened it. */
export function PayDialog({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
 const {t}=usePay();
 const box=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const opener=document.activeElement as HTMLElement|null;
  const prev=document.body.style.overflow;document.body.style.overflow="hidden";
  box.current?.querySelector<HTMLElement>("input:not([type=hidden]),select,textarea,button.button-primary")?.focus();
  const key=(e:KeyboardEvent)=>{
   if(e.key==="Escape"){e.stopPropagation();onClose();return;}
   if(e.key!=="Tab"||!box.current)return;
   const items=[...box.current.querySelectorAll<HTMLElement>("a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])")];
   if(!items.length)return;
   const first=items[0],last=items[items.length-1];
   if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
   else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
  };
  document.addEventListener("keydown",key);
  return()=>{document.removeEventListener("keydown",key);document.body.style.overflow=prev;opener?.focus?.();};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 return <div id="veil" style={{display:"block",zIndex:"var(--layer-modal)"/* above the bar at the top, which hid the title and Close */}} onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div id="box" className="page cx" role="dialog" aria-modal="true" aria-labelledby="pay-dialog-title" ref={box}>
   <div className="ch"><h2 id="pay-dialog-title">{title}</h2>
    <button type="button" className="button-secondary b" onClick={onClose}><X aria-hidden="true"/><span>{t("c.close")}</span></button></div>
   {children}
  </div></div>;
}

export type FieldSpec={name:string;label:string;type?:"text"|"number"|"date"|"time"|"datetime-local"|"select"|"area"|"check"|"file";required?:boolean;hint?:string;
 options?:{value:string;label:string;off?:string}[];value?:string;min?:number;max?:number;rows?:number;maxLength?:number;/** An amount of money, read by the shared reader. */money?:boolean;
 /** What this field takes from the other answers, such as the highest step of the chosen grade. */from?:(v:Values)=>Partial<FieldSpec>};
export type Values=Record<string,string>;
/** The names every pay form gives to an amount of money. */
const MONEY_NAMES=new Set(["amount","monthly","base","salary","cnpsCap"]);

/**
 * A drawn form. `offReason` set: the form is drawn in full and Save stays off with that reason (nothing is sent anywhere).
 * onSubmit returns an error sentence to show, or null when the service accepted it.
 */
export function PayForm({title,intro,fields:given,submit,onClose,onSubmit,offReason,initial,extra}:{title:string;intro?:string;fields:FieldSpec[];submit:string;onClose:()=>void;
 onSubmit:(v:Values)=>Promise<string|null>;offReason?:string|null;initial?:Values;extra?:ReactNode}){
 const {t,say,lang}=usePay();
 const [v,setV]=useState<Values>(()=>Object.fromEntries(given.map(f=>[f.name,initial?.[f.name]??f.value??""])));
 const fields=given.map(f=>f.from?{...f,...f.from(v)}:f);
 const [err,setErr]=useState("");const [busy,setBusy]=useState(false);
 const set=(n:string,x:string)=>{setV(s=>({...s,[n]:x}));setErr("");};
 const chosenOff=fields.map(f=>f.options?.find(o=>o.value===v[f.name])?.off).find(Boolean)??null;
 const off=offReason??chosenOff;
 async function go(e:React.FormEvent){
  e.preventDefault();
  if(busy||off)return;
  const miss=fields.find(f=>f.required&&f.type!=="check"&&!String(v[f.name]??"").trim());
  if(miss){setErr(t("c.fillIn",{field:miss.label}));return;}
  // "250.000" is never paid as 250: an amount is read before anything is sent.
  const sent={...v};
  for(const f of fields)if((f.money||MONEY_NAMES.has(f.name))&&String(v[f.name]??"").trim()){
   const amount=typedMajor(String(v[f.name]),facilityCurrencyCode());
   if(amount===null){setErr(f.label+": "+AMOUNT_WORDS[lang==="fr"?"fr":"en"]);return;}
   sent[f.name]=amount;
  }
  const bad=fields.find(f=>f.type==="number"&&v[f.name]!==""&&!(Number.isFinite(+v[f.name])&&+v[f.name]>=(f.min??0)&&+v[f.name]<=(f.max??1e12)));
  if(bad){setErr(t("c.checkNumbers")+" "+bad.label);return;}
  setBusy(true);const r=await onSubmit(sent);setBusy(false);
  if(r){setErr(r);return;}
  onClose();say(t("c.saved"));
 }
 return <PayDialog title={title} onClose={onClose}>
  <form className="cx-form" noValidate onSubmit={e=>void go(e)} aria-label={title}>
   {offReason!==undefined&&offReason&&<NotConnected reason={offReason}/>}
   {intro&&<p className="fnote">{intro}</p>}
   {fields.map(f=>{
    const id=`pf-${f.name}`;
    if(f.type==="check")return <label key={f.name} className="chk"><input id={id} type="checkbox" checked={v[f.name]==="1"} onChange={e=>set(f.name,e.target.checked?"1":"")}/> {f.label}</label>;
    const lab=<span>{f.label}{f.required?" *":""}</span>;
    const control=f.type==="select"
     ?<select id={id} value={v[f.name]} required={f.required} onChange={e=>set(f.name,e.target.value)}><option value="">—</option>{(f.options??[]).map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>
     :f.type==="area"?<textarea id={id} rows={f.rows??3} maxLength={f.maxLength} value={v[f.name]} onChange={e=>set(f.name,e.target.value)}/>
     :f.type==="file"?<input id={id} type="file" onChange={e=>set(f.name,e.target.files?.[0]?.name??"")}/>
     :<DateInput id={id} type={f.type??"text"} inputMode={f.type==="number"?"decimal":undefined} min={f.min} max={f.max} maxLength={f.maxLength} value={v[f.name]} onChange={e=>set(f.name,e.target.value)}/>;
    return <label key={f.name} htmlFor={id}>{lab}{control}{f.hint&&<small className="fnote">{f.hint}</small>}</label>;
   })}
   {extra}
   <p id="ferr" role="alert">{err}</p>
   {off&&<p className={styles.why}>{off}</p>}
   <button type="submit" className="button-primary b wide" disabled={busy||!!off}><Check aria-hidden="true"/><span>{submit}</span></button>
  </form>
 </PayDialog>;
}

/* ------------------------------------------------------------------ commands */
/** One command at a time: busy while it runs, the service's refusal kept for the banner, a toast when it was accepted. */
export function useCommand(){
 const {say}=usePay();
 const [busy,setBusy]=useState(false);
 const [failure,setFailure]=useState<Failure|null>(null);
 const run=useCallback(async function<T>(fn:()=>Promise<Result<T>>,ok?:(d:T)=>void,message?:string):Promise<boolean>{
  if(busy)return false;
  setBusy(true);setFailure(null);
  const r=await fn();
  setBusy(false);
  if(!r.ok){setFailure(r);return false;}
  if(message)say(message);
  ok?.(r.data);
  return true;
 },[busy,say]);
 return {busy,failure,run,clear:()=>setFailure(null)};
}
/** A form's answer: the sentence to show, or null when the service accepted it. */
export function refusal(lang:Lang,r:Result<unknown>):string|null{
 if(r.ok)return null;
 // These details only repeat the sentence in code.
 const more=r.details.filter(d=>d!=="POLICY_DOES_NOT_COVER_FULL_PERIOD"&&d!=="NO_PAYABLE_STAFF"&&d!=="CASH_NOT_ALLOWED");
 return errorWords(lang,r.code,r.details)+(more.length?" "+more.map(d=>safetyLabel(lang,d)).join(" · "):"");
}
/* ------------------------------------------------------------------ data */
export function useApi<T>(path:string|null,query?:Record<string,string|number|undefined>,deps:unknown[]=[],refresh=false){
 return useLoad<T>(s=>path?call<T>("GET",path,{signal:s,query}):Promise.resolve({ok:true,status:200,data:undefined as unknown as T}),[path,JSON.stringify(query??{}),...deps],refresh);
}
export type {Failure,Page,Result};

/* ------------------------------------------------------------------ list */
export type PayRow={key:string;cells:ReactNode[];plain:string[];search:string;status?:{key:string;label:string;tone:PillTone}};
/**
 * The drawing's list(): status chips with counts, search, sort, count, the table, then Export and Print list. A list that has no service
 * (`notConnected`) shows its columns, the reason and the same tools, switched off.
 */
export function PayList({title,exportName,cols,rows,loading,failure,onRetry,notConnected,note,size=25,top}:{title:string;exportName:string;cols:string[];rows:PayRow[];
 loading?:boolean;failure?:Failure|null;onRetry?:()=>void;notConnected?:string|true;note?:ReactNode;size?:number;top?:ReactNode}){
 const {t,lang}=usePay();
 const [tab,setTab]=useState("");const [q,setQ]=useState("");const [sort,setSort]=useState("");const [page,setPage]=useState(0);
 const prev=usePreview(lang);
 const kinds=useMemo(()=>{const m=new Map<string,{key:string;label:string;n:number}>();rows.forEach(r=>{if(!r.status)return;const e=m.get(r.status.key);if(e)e.n++;else m.set(r.status.key,{key:r.status.key,label:r.status.label,n:1});});return [...m.values()];},[rows]);
 const shown=useMemo(()=>{
  let r=rows.filter(x=>(!tab||x.status?.key===tab)&&(!q||x.search.toLowerCase().includes(q.toLowerCase())));
  if(sort==="name")r=[...r].sort((a,b)=>a.search.localeCompare(b.search));
  return r;
 },[rows,tab,q,sort]);
 useEffect(()=>setPage(0),[tab,q,sort]);
 const visible=cols.map((c,i)=>({c,i})).filter(x=>x.c);
 const plainCols=visible.map(x=>x.c);
 const plainRows=()=>shown.map(r=>r.plain);
 const doExport=()=>{
  if(!shown.length)return;
  const url=URL.createObjectURL(new Blob([toCsv([plainCols,...plainRows()])],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=exportName+".csv";a.rel="noopener";document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
 };
 const off=notConnected?(notConnected===true?t("nc.noService"):notConnected):null;
 const paged=shown.slice(page*size,(page+1)*size);
 return <>
  <div className="listtools">
   <button type="button" className="button-secondary b" disabled={!!off||shown.length===0} onClick={doExport}><Download aria-hidden="true"/><span>{t("c.export")}</span></button>
   <button type="button" className="button-secondary b" disabled={!!off||shown.length===0} onClick={()=>prev.open({title,table:{columns:plainCols,rows:plainRows()}})}><Printer aria-hidden="true"/><span>{t("c.printList")}</span></button>
  </div>
  <div className="cx-card">
   {top}
   {kinds.length>0&&<DwChips label={t("c.state")} value={tab} onChange={setTab} chips={[{key:"",label:t("c.all"),count:rows.length},...kinds.map(k=>({key:k.key,label:k.label,count:k.n}))]}/>}
   <DwBar search={q} onSearch={setQ} searchLabel={t("c.search")}
    filters={<DwSelect label={t("c.sort")} value={sort} onChange={setSort}><option value="">{t("c.asListed")}</option><option value="name">{t("c.byName")}</option></DwSelect>}
    count={`${shown.length} / ${rows.length}`}/>
   {note}
   <div aria-busy={loading}>
    {loading&&rows.length===0&&<Loading/>}
    {failure&&<Failed failure={failure} onRetry={onRetry}/>}
    {!failure&&!loading&&off&&<><NotConnected reason={off}/><DwTable label={title} keys={[]} cols={cols} rows={[]}/></>}
    {!failure&&!loading&&!off&&shown.length===0&&<DwEmpty>{t("c.nothingHere")}</DwEmpty>}
    {!failure&&!off&&shown.length>0&&<><DwTable label={title} keys={paged.map(r=>r.key)} cols={cols} rows={paged.map(r=>r.cells)}/>
     <DwPages page={page} size={size} total={shown.length} onPage={setPage} previous={t("c.prev")} next={t("c.next")}/></>}
   </div>
  </div>
  {prev.node}
 </>;
}
export function pill(label:string,tone:PillTone){return <DwPill tone={tone}>{label}</DwPill>;}
export {DwChips,DwEmpty,DwPill};
