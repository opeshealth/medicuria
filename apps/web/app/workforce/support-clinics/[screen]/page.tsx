import {notFound} from "next/navigation";
import {SupportClinicsScreen} from "../../../../components/support-clinics/SupportClinicsScreen";
import {inGroup_18,SLUGS_18} from "../../../../components/support-clinics/routes";
import {registerTitle} from "../../../../lib/app-shell/drawn-title";
import {SPEC_18} from "../../../../components/support-clinics/spec-18";
export const generateMetadata=registerTitle(SPEC_18,SLUGS_18,["Support services","Services de soutien"]);

export const dynamic="force-dynamic";
/** Drawing 18, analytics and reporting group: the address segment names the screen; a record is opened with ?record=. */
export default async function Page({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(!inGroup_18("/workforce/support-clinics/",screen))notFound();
 return <SupportClinicsScreen screen={screen}/>;
}