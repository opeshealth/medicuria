import {AppShell} from "../../components/app-shell/AppShell";
import {FacilitySeedProvider} from "../../components/app-shell/FacilitySeedProvider";
import {readPublicIdentity} from "../../lib/patient-portal/read-public-identity";
import {ShellControls} from "../../components/app-shell/ShellControls";
import {requireStaff} from "../../lib/app-shell/require-staff";
export const dynamic="force-dynamic";
export default async function PlatformLayout({children}:{children:React.ReactNode}){
 const [state,{identity}]=await Promise.all([requireStaff(),readPublicIdentity(1500)]);
 return <FacilitySeedProvider identity={identity}><AppShell shell="platform" state={state}><ShellControls>{children}</ShellControls></AppShell></FacilitySeedProvider>;
}
