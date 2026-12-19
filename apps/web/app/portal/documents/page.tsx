import {portalDocumentPath} from "../../../lib/app-shell/public-page-routes.mjs";
import Link from "next/link";
import {ArrowLeft,CalendarClock,ClipboardList,Eye,FileSearch,FileText,GraduationCap,Printer,UsersRound,type LucideIcon} from "lucide-react";
import styles from "../../../components/patient-portal/forms/forms-list.module.css";
import {M18_DOC_IDS,type M18DocId} from "../../../lib/patient-portal/documents";
import {requestLanguage} from "../../../lib/app-shell/request-language";

/** Public list of the hospital's blank forms (DOC-M18-01..06): one row per form with its purpose, View and Print. No patient data. */
const TEXT={
 en:{title:"Hospital forms",lead:"Blank forms to read or print before your visit. They contain no personal information: fill them in by hand and bring them with you.",view:"View",print:"Print",portal:"Back to the patient portal"},
 fr:{title:"Formulaires de l'hôpital",lead:"Formulaires vierges à lire ou à imprimer avant votre visite. Ils ne contiennent aucune information personnelle : remplissez-les à la main et apportez-les.",view:"Voir",print:"Imprimer",portal:"Retour au portail patient"}
} as const;
const FORMS:Record<M18DocId,{icon:LucideIcon;en:[string,string];fr:[string,string]}>={
 "DOC-M18-01":{icon:FileText,en:["Visit summary","The summary you receive after a consultation: diagnosis, treatment and next steps."],fr:["Résumé de consultation","Le résumé remis après une consultation : diagnostic, traitement et suite des soins."]},
 "DOC-M18-02":{icon:FileSearch,en:["Request access to your health records","Ask for a copy of your medical records, for a chosen period."],fr:["Demande d'accès à votre dossier médical","Demandez une copie de votre dossier médical, pour une période choisie."]},
 "DOC-M18-03":{icon:UsersRound,en:["Caregiver (proxy) access authorization","Allow a relative or caregiver to act for you in the portal."],fr:["Autorisation d'accès d'un aidant (mandataire)","Autorisez un proche ou un aidant à agir pour vous dans le portail."]},
 "DOC-M18-04":{icon:CalendarClock,en:["Appointment reminder","Date, time, clinic and what to bring to your appointment."],fr:["Rappel de rendez-vous","Date, heure, service et ce qu'il faut apporter au rendez-vous."]},
 "DOC-M18-05":{icon:ClipboardList,en:["Health history questionnaire","Your past illnesses, operations, medicines and allergies, filled in before your visit."],fr:["Questionnaire d'antécédents de santé","Vos maladies, opérations, médicaments et allergies, à remplir avant votre visite."]},
 "DOC-M18-06":{icon:GraduationCap,en:["Health education instructions","The instructions explained to you, with your questions and confirmation that you understood."],fr:["Instructions d'éducation à la santé","Les instructions qui vous ont été expliquées, vos questions et votre confirmation."]}
};

export default async function PortalDocuments({searchParams}:{searchParams:Promise<{lang?:string|string[]}>}){
 const locale=await requestLanguage((await searchParams).lang);
 const t=TEXT[locale];
 return <main lang={locale} className={styles.page}>
  <header className={styles.head}><h1>{t.title}</h1><p>{t.lead}</p></header>
  <ul className={styles.list}>{M18_DOC_IDS.map(id=>{
   const f=FORMS[id];const Icon=f.icon;const [name,purpose]=f[locale];const href=portalDocumentPath(id)+"?lang="+locale;
   return <li key={id} className={styles.row}>
    <Icon aria-hidden="true" strokeWidth={2} className={styles.icon}/>
    <div className={styles.text}><h2 id={"f-"+id}>{name}</h2><p>{purpose}</p><span className={styles.code}>{id}</span></div>
    <div className={styles.actions}>
     <Link className="button-secondary" href={href} aria-describedby={"f-"+id}><Eye aria-hidden="true" strokeWidth={2}/>{t.view}</Link>
     <Link className="button-secondary" href={href+"&print=1"} aria-describedby={"f-"+id}><Printer aria-hidden="true" strokeWidth={2}/>{t.print}</Link>
    </div>
   </li>;})}</ul>
  <p className={styles.back}><Link href={"/portal/patient?lang="+locale}><ArrowLeft aria-hidden="true" strokeWidth={2}/> {t.portal}</Link></p>
 </main>;
}
