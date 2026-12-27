/** Frame of the platform pages. Nobody sees them without a staff sign-in. */
import {AppShell} from "../../components/app-shell/AppShell";
import {FacilitySeedProvider} from "../../components/app-shell/FacilitySeedProvider";
import {readPublicIdentity} from "../../lib/patient-portal/read-public-identity";
import {ScreenColours} from "../../components/app-shell/ScreenColours";
import {ShellControls} from "../../components/app-shell/ShellControls";
import {displaySize} from "../../lib/app-shell/display-size";
import {readHospitalProfile} from "../../lib/app-shell/hospital-profile";
import {requireStaff} from "../../lib/app-shell/require-staff";
export const dynamic="force-dynamic";
export default async function PlatformLayout({children}:{children:React.ReactNode}){
 const [state,{identity,display},read]=await Promise.all([requireStaff(),readPublicIdentity(1500),readHospitalProfile()]);
 // The signed-in profile when it was read; otherwise the public identity. One of the two is sent, so the seal travels once.
 const profile=state.signedIn?read.profile:null,branding=state.signedIn?read.branding:null;
 return <FacilitySeedProvider identity={profile?null:identity} profile={profile} branding={branding}>{state.signedIn&&<ScreenColours printing={read.printing}/>}<AppShell shell="platform" state={state} size={displaySize(display)}><ShellControls>{children}</ShellControls></AppShell></FacilitySeedProvider>;
}
