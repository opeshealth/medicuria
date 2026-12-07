"use client";
import {LogIn,RefreshCw} from "lucide-react";
import Link from "next/link";
import {workspaceNavigationIntent} from "../../lib/app-shell/navigation-intent";
import type {ReactNode} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {OutsideShell} from "../app-shell/ShellControls";
import type {Locale,Strings} from "../../lib/m29/hierarchy";

export type LoadState="loading"|"authorized"|"signin"|"forbidden"|"unavailable";
type Props={screenId:string;name:string;nameFr:string;locale:Locale;setLocale:(l:Locale)=>void;t:Strings;state:LoadState;notice:string;onRefresh:()=>void;children:ReactNode};
/** Header, language switch and fail-closed states shared by the two dedicated M29 screens. */
export function M29ScreenFrame({screenId,name,nameFr,locale,setLocale,t,state,notice,onRefresh,children}:Props){
 return <section className={styles.opsWorkbench} aria-labelledby="m29-heading" lang={locale} data-module-id="M29" data-screen-id={screenId}>
  <div className={styles.opsHeader}>
   <div>
    <h1 id="m29-heading">{locale==="fr"?nameFr:name}</h1></div>
   <div className={styles.opsToolbar}>
    <OutsideShell><label className={styles.opsField}><span>EN / FR</span>
     <select value={locale} onChange={e=>setLocale(e.target.value as Locale)} aria-label="Language / Langue">
      <option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell>
    <button type="button" onClick={onRefresh}><RefreshCw aria-hidden="true"/>{t.refresh}</button>
   </div>
  </div>
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}
   {state==="loading"&&<p>{t.loading}</p>}</div>
  {state==="signin"&&<div className={styles.opsGate}><h2>{t.signin}</h2><a href="/login?workspace=operations" className={styles.opsLink}><LogIn aria-hidden="true" className="icon-md"/>{t.signinLink}</a></div>}
  {state==="forbidden"&&<div className={styles.opsGate}><h2>{t.forbidden}</h2></div>}
  {state==="unavailable"&&<div className={styles.opsGate}><h2>{t.unavailable}</h2></div>}
  {state==="authorized"&&children}
  <nav className={styles.opsBack} aria-label={t.opsNav}><Link href="/workforce#app-content" onClick={event=>workspaceNavigationIntent(event,"/workforce")}>{t.allModules}</Link></nav>
 </section>;
}
