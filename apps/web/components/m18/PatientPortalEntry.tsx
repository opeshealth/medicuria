"use client";
import Link from "next/link";
import {FileText,LogIn} from "lucide-react";
import {usePortalLocale} from "./use-portal-locale";
import styles from "./portal-entry.module.css";
import frame from "./patient-portal.module.css";
import {Logo} from "../brand/Brand";
import {PatientPortalLocaleLink} from "./PatientPortalLocaleLink";
import {PatientPortal,type Screen} from "./PatientPortal";
import type {Locale} from "../../lib/m18/patient-i18n";
const TEXT = {
 en: {title: "Patient portal", signin: "Sign in required",
  body: "Use your hospital’s patient sign-in to open your record.",
  signInBtn: "Sign in to Patient Portal",
  na: "The patient portal is not available",
  naBody: "Your hospital’s patient sign-in is unavailable. Contact the patient support team if you need access.",
  docs: "Blank document samples", start: "Patient portal start page", lang: "Français"},
 fr: {title: "Portail patient", signin: "Connexion requise",
  body: "Utilisez la connexion patient de votre établissement pour accéder à votre dossier.",
  signInBtn: "Se connecter au portail patient",
  na: "Le portail patient n'est pas disponible",
  naBody: "La connexion patient de votre établissement est indisponible. Si vous avez besoin d’un accès, contactez l’assistance aux patients.",
  docs: "Modèles de documents vierges", start: "Page de départ du portail patient", lang: "English"}
} as const;

export function PatientPortalEntry({locale:initialLocale,initial,present,configured}:{locale:Locale;initial?:Screen;present:boolean;configured:boolean}){
 const locale=usePortalLocale(initialLocale),t=TEXT[locale];
 // One brand bar in both cases: the portal draws it when the patient session is present, this page draws it otherwise.
 const brand=<Link href={"/portal?lang="+locale} aria-label={t.start}><Logo height={30}/></Link>;
 return <main lang={locale} className={styles.shell}>
  {present?<PatientPortal initial={initial} initialLocale={locale} brand={brand}/>:<>
   <header className={frame.header}>
    <div className={frame.brand}>{brand}<span className={frame.portalName}>{t.title}</span></div>
    <div className={frame.tools}><PatientPortalLocaleLink locale={locale} initial={initial}/></div>
   </header>
   <section role="alert" aria-labelledby="pp-h" className={styles.gate}>
    <h1 id="pp-h">{configured?t.signin:t.na}</h1>
    <p>{configured?t.body:t.naBody}</p>
    {configured&&<p style={{marginTop:"20px"}}><Link href={"/login?lang="+locale} style={{display:"inline-flex",alignItems:"center",gap:"8px",minHeight:"44px",padding:"0 18px",borderRadius:"8px",background:"var(--navy,#073656)",color:"#fff",fontWeight:600,textDecoration:"none"}}><LogIn size={18} aria-hidden="true"/>{t.signInBtn}</Link></p>}
   </section>
  </>}
  <p className={styles.foot}><Link href={"/portal/documents?lang="+locale}><FileText className="icon-md" aria-hidden="true"/>{t.docs}</Link></p>
 </main>;
}
