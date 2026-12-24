"use client";
/** Entry to the portal when the patient is not signed in or the portal is not available. */
import Link from "next/link";
import {FileText,LogIn} from "lucide-react";
import {usePortalLocale} from "./use-portal-locale";
import styles from "./portal-entry.module.css";
import frame from "./patient-portal.module.css";
import {Logo} from "../brand/Brand";
import {PatientPortalLocaleLink} from "./PatientPortalLocaleLink";
import {PatientPortal,type Screen} from "./PatientPortal";
import type {Locale} from "../../lib/patient-portal/patient-i18n";
const TEXT = {
 en: {title: "Patient portal", signin: "Sign in required",
  body: "Use your hospital’s patient sign-in to open your record.",
  signInBtn: "Sign in",
  na: "The patient portal is not available",
  naBody: "Your hospital’s patient sign-in is unavailable. Contact the patient support team if you need access.",
  docs: "Hospital forms", start: "Patient portal start page", lang: "Français"},
 fr: {title: "Portail patient", signin: "Connexion requise",
  body: "Utilisez la connexion patient de votre établissement pour accéder à votre dossier.",
  signInBtn: "Se connecter",
  na: "Le portail patient n'est pas disponible",
  naBody: "La connexion patient de votre établissement est indisponible. Si vous avez besoin d’un accès, contactez l’assistance aux patients.",
  docs: "Modèles de formulaires de l’hôpital", start: "Page de départ du portail patient", lang: "English"}
} as const;

/** First page of the portal: the portal itself with a patient session, otherwise the way to sign in. */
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
   <section aria-labelledby="pp-h" className={styles.gate}>
    <h1 id="pp-h">{configured?t.signin:t.na}</h1>
    <p>{configured?t.body:t.naBody}</p>
    {configured&&<Link className="button-primary" href={"/login?lang="+locale}><LogIn aria-hidden="true"/>{t.signInBtn}</Link>}
   </section>
  </>}
  <p className={styles.foot}><Link href={"/portal/documents?lang="+locale}><FileText className="icon-md" aria-hidden="true"/>{t.docs}</Link></p>
 </main>;
}
