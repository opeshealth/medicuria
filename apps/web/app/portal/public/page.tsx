import {Suspense} from "react";
import {requestLanguage} from "../../../lib/app-shell/request-language";
import {PortalPublic} from "../../../components/patient-portal/PortalPublic";
import {bilingualTitle} from "../../../lib/app-shell/page-title";

export const generateMetadata=bilingualTitle("Medicuria public screens","Écrans publics Medicuria",{robots:{index:false,follow:false}});

/** The self check-in and public screens role of the portal drawing. No sign-in; it reads and writes no patient record. */
export default async function PublicScreensPage({searchParams}:{searchParams:Promise<{lang?:string|string[]}>}){
 const locale=await requestLanguage((await searchParams).lang);
 return <Suspense><PortalPublic initialLocale={locale}/></Suspense>;
}
