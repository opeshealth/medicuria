"use client";
import {useState} from "react";
import {LogOut,PencilRuler} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {csrfHeader} from "../../lib/clinical-bff";
import styles from "./page-problem.module.css";

/* Owner order (13 and 14 December 2026): a job without a drawing has no screens until the owner draws them. Fixed words only. */
const TEXT={
 en:{title:"Your screens have not been drawn yet",body:"Medicuria is being rebuilt from the hospital's approved drawings. The screens for your job are not drawn yet, so there is nothing to open here. Your account and your records are unchanged. Ask your administrator when your screens will be ready.",signOut:"Sign out",failed:"Sign-out failed. Try again."},
 fr:{title:"Vos écrans ne sont pas encore dessinés",body:"Medicuria est en cours de reconstruction à partir des maquettes approuvées par l’hôpital. Les écrans de votre fonction ne sont pas encore dessinés : il n’y a donc rien à ouvrir ici. Votre compte et vos dossiers ne changent pas. Demandez à votre administrateur quand vos écrans seront prêts.",signOut:"Se déconnecter",failed:"Échec de la déconnexion. Réessayez."},
} as const;

export function NotDrawnYet(){
 const [lang]=useShellLanguage();
 const t=TEXT[lang];
 const [failed,setFailed]=useState(false);
 const signOut=async()=>{
  setFailed(false);
  try{sessionStorage.clear();}catch{/* storage unavailable */}
  try{
   const res=await fetch("/api/operations/auth/logout",{method:"POST",headers:csrfHeader(),credentials:"same-origin",cache:"no-store"});
   if(res.ok){window.location.href="/";return;}
  }catch{/* reported below */}
  setFailed(true);
 };
 return <div className={styles.page}><main id="main" className={styles.problem} lang={lang} data-not-drawn>
  <PencilRuler className={styles.icon} size={32} aria-hidden="true"/>
  <h1>{t.title}</h1><p>{t.body}</p>
  <div className={styles.actions}>
   <button type="button" className={styles.primary} onClick={()=>void signOut()} data-not-drawn-signout><LogOut size={20} aria-hidden="true"/>{t.signOut}</button>
  </div>
  {failed&&<p role="alert">{t.failed}</p>}
 </main></div>;
}
