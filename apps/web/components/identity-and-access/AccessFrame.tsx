"use client";
/** Shared frame of the access screens (staff accounts, privileges, sessions, emergency access): page head, states and refusal words. Display only; the
 * identity service decides everything. */
import {BadgeCheck,LogIn,MonitorSmartphone,RefreshCw,ShieldAlert,ShieldCheck,UserPlus,Users,type LucideIcon} from "lucide-react";
import {DrawnHead,Dw15} from "./Drawn15";
import {useCallback,useEffect,useMemo,useState} from "react";
import type {ReactNode} from "react";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {Badge,Field,StateMessage,TabList} from "../dashboards/kit";
import type {Tone} from "../dashboards/kit";
import {colleague,useStaffNames} from "../notes/use-staff-names";
import {readPeople} from "../../lib/identity-and-access/access-people";
import {stateWord} from "../reliability/state-words";
import {unlessLost} from "../../lib/clinical/server-message";
import styles from "../../app/workforce/access-admin/access-admin.module.css";

const ICONS:Record<string,LucideIcon>={"M33-S01":Users,"M33-S02":UserPlus,"M33-S04":BadgeCheck,"M33-S06":MonitorSmartphone,"M33-S07":ShieldAlert};
export type Locale="en"|"fr";
export type LoadState="loading"|"ready"|"signin"|"forbidden"|"error";
export type Notice={ok:boolean;text:string}|null;
const SETUP=/^(m33_not_configured|grant_admin_not_configured|identity_not_configured)$/;
const TEXT={
 en:{loading:"Loading…",signInTitle:"Sign in is required.",signIn:"Sign in with hospital identity",forbidden:"Your role does not allow this page.",
  failed:"This page could not be loaded.",failedNote:"Nothing is shown as current. Check the connection, then try again.",retry:"Try again",
  search:"Search by name",status:"Status",all:"All",noName:"Name not available",refused:"The action was refused. Check the details, then try again."},
 fr:{loading:"Chargement…",signInTitle:"Une connexion est requise.",signIn:"Connexion avec l'identité hospitalière",forbidden:"Votre rôle ne permet pas d'ouvrir cette page.",
  failed:"Cette page n'a pas pu être chargée.",failedNote:"Aucune donnée n'est présentée comme à jour. Vérifiez la connexion, puis réessayez.",retry:"Réessayer",
  search:"Rechercher par nom",status:"Statut",all:"Tous",noName:"Nom non disponible",refused:"L'action a été refusée. Vérifiez les informations, puis réessayez."}
} as const;
const REFUSALS:Record<string,[string,string]>={
 authority_denied:["Your role does not allow this action.","Votre rôle ne permet pas cette action."],
 patient_required:["Choose the patient this access is for.","Choisissez le patient concerné par cet accès."],
 maker_checker_violation:["A second person must decide: you requested this or it concerns you.","Une seconde personne doit décider : vous avez fait la demande ou elle vous concerne."],
 self_grant_forbidden:["You cannot request access for yourself.","Vous ne pouvez pas demander un accès pour vous-même."],
 own_job_right_forbidden:["You hold this job, or have been proposed for it. Another administrator must add rights to it or switch it on again. You can still take rights away.","Vous occupez ce poste, ou vous y êtes proposé(e). Un autre administrateur doit y ajouter des droits ou le réactiver. Vous pouvez toujours en retirer."],
 self_onboard_forbidden:["You cannot open an account for yourself.","Vous ne pouvez pas ouvrir un compte pour vous-même."],
 self_review_forbidden:["You cannot review your own access.","Vous ne pouvez pas revoir votre propre accès."],
 unknown_permission:["One of the permissions is not known.","L'une des permissions est inconnue."],
 unknown_role:["One of the roles is not known.","L'un des rôles est inconnu."],
 unknown_procedure:["This procedure is not known.","Cette procédure est inconnue."],
 invalid_transition:["This record has already been decided.","Cet enregistrement a déjà été décidé."],
 request_expired:["This request has expired.","Cette demande a expiré."],
 stale_version:["The profile changed in the meantime. The latest version is shown; try again.","Le profil a changé entre-temps. La dernière version est affichée ; réessayez."],
 administration_no_clinical:["An administrator profile cannot contain clinical access.","Un profil d'administration ne peut pas contenir d'accès clinique."],
 invalid_request:["Some values are not valid. Check them and try again.","Certaines valeurs ne sont pas valides. Vérifiez-les et réessayez."],
 scope_denied:["This is outside your hospital or work area.","Ceci est hors de votre hôpital ou de votre secteur."],
 permission_not_eligible:["One of the permissions cannot be used for emergency access.","L'une des permissions ne peut pas servir à un accès d'urgence."],
 active_grant_exists:["This person already has active emergency access.","Cette personne a déjà un accès d'urgence actif."],
 grant_still_active:["The access is still active. End it before recording the review.","L'accès est encore actif. Terminez-le avant d'enregistrer la revue."],
 reason_required:["A reason is required.","Un motif est obligatoire."],note_required:["A note is required.","Une note est obligatoire."],
 account_not_active:["This account is not active.","Ce compte n'est pas actif."],not_found:["This record no longer exists.","Cet enregistrement n'existe plus."],
 person_has_a_job:["Not approved: this person has a job, and the request would take its rights away. Add a job or change the rights of the job instead.","Non approuvé : cette personne a un poste, et la demande lui en retirerait les droits. Ajoutez un poste ou changez les droits du poste."],
 workforce_grant_not_current:["Your new rights are arriving. Wait a few seconds and try again. Nothing was saved.","Vos nouveaux droits arrivent. Attendez quelques secondes et réessayez. Rien n'a été enregistré."],
 maker_checker_required:["Another person must do this: you asked for it, or it concerns you.", "Une autre personne doit le faire : vous l'avez demandé, ou cela vous concerne."],
 grant_not_found:["This person holds no access that could be ended.", "Cette personne n'a aucun accès à retirer."],
 no_device_recorded:["No device of this person is known yet. End their sign-ins instead.", "Aucun appareil de cette personne n'est encore connu. Mettez plutôt fin à ses connexions."],
 not_supported:["This step cannot be done here.", "Cette étape ne peut pas être faite ici."],
 idempotency_conflict:["This was already sent with other details. Reload the page.", "Ceci a déjà été envoyé avec d'autres détails. Rechargez la page."],
 request_not_found:["This request no longer exists.", "Cette demande n'existe plus."],
 account_expired:["This account has ended.", "Ce compte est arrivé à sa fin."],
 already_exists:["This has already been recorded.", "Ceci a déjà été enregistré."],
 human_resources_approves:["Human Resources decide this in this hospital.", "Dans cet hôpital, les ressources humaines décident."],
 second_administrator_approves:["A second administrator decides this in this hospital.", "Dans cet hôpital, un second administrateur décide."],
 unavailable:["The service does not answer now. Nothing was changed. Try again.", "Le service ne répond pas. Rien n'a été modifié. Réessayez."],
 pin_required:["Enter your PIN again. Nothing was opened.","Saisissez à nouveau votre code PIN. Rien n'a été ouvert."],
 pin_refused:["Wrong PIN. Nothing was opened.","Code PIN erroné. Rien n'a été ouvert."],
 pin_locked:["Too many wrong PINs. Nothing was opened. Sign in again, then try once more.","Trop de codes PIN erronés. Rien n'a été ouvert. Reconnectez-vous, puis réessayez."],
 pin_check_unavailable:["The PIN cannot be checked now. Nothing was opened.","Le code PIN ne peut pas être vérifié pour le moment. Rien n'a été ouvert."],
 offline:["You are offline. Try again when the connection returns.","Vous êtes hors ligne. Réessayez au retour de la connexion."]
};
/** What a refused action says to staff: plain words, never the refusal code. */
export function refusal(lang:Locale,code:string):string{return REFUSALS[code]?.[lang==="fr"?1:0]??unlessLost(code,lang,TEXT[lang].refused);}

/** Names of staff from the practitioner register and, for whoever works with access, from the staff accounts. A person in neither reads "Name not
 * available", never an identifier. */
export function useWho(lang:Locale){
 const staff=useStaffNames();
 const [people,setPeople]=useState<ReadonlyMap<string,string>>(new Map());
 useEffect(()=>{let on=true;void readPeople().then(p=>{if(on)setPeople(p);});return()=>{on=false;};},[]);
 return useCallback((id:unknown)=>{
  if(typeof id!=="string"||!id)return "—";
  return colleague(staff,id)?.displayName??people.get(id.toLowerCase())??TEXT[lang].noName;
 },[staff,people,lang]);
}

const TONES:Record<string,Tone>={ACTIVE:"good",APPROVED:"good",VERIFIED:"good",ACCEPTED:"good",PENDING:"warning",PENDING_VERIFICATION:"warning",
 REJECTED:"urgent",ESCALATED:"urgent",SUSPENDED:"warning"};
/** A status as a word with its colour. */
export function StatusBadge({lang,code}:{lang:Locale;code:unknown}){
 const key=typeof code==="string"?code:"";
 return <Badge tone={TONES[key]}>{stateWord(lang,key)}</Badge>;
}

/** Status tabs with counts and one search field over rows that are already on the page. Rows waiting for a decision come first. */
export function useWorklist<Row>(rows:Row[],statusOf:(row:Row)=>string,textOf:(row:Row)=>string,lang:Locale,idPrefix:string){
 const t=TEXT[lang];
 const [tab,setTab]=useState("");const [q,setQ]=useState("");
 const statuses=useMemo(()=>[...new Set(rows.map(statusOf))].sort((a,b)=>Number(!a.startsWith("PENDING"))-Number(!b.startsWith("PENDING"))||a.localeCompare(b)),[rows]); // eslint-disable-line react-hooks/exhaustive-deps
 const active=tab&&statuses.includes(tab)?tab:"";
 const term=q.trim().toLowerCase();
 const shown=rows.filter(r=>(!active||statusOf(r)===active)&&(!term||textOf(r).toLowerCase().includes(term)))
  .sort((a,b)=>Number(!statusOf(a).startsWith("PENDING"))-Number(!statusOf(b).startsWith("PENDING")));
 const controls=<div className={styles.filters}>
  <Field lang={lang} label={t.search}><input type="search" value={q} maxLength={80} onChange={e=>setQ(e.target.value)}/></Field>
  <TabList idPrefix={idPrefix} label={t.status} active={active} onChange={setTab}
   tabs={[{key:"",label:t.all,count:rows.length},...statuses.map(x=>({key:x,label:stateWord(lang,x),count:rows.filter(r=>statusOf(r)===x).length,urgent:x.startsWith("PENDING")}))]}/>
 </div>;
 return {shown,controls,active,filtered:Boolean(active||term)};
}

/** Page frame of the access administration screens: the title the menu shows, one line of description, the result of the last
 * action, and the loading, sign-in, not-permitted and failed states. The shell owns padding, menu and language. */
export function AccessFrame({screen,lang,setLang,state,code,lead,notice,onRetry,acts,children}:{
 screen:string;lang:Locale;setLang:(l:Locale)=>void;state:LoadState;code:string;lead:string;notice:Notice;onRetry:()=>void;children:ReactNode;
 /** The actions of the page (New ..., Add ...): drawn in the page head, right of the title, never under the list. Shown once the page is read. */
 acts?:ReactNode;
}){
 const t=TEXT[lang];
 const retry=<button type="button" className="button-secondary" onClick={onRetry}><RefreshCw aria-hidden="true"/>{t.retry}</button>;
 return <Dw15><section className={styles.page} aria-labelledby="access-heading" lang={lang} data-module-id="M33" data-screen-id={screen} data-shared-screen-id={screen==="M33-S07"?"G-S09":undefined}>
  <DrawnHead icon={ICONS[screen]??ShieldCheck} id="access-heading" title={screenLabel(screen,lang)} sub={lead}
   acts={<>{state==="ready"&&acts}<OutsideShell><select value={lang} onChange={e=>setLang(e.target.value as Locale)} aria-label="Language / Langue">
    <option value="en">English</option><option value="fr">Français</option></select></OutsideShell></>}/>
  <div role="status" aria-live="polite" className={styles.status} data-tone={notice?(notice.ok?"ok":"error"):undefined}>{notice?.text}</div>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="signin"&&<StateMessage kind="login" title={t.signInTitle} message={t.signIn} action={<a className="button-primary" href={screenPath("G-S01")}><LogIn aria-hidden="true"/>{t.signIn}</a>}/>}
  {state==="forbidden"&&<StateMessage kind="denied" message={t.forbidden}/>}
  {state==="error"&&(SETUP.test(code)?<div role="alert" className={styles.stack}><RefusalState kind="setup"/><div>{retry}</div></div>
   :<StateMessage kind="error" lang={lang} title={t.failed} message={t.failedNote} onRetry={onRetry} retryLabel={t.retry}/>)}
  {state==="ready"&&children}
 </section></Dw15>;
}
