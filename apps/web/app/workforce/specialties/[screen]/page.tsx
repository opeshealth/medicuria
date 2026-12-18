import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {notFound,redirect} from "next/navigation";
import {SupportClinicsScreen} from "../../../../components/support-clinics/SupportClinicsScreen";
import {inGroup_18} from "../../../../components/support-clinics/routes";

export const dynamic="force-dynamic";
// A clinic of drawing 18 (obstetrics-and-gynaecology, cardiology, ...) is drawn here; a coded bookmark of any specialty screen in the catalogue leads to its plain address.
function registered(screen:string):boolean{
 try{return screenPath(screen).split("/")[2]==="specialties";}catch{return false;}
}
export default async function SpecialtyRoute({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(inGroup_18("/workforce/specialties",screen))return <SupportClinicsScreen screen={screen}/>;
 if(!registered(screen))notFound();
 redirect(screenPath(screen));
}