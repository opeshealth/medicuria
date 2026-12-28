import {PageLetterhead} from "../../components/print/PageLetterhead";
import {AppShell} from "../../components/app-shell/AppShell";
import {ScreenColours} from "../../components/app-shell/ScreenColours";
import {ShellControls} from "../../components/app-shell/ShellControls";
import {FacilitySeedProvider} from "../../components/app-shell/FacilitySeedProvider";
import {readPublicIdentity} from "../../lib/patient-portal/read-public-identity";
import {displaySize} from "../../lib/app-shell/display-size";
import {readHospitalProfile} from "../../lib/app-shell/hospital-profile";
import {requireStaff} from "../../lib/app-shell/require-staff";
export const dynamic="force-dynamic";
/** One persistent shell for every workforce page. Navigation is a convenience; each BFF and service still enforces access. */
export default async function WorkforceLayout({children}:{children:React.ReactNode}){
 const [state,{identity,display},read]=await Promise.all([requireStaff(),readPublicIdentity(1500),readHospitalProfile()]);
 // The signed-in profile when it was read; otherwise the public identity. One of the two is sent, so the seal travels once.
 const profile=state.signedIn?read.profile:null,branding=state.signedIn?read.branding:null;
 // Drawing 0: the letterhead and footer on any page printed with the browser's print that has no lettered paper of its own.
 return <FacilitySeedProvider identity={profile?null:identity} profile={profile} branding={branding}>{state.signedIn&&<ScreenColours printing={read.printing}/>}<AppShell shell="workforce" state={state} size={displaySize(display)}><ShellControls><PageLetterhead part="head"/>{children}<PageLetterhead part="foot"/></ShellControls></AppShell></FacilitySeedProvider>;
}
