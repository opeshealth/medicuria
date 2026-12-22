import {cookies} from "next/headers";
import {PageLetterhead} from "../../components/print/PageLetterhead";
import {AppShell} from "../../components/app-shell/AppShell";
import {ShellControls} from "../../components/app-shell/ShellControls";
import {FacilitySeedProvider} from "../../components/app-shell/FacilitySeedProvider";
import {readPublicIdentity} from "../../lib/patient-portal/read-public-identity";
import {requireStaff} from "../../lib/app-shell/require-staff";
import {ROLE_HINT_COOKIE,roleHintArea} from "../../lib/app-shell/workforce-routes.mjs";
export const dynamic="force-dynamic";
/** One persistent shell for every workforce page. Navigation is a convenience; each BFF and service still enforces access. */
export default async function WorkforceLayout({children}:{children:React.ReactNode}){
 const [state,jar,{identity}]=await Promise.all([requireStaff(),cookies(),readPublicIdentity(1500)]);
 // The role menu shown since this sign-in, so a page opened directly gets the same sidebar as the role home. It grants nothing.
 const roleHint=roleHintArea(jar.get(ROLE_HINT_COOKIE)?.value,state.sessionTag);
 // Drawing 0: the letterhead and footer on any page printed with the browser's print that has no lettered paper of its own.
 return <FacilitySeedProvider identity={identity}><AppShell shell="workforce" state={state} roleHint={roleHint}><ShellControls><PageLetterhead part="head"/>{children}<PageLetterhead part="foot"/></ShellControls></AppShell></FacilitySeedProvider>;
}
