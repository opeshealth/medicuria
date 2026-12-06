import Link from "next/link";
import {ArrowRight, Files, House, Languages, LogIn, UserRound} from "lucide-react";
import {requestLanguage} from "../../lib/app-shell/request-language";
import styles from "../../components/m18/portal-entry.module.css";

export const metadata={title:"Medicuria patient portal",robots:{index:false,follow:false}};

const copy={
 en:{
  title:"Patient portal", body:"Open your record, request an appointment or read messages from your care team.",
  access:"Patient access", note:"Use your verified patient session to open your own record or that of a dependent you are authorised to represent.",
  enter:"Open patient portal", documents:"Blank document samples",
  samples:"View the hospital’s blank templates. They contain no patient information.",
  browse:"Browse document samples", home:"Back to Medicuria"
 },
 fr:{
  title:"Portail patient", body:"Consultez votre dossier, demandez un rendez-vous ou lisez les messages de votre équipe soignante.",
  access:"Accès patient", note:"Une session patient vérifiée vous permet d’ouvrir votre dossier ou celui d’une personne que vous êtes autorisé à représenter.",
  enter:"Ouvrir le portail patient", documents:"Modèles de documents vierges",
  samples:"Consultez les modèles vierges de l’hôpital. Ils ne contiennent aucune information patient.",
  browse:"Consulter les modèles", home:"Retour à Medicuria"
 }
};

export default async function PortalEntry({searchParams}:{searchParams:Promise<{lang?:string|string[]}>}){
 const locale=await requestLanguage((await searchParams).lang);
 const t=copy[locale],other=locale==="fr"?"en":"fr";
 return <main className={styles.page} lang={locale}>
  <nav className={styles.nav} aria-label={t.title}>
   <Link href={"/?lang="+locale} style={{gap:"var(--space-2)"}}><House aria-hidden="true" className="icon-sm"/>{t.home}</Link>
   <Link href={"/portal?lang="+other} hrefLang={other} style={{gap:"var(--space-2)"}}><Languages aria-hidden="true" className="icon-sm"/>{other==="fr"?"Français":"English"}</Link>
  </nav>
  <h1>{t.title}</h1><p>{t.body}</p>
  <div className={styles.cards}>
   <section className={styles.card}>
    <UserRound aria-hidden="true"/><h2>{t.access}</h2><p>{t.note}</p>
    <Link href={"/portal/patient?lang="+locale} style={{gap:"var(--space-2)"}}><LogIn aria-hidden="true" style={{width:"var(--icon-sm)",height:"var(--icon-sm)"}}/>{t.enter}</Link>
   </section>
   <section className={styles.card}>
    <Files aria-hidden="true"/><h2>{t.documents}</h2><p>{t.samples}</p>
    <Link href={"/portal/documents?lang="+locale} style={{gap:"var(--space-2)"}}><ArrowRight aria-hidden="true" style={{width:"var(--icon-sm)",height:"var(--icon-sm)"}}/>{t.browse}</Link>
   </section>
  </div>
 </main>;
}
