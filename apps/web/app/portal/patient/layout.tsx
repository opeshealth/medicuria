import type {Metadata} from "next";
import {requestLanguage} from "../../../lib/app-shell/request-language";

export const generateMetadata=async():Promise<Metadata>=>(await requestLanguage())==="fr"
 ?{title:"Portail patient Medicuria",description:"Portail patient (connexion obligatoire par la session patient vérifiée)",robots:{index:false,follow:false}}
 :{title:"Medicuria patient portal",description:"Patient portal (sign-in through the verified patient session is required)",robots:{index:false,follow:false}};
export default function PatientPortalLayout({children}:{children:React.ReactNode}){return <>{children}</>;}
