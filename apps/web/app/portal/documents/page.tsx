import Link from "next/link";
import styles from "../../../components/m18/portal-entry.module.css";
import documentCatalog from "../../../../../registers/hospital-document-template-catalog-v1.json";
import {DOC_STRINGS,M18_DOC_IDS} from "../../../lib/m18/documents";
import {requestLanguage} from "../../../lib/app-shell/request-language";

export default async function PortalDocuments({searchParams}:{searchParams:Promise<{lang?:string|string[]}>}){
 const locale=await requestLanguage((await searchParams).lang);
 const t=DOC_STRINGS[locale];
 const rows=M18_DOC_IDS.map(id=>documentCatalog.templates.find(x=>x.id===id)).filter(Boolean);
 return <main lang={locale} className={styles.page}>
  <h1>{t.title}</h1><p role="note">{t.readonly}</p>
  <ul>{rows.map(r=>r&&<li key={r.id}><Link href={"/portal/documents/"+r.id+"?lang="+locale}>{r.id} - {r.title}</Link></li>)}</ul>
  <p><Link href={"/portal/patient?lang="+locale}>{t.portal}</Link></p>
 </main>;
}
