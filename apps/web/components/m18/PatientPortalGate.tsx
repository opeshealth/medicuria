import {cookies} from "next/headers";
import Link from "next/link";
import styles from "./portal-entry.module.css";
import {PatientPortalLocaleLink} from "./PatientPortalLocaleLink";
import {PatientPortal,type Screen} from "./PatientPortal";
import {patientCookieName} from "../../lib/m18/patient-policy";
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

/** Server component. Fails closed: the portal client mounts only when a patient session cookie is configured AND present.
 * Presence is not authentication: the API route and P03 session verification still decide every call. */
export async function PatientPortalGate({locale,initial}:{locale:Locale;initial?:Screen}){
 const t = TEXT[locale];
 const name = patientCookieName();
 const present = name !== null && (await cookies()).has(name);
 return <main lang={locale} className={styles.page}>
  <nav className={styles.nav} aria-label={t.title}><Link href={"/portal?lang="+locale}>{t.title}</Link><PatientPortalLocaleLink locale={locale} initial={initial}/>{" "}
   <Link href={"/portal/documents?lang=" + locale}>{t.docs}</Link></nav>
  {present ? <PatientPortal initial={initial} initialLocale={locale} /> : <section role="alert" aria-labelledby="pp-h">
   <h1 id="pp-h">{name === null ? t.na : t.signin}</h1>
   <p>{name === null ? t.naBody : t.body}</p>
  </section>}
 </main>;
}
