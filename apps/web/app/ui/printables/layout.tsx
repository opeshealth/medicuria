import {FacilitySeedProvider} from "../../../components/app-shell/FacilitySeedProvider";
import {readPublicIdentity} from "../../../lib/patient-portal/read-public-identity";

export const dynamic="force-dynamic";
/** Around every blank paper: the hospital's name, address and seal are on the paper from the first picture on. These pages stand outside the staff
 * layouts, which do the same; without it the paper was drawn first and could be printed before the browser had read the hospital's name. */
export default async function PrintablesLayout({children}:{children:React.ReactNode}){
 const {identity}=await readPublicIdentity(1500);
 return <FacilitySeedProvider identity={identity} profile={null} branding={null}>{children}</FacilitySeedProvider>;
}
