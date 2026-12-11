import {portalDocumentPath} from "../../../lib/app-shell/public-page-routes.mjs";
import {PrintText} from "../../../components/print-marks/PrintMark";
import Link from "next/link";
import {ArrowLeft,FileText} from "lucide-react";
import styles from "../../../components/patient-portal/portal-entry.module.css";
import documentCatalog from "../../../../../registers/hospital-document-template-catalog-v1.json";
import {DOC_STRINGS,M18_DOC_IDS} from "../../../lib/patient-portal/documents";
import {requestLanguage} from "../../../lib/app-shell/request-language";

export default async function PortalDocuments({searchParams}:{searchParams:Promise<{lang?:string|string[]}>}){
 const locale=await requestLanguage((await searchParams).lang);
 const t=DOC_STRINGS[locale];
 const rows=M18_DOC_IDS.map(id=>documentCatalog.templates.find(x=>x.id===id)).filter(Boolean);
 return <main lang={locale} className={styles.page}>
  <h1>{t.title}</h1><p role="note">{t.readonly}</p>
  <ul>{rows.map(r=>r&&<li key={r.id}><Link href={portalDocumentPath(r.id)+"?lang="+locale}><FileText aria-hidden="true" className="icon-sm"/> <PrintText text={r.title} locale={locale}/></Link></li>)}</ul>
  <p><Link href={"/portal/patient?lang="+locale}><ArrowLeft aria-hidden="true" className="icon-sm"/> {t.portal}</Link></p>
 </main>;
}
