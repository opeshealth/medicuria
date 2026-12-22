import {PageLetterhead} from "../../components/print/PageLetterhead";
import {AppShell} from "../../components/app-shell/AppShell";
import {ShellControls} from "../../components/app-shell/ShellControls";
import {FacilitySeedProvider} from "../../components/app-shell/FacilitySeedProvider";
import {readPublicIdentity} from "../../lib/patient-portal/read-public-identity";
import {requireStaff} from "../../lib/app-shell/require-staff";
export const dynamic="force-dynamic";
/** One persistent shell for every workforce page. Navigation is a convenience; each BFF and service still enforces access. */
export default async function WorkforceLayout({children}:{children:React.ReactNode}){
 const [state,{identity}]=await Promise.all([requireStaff(),readPublicIdentity(1500)]);
 // Drawing 0: the letterhead and footer on any page printed with the browser's print that has no lettered paper of its own.
 return <FacilitySeedProvider identity={identity}><AppShell shell="workforce" state={state}><ShellControls><PageLetterhead part="head"/>{children}<PageLetterhead part="foot"/></ShellControls></AppShell></FacilitySeedProvider>;
}
