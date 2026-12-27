import Link from "next/link";
import {Languages,LogIn} from "lucide-react";
import {requestLanguage} from "../../lib/app-shell/request-language";
import {bilingualTitle} from "../../lib/app-shell/page-title";
import {readPublicIdentity} from "../../lib/patient-portal/read-public-identity";
import {privacyNotice} from "../../lib/privacy/notice.mjs";
import styles from "../../components/patient-portal/portal-entry.module.css";

// Read at request time: the hospital's name and its own text belong to the running installation, not to the build.
export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Privacy notice · Medicuria","Protection des données · Medicuria",{robots:{index:false,follow:false}});

/** Public: linked from the sign-in page, the patient portal and "My profile". Holds no personal information. */
export default async function PrivacyNoticePage({searchParams}:{searchParams:Promise<{lang?:string|string[]}>}){
 const locale=await requestLanguage((await searchParams).lang),fr=locale==="fr",other=fr?"en":"fr";
 const {identity,display}=await readPublicIdentity(2000);
 const notice=privacyNotice(locale,identity,display);
 return <main className={styles.page} lang={locale} data-privacy-notice={notice.version}>
  <nav className={styles.nav} aria-label={fr?"Navigation":"Navigation"}>
   <Link href={"/login?lang="+locale}><LogIn aria-hidden="true" className="icon-sm"/>{fr?"Page de connexion":"Sign-in page"}</Link>
   <Link href={"/privacy-notice?lang="+other} hrefLang={other} lang={other}><Languages aria-hidden="true" className="icon-sm"/>{fr?"English":"Français"}</Link>
  </nav>
  <h1>{fr?"Protection des données personnelles":"Privacy notice"}</h1>
  {identity.hospitalName&&<p>{identity.hospitalName}</p>}
  {notice.sections.map(([heading,text],i)=><section key={i}>{heading&&<h2>{heading}</h2>}<p>{text}</p></section>)}
 </main>;
}
