/** Start page of the patient portal, open to everybody. It holds no patient data. */
import Link from "next/link";
import {ArrowRight, Files, House, Languages, LogIn, ShieldCheck, UserRound} from "lucide-react";
import {requestLanguage} from "../../lib/app-shell/request-language";
import styles from "../../components/patient-portal/portal-entry.module.css";
import {bilingualTitle} from "../../lib/app-shell/page-title";

export const generateMetadata=bilingualTitle("Medicuria patient portal","Portail patient Medicuria",{robots:{index:false,follow:false}});

const copy={
 en:{
  title:"Patient portal", body:"See your appointments, your results and your documents, and read messages from your care team.",
  access:"Your record", note:"Sign in to open your own record, or the record of someone you look after and are allowed to act for.",
  enter:"Sign in", documents:"Hospital forms",privacy:"Privacy notice",
  samples:"See the hospital’s blank forms before your visit. They contain no personal information.",
  browse:"See the forms", home:"Hospital home page"
 },
 fr:{
  title:"Portail patient", body:"Consultez vos rendez-vous, vos résultats et vos documents, et lisez les messages de votre équipe soignante.",
  access:"Votre dossier", note:"Connectez-vous pour ouvrir votre dossier, ou celui d’une personne dont vous vous occupez et que vous pouvez représenter.",
  enter:"Se connecter", documents:"Formulaires de l’hôpital",privacy:"Protection des données",
  samples:"Consultez les formulaires vierges de l’hôpital avant votre visite. Ils ne contiennent aucune information personnelle.",
  browse:"Voir les formulaires", home:"Page d’accueil de l’hôpital"
 }
};

export default async function PortalEntry({searchParams}:{searchParams:Promise<{lang?:string|string[]}>}){
 const locale=await requestLanguage((await searchParams).lang);
 const t=copy[locale],other=locale==="fr"?"en":"fr";
 return <main className={styles.page} lang={locale}>
  <nav className={styles.nav} aria-label={t.title}>
   <Link href={"/?lang="+locale} style={{gap:"var(--space-2)"}}><House aria-hidden="true" className="icon-sm"/>{t.home}</Link>
   <Link href={"/portal?lang="+other} hrefLang={other} style={{gap:"var(--space-2)"}}><Languages aria-hidden="true" className="icon-sm"/>{other==="fr"?"Français":"English"}</Link>
   <Link href={"/privacy-notice?lang="+locale} style={{gap:"var(--space-2)"}}><ShieldCheck aria-hidden="true" className="icon-sm"/>{t.privacy}</Link>
  </nav>
  <h1>{t.title}</h1><p>{t.body}</p>
  <div className={styles.cards}>
   <section className={styles.card}>
    <UserRound aria-hidden="true"/><h2>{t.access}</h2><p>{t.note}</p>
    <Link href={"/portal/patient?lang="+locale} style={{gap:"var(--space-2)"}}><LogIn aria-hidden="true" className="icon-sm"/>{t.enter}</Link>
   </section>
   <section className={styles.card}>
    <Files aria-hidden="true"/><h2>{t.documents}</h2><p>{t.samples}</p>
    <Link href={"/portal/documents?lang="+locale} style={{gap:"var(--space-2)"}}><ArrowRight aria-hidden="true" className="icon-sm"/>{t.browse}</Link>
   </section>
  </div>
 </main>;
}
