"use client";
/** Question of the app shell before a sign-out that would lose typed text, in this tab or another one. It only asks; the shell signs out. */
import {useEffect,useRef} from "react";
import {LogOut,Undo2} from "lucide-react";
import styles from "./app-shell.module.css";

const T={
 en:{title:"Sign out now?",here:"There is text on this page that may not be saved. Signing out clears it.",tabs:"There is text in another open tab that may not be saved. Signing out clears it.",stay:"Go back",out:"Sign out"},
 fr:{title:"Se déconnecter maintenant ?",here:"Cette page contient un texte qui n’est peut-être pas enregistré. La déconnexion l’efface.",tabs:"Un autre onglet ouvert contient un texte qui n’est peut-être pas enregistré. La déconnexion l’efface.",stay:"Revenir",out:"Se déconnecter"},
} as const;

/** Asked before a sign-out that would clear typed words. Focus starts on the safe answer, Escape goes back. The shell brings no kit stylesheet to every page, so this is a plain dialog. */
export function SignOutQuestion({lang,where,onStay,onSignOut}:{lang:"en"|"fr";where:"here"|"tabs";onStay:()=>void;onSignOut:()=>void}){
 const box=useRef<HTMLDialogElement>(null),stay=useRef<HTMLButtonElement>(null),t=T[lang];
 useEffect(()=>{const d=box.current;if(d&&!d.open)d.showModal();stay.current?.focus();},[]);
 return <dialog ref={box} className={styles.signOutAsk} aria-labelledby="sign-out-ask" aria-describedby="sign-out-ask-why" data-sign-out-ask={where} onClose={onStay}>
  <h2 id="sign-out-ask">{t.title}</h2>
  <p id="sign-out-ask-why">{t[where]}</p>
  <div>
   <button ref={stay} type="button" className="button-secondary" onClick={onStay}><Undo2 size={20} aria-hidden="true"/>{t.stay}</button>
   <button type="button" className="button-danger" onClick={onSignOut}><LogOut size={20} aria-hidden="true"/>{t.out}</button>
  </div>
 </dialog>;
}
