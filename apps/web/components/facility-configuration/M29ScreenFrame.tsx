"use client";
/** Frame shared by the hospital settings page and the review page. Display only; it shows the state it is given. */
import {LogIn,RefreshCw,Settings} from "lucide-react";
import {useContext,type ReactNode} from "react";
import {OutsideShell} from "../app-shell/ShellControls";
import {StateMessage} from "../dashboards/kit";
import {AREA,type Locale} from "./text";
import {UnderSettings} from "./under-settings";
import styles from "./facility-configuration.module.css";

export type LoadState="loading"|"authorized"|"signin"|"forbidden"|"unavailable";
type Props={screenId:string;title:string;lead?:string;locale:Locale;setLocale:(l:Locale)=>void;state:LoadState;onRefresh:()=>void;children:ReactNode};
/** Page frame of the hospital settings screens: one title, one Refresh, and the loading, sign-in, not-permitted and failed states. */
export function M29ScreenFrame({screenId,title,lead,locale,setLocale,state,onRefresh,children}:Props){
 const t=AREA[locale];
 // Under the drawn Settings page this is the second heading of the page, not another page.
 const Title=useContext(UnderSettings)?"h2":"h1";
 const retry=<button type="button" className="button-secondary" onClick={onRefresh}><RefreshCw aria-hidden="true"/>{t.retry}</button>;
 return <section className={styles.page} aria-labelledby="m29-heading" lang={locale} data-module-id="M29" data-screen-id={screenId}>
  <div className={styles.head}>
   <div className={styles.titleRow}><span className={styles.mark}><Settings aria-hidden="true"/></span><div><Title id="m29-heading">{title}</Title>{lead&&<p className={styles.lead}>{lead}</p>}</div></div>
   <div className={styles.toolbar}>
    <OutsideShell><select value={locale} onChange={e=>setLocale(e.target.value as Locale)} aria-label="Language / Langue">
     <option value="en">English</option><option value="fr">Français</option></select></OutsideShell>
    {state==="authorized"&&<button type="button" className="button-secondary" onClick={onRefresh}><RefreshCw aria-hidden="true"/>{t.refresh}</button>}
   </div>
  </div>
  {state==="loading"&&<StateMessage kind="loading" message={t.loadingPage}/>}
  {state==="signin"&&<StateMessage kind="login" message={t.signin} action={<a href="/login?workspace=operations"><LogIn aria-hidden="true" className="icon-md"/> {t.signinLink}</a>}/>}
  {state==="forbidden"&&<StateMessage kind="denied" message={t.denied}/>}
  {state==="unavailable"&&<StateMessage kind="error" title={t.unavailable} message={t.unavailableNote} action={retry}/>}
  {state==="authorized"&&children}
 </section>;
}
