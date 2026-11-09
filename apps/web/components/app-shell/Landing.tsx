"use client";
import Link from "next/link";
import {useState} from "react";
import {setShellLang,useShellLangSync} from "../../lib/app-shell/lang-sync";
import styles from "./app-shell.module.css";

const T={
 en:{tagline:"Connected care, safely coordinated.",sub:"Africa medical intelligence synchronized",staff:"Hospital staff",signIn:"Sign in",cont:"Go to your workspace",portal:"Patient portal",notice:"Engineering build. Not clinically certified. Use only the hospital account you were given.",ariaLang:"Language",toEn:"EN, show this page in English",toFr:"FR, show this page in French"},
 fr:{tagline:"Des soins connectés, coordonnés en sécurité.",sub:"Intelligence médicale africaine synchronisée",staff:"Personnel hospitalier",signIn:"Se connecter",cont:"Accéder à votre espace de travail",portal:"Portail patient",notice:"Version d’ingénierie. Non certifiée cliniquement. Utilisez uniquement le compte hospitalier qui vous a été remis.",ariaLang:"Langue",toEn:"EN, afficher cette page en anglais",toFr:"FR, afficher cette page en français"},
} as const;

export function Landing({signedIn}:{signedIn:boolean}){
 const [lang,setLang]=useState<"en"|"fr">("en");
 useShellLangSync(setLang);
 const t=T[lang];
 return <main className="entry" lang={lang}><section className="entry-card">
  <p className="eyebrow">SYNQORIA</p>
  <div role="group" aria-label={t.ariaLang} className={styles.lang}>
   <button type="button" aria-pressed={lang==="en"} aria-label={t.toEn} onClick={()=>{setLang("en");setShellLang("en");}}>EN</button>
   <button type="button" aria-pressed={lang==="fr"} aria-label={t.toFr} onClick={()=>{setLang("fr");setShellLang("fr");}}>FR</button>
  </div>
  <h1>{t.tagline}</h1><p>{t.sub}</p><p className="notice">{t.notice}</p>
  <p><strong>{t.staff}</strong></p>
  <nav className="entry-links" aria-label={t.staff}>
   {signedIn?<Link href="/workforce">{t.cont}</Link>:<a href="/api/operations/auth/start">{t.signIn}</a>}
   <Link href="/portal/patient">{t.portal}</Link>
  </nav>
 </section></main>;
}
