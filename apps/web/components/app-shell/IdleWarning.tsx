"use client";
/** Message shown by the app shell in the last minute before the screen locks itself. It only informs: the shell measures the idle time and locks the
 * screen. */
import {useEffect,useRef,useState} from "react";
import {Clock,MousePointerClick} from "lucide-react";
import styles from "./app-shell.module.css";

const T={
 en:{title:"The screen is about to lock",hint:"Press any key or touch the screen to continue. What you typed stays on this page.",left:(n:number)=>`Locks in ${n} s`,stay:"Continue working"},
 fr:{title:"L’écran va se verrouiller",hint:"Appuyez sur une touche ou touchez l’écran pour continuer. Votre saisie reste sur cette page.",left:(n:number)=>`Verrouillage dans ${n} s`,stay:"Continuer le travail"},
} as const;

/**
 * The warning before the idle lock. It takes no focus, so typing simply goes on and ends it; the shell counts every key, click and touch as
 * use, so the button needs no action of its own. As a popover it also lies over an open window of the page. The words are announced
 * once; the seconds are for the eyes only, so a screen reader is not interrupted every second.
 */
export function IdleWarning({lang,locksAt}:{lang:"en"|"fr";locksAt:number}){
 const box=useRef<HTMLDivElement>(null),t=T[lang];
 const [left,setLeft]=useState(()=>Math.max(0,Math.ceil((locksAt-Date.now())/1000)));
 useEffect(()=>{
  const count=()=>setLeft(Math.max(0,Math.ceil((locksAt-Date.now())/1000)));
  count();
  const timer=window.setInterval(count,500);
  return()=>window.clearInterval(timer);
 },[locksAt]);
 useEffect(()=>{try{box.current?.showPopover?.();}catch{/* already shown */}},[]);
 return <div ref={box} popover="manual" className={styles.idleWarning} data-idle-warning>
  <Clock size={24} aria-hidden="true"/>
  <div role="alert"><strong>{t.title}</strong><p>{t.hint}</p></div>
  <b aria-hidden="true" data-idle-left>{t.left(left)}</b>
  <button type="button"><MousePointerClick size={20} aria-hidden="true"/>{t.stay}</button>
 </div>;
}
