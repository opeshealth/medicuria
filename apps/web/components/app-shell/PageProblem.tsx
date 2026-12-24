"use client";
/** The page shown when a screen breaks or an address does not exist (app/error.tsx, app/global-error.tsx, app/not-found.tsx). It calls no service and
 * never shows technical details. */
import {useRouter} from "next/navigation";
import {startTransition} from "react";
import {FileQuestion,House,RotateCw,TriangleAlert} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import styles from "./page-problem.module.css";

/* Fixed words only: an error message, digest, path or stack is never shown to the person using the screen. */
const TEXT={
 error:{en:["This page could not be shown","Something went wrong. Check whether your last action was saved before repeating it. Try again, and contact support if it continues."],
  fr:["Cette page n’a pas pu être affichée","Une erreur s’est produite. Vérifiez que votre dernière action a été enregistrée avant de la répéter. Réessayez et contactez l’assistance si le problème persiste."]},
 missing:{en:["Page not found","There is no page at this address. Check the address, or go back to the home page."],
  fr:["Page introuvable","Aucune page n’existe à cette adresse. Vérifiez l’adresse ou revenez à l’accueil."]},
 retry:{en:"Try again",fr:"Réessayer"},
 home:{en:"Home",fr:"Accueil"},
} as const;

export function PageProblem({kind,home="/",reset}:{kind:"error"|"missing";home?:string;reset?:()=>void}){
 const [lang]=useShellLanguage();
 const [title,body]=TEXT[kind][lang];
 const Icon=kind==="error"?TriangleAlert:FileQuestion;
 return <div className={styles.problem} lang={lang} role={kind==="error"?"alert":undefined}>
  <Icon className={styles.icon} size={32} aria-hidden="true"/>
  <h1>{title}</h1><p>{body}</p>
  <div className={styles.actions}>
   {reset&&<Retry reset={reset} label={TEXT.retry[lang]}/>}
   <a className={styles.secondary} href={home}><House size={20} aria-hidden="true"/>{TEXT.home[lang]}</a>
  </div>
 </div>;
}

function Retry({reset,label}:{reset:()=>void;label:string}){
 const router=useRouter();
 return <button type="button" className={styles.primary} onClick={()=>startTransition(()=>{router.refresh();reset();})}>
  <RotateCw size={20} aria-hidden="true"/>{label}</button>;
}
