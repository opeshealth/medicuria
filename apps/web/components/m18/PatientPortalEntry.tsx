"use client";
import Link from "next/link";
import {usePortalLocale} from "./use-portal-locale";
import styles from "./portal-entry.module.css";
import {PatientPortalLocaleLink} from "./PatientPortalLocaleLink";
import {PatientPortal,type Screen} from "./PatientPortal";
import type {Locale} from "../../lib/m18/patient-i18n";
const TEXT = {
 en: {title: "Patient portal", signin: "Sign in required",
  body: "Use your hospital’s patient sign-in to open your record.",
  na: "The patient portal is not available",
  naBody: "Your hospital’s patient sign-in is unavailable. Contact the patient support team if you need access.",
  docs: "Portal document samples", lang: "Français"},
 fr: {title: "Portail patient", signin: "Connexion requise",
  body: "Utilisez la connexion patient de votre établissement pour accéder à votre dossier.",
  na: "Le portail patient n'est pas disponible",
  naBody: "La connexion patient de votre établissement est indisponible. Si vous avez besoin d’un accès, contactez l’assistance aux patients.",
  docs: "Modèles de documents du portail", lang: "English"}
} as const;

export function PatientPortalEntry({locale:initialLocale,initial,present,configured}:{locale:Locale;initial?:Screen;present:boolean;configured:boolean}){
 const locale=usePortalLocale(initialLocale),t=TEXT[locale];
 return <main lang={locale} className={styles.page}>
  <nav className={styles.nav} aria-label={t.title}><Link href={"/portal?lang="+locale}>{t.title}</Link><PatientPortalLocaleLink locale={locale} initial={initial}/>{" "}<Link href={"/portal/documents?lang="+locale}>{t.docs}</Link></nav>
  {present?<PatientPortal initial={initial} initialLocale={locale}/>:<section role="alert" aria-labelledby="pp-h"><h1 id="pp-h">{configured?t.signin:t.na}</h1><p>{configured?t.body:t.naBody}</p></section>}
 </main>;
}
