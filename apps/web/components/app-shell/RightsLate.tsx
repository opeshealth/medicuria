"use client";
/** Shown by the shell while a service has not yet said what this person may open: some menu lines and pages are missing then. It asks the server again a
 * few times by itself, and offers a button. The server decides the rights; this only asks. */
import {useEffect} from "react";
import {useRouter} from "next/navigation";
import {RotateCw} from "lucide-react";
import {RIGHTS_AGAIN_MS} from "../../lib/app-shell/rights-late.mjs";
import {READS_BACK} from "../../lib/steady-reads.mjs";
import {lockMarkerPresent} from "./screen-lock.mjs";
import {hasUnsavedText} from "./unsaved-text.ts";
import styles from "./app-shell.module.css";

const T={
 en:{text:"A service is slow to answer, so some of your pages may be missing from the menu. Medicuria asks again by itself.",again:"Try again"},
 fr:{text:"Un service tarde à répondre : certaines de vos pages peuvent manquer dans le menu. Un nouvel essai se fait tout seul.",again:"Réessayer"},
} as const;

export function RightsLate({lang}:{lang:"en"|"fr"}){
 const router=useRouter();
 useEffect(()=>{
  // The page is drawn anew when the rights arrive: never by itself behind the screen lock, without a network, or over words that are not saved.
  const ask=()=>{if(navigator.onLine&&!lockMarkerPresent(document.cookie)&&!hasUnsavedText())router.refresh();};
  const timers=RIGHTS_AGAIN_MS.map(ms=>window.setTimeout(ask,ms));
  window.addEventListener(READS_BACK,ask);
  return()=>{timers.forEach(timer=>window.clearTimeout(timer));window.removeEventListener(READS_BACK,ask);};
 },[router]);
 return <div role="status" className={styles.rightsLate} data-rights-late=""><p>{T[lang].text}</p>
  <button type="button" onClick={()=>router.refresh()}><RotateCw size={20} aria-hidden="true"/>{T[lang].again}</button></div>;
}
