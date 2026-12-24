"use client";
/**
 * The self check-in and public screens role of the portal drawing (no sign-in): My work, Self check-in, Waiting room display, Verify a document,
 * Reports, Notifications and Help, in the drawing's own shell. The three public pages are the live ones (/check-in, /queue-display, /verify): each
 * drawn screen opens its live page; nothing here reads or writes a patient record. Reports and Notifications read the live waiting-room board of one point (?point=).
 */
import Link from "next/link";
import {useSearchParams} from "next/navigation";
import type {ReactNode} from "react";
import {Dw20} from "../drawn/Dw20";
import {Logo} from "../brand/Brand";
import {Card,Head,Ico,Kpis,Kv,cx} from "./portal-kit";
import {usePortalLocale} from "./use-portal-locale";
import {PublicQueueRegister} from "./PublicQueueRegister";
import styles from "./portal-drawn.module.css";
import type {Locale} from "./portal-text";

type Id="home"|"checkin"|"queue"|"verify"|"reports"|"notices"|"help";
const MENU:Id[]=["home","checkin","queue","verify","reports","notices","help"];
const LIVE:Partial<Record<Id,string>>={checkin:"/check-in",queue:"/queue-display",verify:"/verify"};
const ICON:Record<Id,string>={home:"home",checkin:"device-tablet",queue:"device-tv",verify:"qrcode",reports:"chart-bar",notices:"bell",help:"help-circle"};
const T={
 en:{title:"Self check-in and public screens",menu:"Menu",open:"Open",
  home:["My work","Where each public screen is."],checkin:["Self check-in","Find the appointment, confirm identity, take a number."],queue:["Waiting room display","Numbers and rooms only, never names."],
  verify:["Verify a document","Check a printed code; no clinical detail is shown."],reports:["Reports","Each register by state, with a printed copy."],notices:["Notifications","Urgent ones cannot be turned off."],help:["Help","How this workspace works."],
  live:"Opens the live page for this screen.",checkinBtn:"Check in",queueBtn:"Waiting room display",verifyBtn:"Enter a code",commonTasks:"Common tasks",
  reportsNo:"A public screen keeps no register, so there is nothing to report here.",noticesNo:"The public screens receive no notifications.",nothing:"Nothing here.",notConnected:"Not connected.",
  welcome:"Welcome",role:"Self check-in and public screens",screens:"Public screens"},
 fr:{title:"Borne et écrans publics",menu:"Menu",open:"Ouvrir",
  home:["Accueil","Où se trouve chaque écran public."],checkin:["Borne d'accueil","Retrouver le rendez-vous, numéro."],queue:["Écran d'attente","Numéros et salles, jamais de noms."],
  verify:["Vérifier un document","Vérifier un code ; aucun détail clinique."],reports:["Rapports","Chaque registre par état, imprimable."],notices:["Notifications","Les urgentes ne peuvent pas être désactivées."],help:["Aide","Fonctionnement."],
  live:"Ouvre la page en service pour cet écran.",checkinBtn:"S’enregistrer",queueBtn:"Écran d'attente",verifyBtn:"Saisir un code",commonTasks:"Tâches courantes",
  reportsNo:"Un écran public ne garde aucun registre : il n'y a rien à rapporter ici.",noticesNo:"Les écrans publics ne reçoivent aucune notification.",nothing:"Rien ici.",notConnected:"Non connecté.",
  welcome:"Bienvenue",role:"Borne et écrans publics",screens:"Écrans publics"}
};
/** Public pages of the hospital. They never show a name; the queue pages need the code of a waiting point. */
export function PortalPublic({initialLocale="en"}:{initialLocale?:Locale}){
 const lang=usePortalLocale(initialLocale),t=T[lang],q=useSearchParams();
 const asked=q.get("view") as Id|null,screen:Id=asked&&MENU.includes(asked)?asked:"home";
 const point=q.get("point");
 const href=(id:Id)=>"/portal/public?view="+id+"&lang="+lang+(point?"&point="+encodeURIComponent(point):"");
 const live=(id:Id,label:string):ReactNode=>LIVE[id]?<Link className="button-primary b" href={LIVE[id]+"?lang="+lang}><Ico name={ICON[id]}/><span>{label}</span></Link>:null;
 const body=screen==="home"?<>
   <Head icon="home" title={t.home[0]} sub={t.home[1]}/>
   <Kpis label={t.screens} items={(["checkin","queue","verify"] as Id[]).map(id=>({key:id,label:t[id][0],value:t.open,icon:ICON[id]}))}/>
   <div className="cx-card"><div className="cx-row">{live("checkin",t.checkinBtn)}{live("queue",t.queueBtn)}{live("verify",t.verifyBtn)}</div></div></>
  :screen==="checkin"||screen==="queue"||screen==="verify"?<>
   <Head icon={ICON[screen]} title={t[screen][0]} sub={t[screen][1]} actions={live(screen,screen==="checkin"?t.checkinBtn:screen==="queue"?t.queueBtn:t.verifyBtn)}/>
   <Card title={t[screen][0]}><p className="fnote">{t.live}</p></Card></>
  :screen==="reports"?<><Head icon="chart-bar" title={t.reports[0]} sub={t.reports[1]}/><PublicQueueRegister lang={lang} point={q.get("point")} mode="reports"/></>
  :screen==="notices"?<><Head icon="bell" title={t.notices[0]} sub={t.notices[1]}/><PublicQueueRegister lang={lang} point={q.get("point")} mode="notices"/></>
  :<><Head icon="help-circle" title={t.help[0]} sub={t.help[1]}/><Card title={t.commonTasks}><Kv rows={(["checkin","queue","verify"] as Id[]).map(id=>[<><Ico name={ICON[id]}/> {t[id][0]}</>,t[id][1]])}/></Card></>;
 return <Dw20 className={styles.shell}>
  <header className="top" lang={lang}>
   <div className={styles.topin}>
    <span className="brand" data-logo=""><Link href={"/portal?lang="+lang} aria-label={t.title}><Logo height={30}/></Link></span>
    <div className={styles.tools}><Link className="button-secondary b" href={"/portal/public?view="+screen+"&lang="+(lang==="fr"?"en":"fr")} hrefLang={lang==="fr"?"en":"fr"}>{lang==="fr"?"English":"Français"}</Link></div>
   </div>
  </header>
  <nav id="side" aria-label={t.title}>{MENU.map(id=><Link key={id} href={href(id)} className={cx("nav",id===screen&&"on")} aria-current={id===screen?"page":undefined} style={{textDecoration:"none"}}><Ico name={ICON[id]}/><span>{t[id][0]}</span></Link>)}</nav>
  <main id="main" className="page cx">{body}</main>
 </Dw20>;
}
