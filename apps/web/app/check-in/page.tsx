import {cookies} from "next/headers";
import {CheckIn} from "../../components/check-in/CheckIn";
import {Logo} from "../../components/brand/Brand";
import {requestLanguage} from "../../lib/app-shell/request-language";
import {patientCookieName} from "../../lib/patient-portal/patient-policy";
import {pointToken} from "../../lib/check-in/return.mjs";
import styles from "../../components/check-in/check-in.module.css";
import {bilingualTitle} from "../../lib/app-shell/page-title";

export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Check-in · Medicuria","Enregistrement · Medicuria",{robots:{index:false,follow:false},referrer:"no-referrer"});

/** Opened by scanning a consultation point's QR. Public: it holds no patient data and no point data until a signed-in request succeeds.
 *  view=patient (reception's Patient phone page): the same page exactly as the patient sees it, without the header, in the frame that already
 *  shows the hospital name and the language button. It only chooses what is drawn and grants nothing. */
export default async function CheckInPage({searchParams}:{searchParams:Promise<{point?:string|string[];lang?:string|string[];view?:string|string[]}>}){
 const params=await searchParams,locale=await requestLanguage(params.lang);
 const name=patientCookieName();
 // Cookie presence only chooses the wording; it never authorizes anything.
 const patient=name!==null&&(await cookies()).has(name);
 if(params.view==="patient")return <main className={styles.page} lang={locale} data-check-in-view="patient">
  <CheckIn lang={locale} token={pointToken(params.point)} patientSession={patient} patientView/>
 </main>;
 return <main className={styles.page} lang={locale}>
  <header className={styles.header}><Logo height={30}/>
   <a href={"/check-in?"+new URLSearchParams({...(pointToken(params.point)?{point:pointToken(params.point)!}:{}),lang:locale==="fr"?"en":"fr"}).toString()} hrefLang={locale==="fr"?"en":"fr"}>{locale==="fr"?"English":"Français"}</a>
  </header>
  <CheckIn lang={locale} token={pointToken(params.point)} patientSession={patient}/>
 </main>;
}
