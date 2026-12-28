"use client";
/** Note at the foot of every page (app/layout.tsx) while lists that failed are being read again (lib/steady-reads-browser). Information only; it covers
 * nothing and needs no action. */
import {useEffect,useState} from "react";
import {RotateCw} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime} from "../../lib/facility-profile";
import {readingNote} from "../../lib/steady-reads.mjs";
import {useReadingNote} from "../../lib/steady-reads-browser";
import styles from "./steady-reads.module.css";

/** A small note at the foot of the screen while lists are read again. Nothing is shown for a pause that is over at once. */
export function SteadyReads(){
 const [lang]=useShellLanguage(),{waiting,slow:late,oldFrom}=useReadingNote();
 const busy=waiting>0,[slow,setSlow]=useState(false);
 useEffect(()=>{if(!busy){setSlow(false);return;}const h=setTimeout(()=>setSlow(true),1000);return()=>clearTimeout(h);},[busy]);
 const text=readingNote(lang,{waiting:slow?waiting:0,slow:late,oldFrom},at=>showTime(at,{part:"time"}));
 return <div role="status" className={styles.holder} lang={lang}>{text&&<p className={styles.note} data-reading-note=""><RotateCw size={20} aria-hidden="true"/>{text}</p>}</div>;
}
