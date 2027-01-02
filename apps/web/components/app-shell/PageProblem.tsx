"use client";
/** The page shown when a screen breaks or an address does not exist (app/error.tsx, app/global-error.tsx, app/not-found.tsx). It never
 * shows technical details; the failure is only told to our own web server, for the IT administrator. */
import {useRouter} from "next/navigation";
import {startTransition,useEffect,useState} from "react";
import {FileQuestion,House,RotateCw,TriangleAlert} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {isOldPage,mayLoadAfresh} from "../../lib/app-shell/old-page.mjs";
import {reportBrowserError} from "../../lib/browser-errors.mjs";
import styles from "./page-problem.module.css";

/* Fixed words only: an error message, digest, path or stack is never shown to the person using the screen. */
const TEXT={
 error:{en:["This page could not be shown","Something went wrong. Check whether your last action was saved before repeating it. Try again, and contact support if it continues."],
  fr:["Cette page n’a pas pu être affichée","Une erreur s’est produite. Vérifiez que votre dernière action a été enregistrée avant de la répéter. Réessayez et contactez l’assistance si le problème persiste."]},
 old:{en:["This page must be loaded again","Medicuria was updated, or the connection was cut, while this page was open. Check whether your last action was saved, then load the page again."],
  fr:["Cette page doit être rechargée","Medicuria a été mis à jour, ou la connexion a été coupée, pendant que cette page était ouverte. Vérifiez que votre dernière action a été enregistrée, puis rechargez la page."]},
 load:{en:"Load the page again",fr:"Recharger la page"},
 missing:{en:["Page not found","There is no page at this address. Check the address, or go back to the home page."],
  fr:["Page introuvable","Aucune page n’existe à cette adresse. Vérifiez l’adresse ou revenez à l’accueil."]},
 retry:{en:"Try again",fr:"Réessayer"},
 home:{en:"Home",fr:"Accueil"},
} as const;

export function PageProblem({kind,home="/",reset,error}:{kind:"error"|"missing";home?:string;reset?:()=>void;/** Only its kind is looked at; it is never shown. */error?:unknown}){
 const [lang]=useShellLanguage();
 // A page from before an update: it is loaded afresh by itself once, and if that does not help the button does the same.
 const old=kind==="error"&&isOldPage(error),[loading,setLoading]=useState(false);
 useEffect(()=>{if(kind==="error")reportBrowserError(error);},[kind,error]);
 useEffect(()=>{
  if(!old)return;
  let store:Storage|null=null;try{store=window.sessionStorage;}catch{/* storage closed */}
  if(mayLoadAfresh(store,Date.now()))window.location.reload();
 },[old]);
 const [title,body]=TEXT[old?"old":kind][lang];
 const Icon=kind==="error"?TriangleAlert:FileQuestion;
 return <div className={styles.problem} lang={lang} role={kind==="error"?"alert":undefined}>
  <Icon className={styles.icon} size={32} aria-hidden="true"/>
  <h1>{title}</h1><p>{body}</p>
  <div className={styles.actions}>
   {old?<button type="button" className={styles.primary} disabled={loading} onClick={()=>{setLoading(true);window.location.reload();}}><RotateCw size={20} aria-hidden="true"/>{TEXT.load[lang]}</button>:reset&&<Retry reset={reset} label={TEXT.retry[lang]}/>}
   <a className={styles.secondary} href={home}><House size={20} aria-hidden="true"/>{TEXT.home[lang]}</a>
  </div>
 </div>;
}

function Retry({reset,label}:{reset:()=>void;label:string}){
 const router=useRouter();
 return <button type="button" className={styles.primary} onClick={()=>startTransition(()=>{router.refresh();reset();})}>
  <RotateCw size={20} aria-hidden="true"/>{label}</button>;
}
