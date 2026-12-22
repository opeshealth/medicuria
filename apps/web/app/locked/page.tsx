import {bilingualTitle} from "../../lib/app-shell/page-title";
import {requestLanguage} from "../../lib/app-shell/request-language";
import {readPublicIdentity} from "../../lib/patient-portal/read-public-identity";
import {LockedPage} from "./LockedPage";

export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Screen locked · Medicuria","Écran verrouillé · Medicuria",{robots:{index:false,follow:false}});

/** What proxy.ts shows at any staff address while the screen is locked: the lock screen alone, with the hospital's public name and seal.
 * No work page is rendered behind it, so there is nothing to read. */
export default async function Page(){
 const [language,{identity}]=await Promise.all([requestLanguage(),readPublicIdentity(1500)]);
 return <LockedPage lang={language} hospital={{name:identity.hospitalName,city:identity.city,address:identity.address,phone:identity.phone,sealMediaType:identity.sealMediaType,sealBase64:identity.sealBase64}}/>;
}
