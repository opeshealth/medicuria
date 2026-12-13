import {MyProfile} from "../../../components/profile/MyProfile";
import {DoctorProfile} from "../../../components/dashboards/doctor/drawn/DoctorProfile";
import {bilingualTitle} from "../../../lib/app-shell/page-title";
import {loadShellState} from "../../../lib/app-shell/load-shell-state";
import {dashboardProfile} from "../../../lib/app-shell/role-nav.mjs";
export const generateMetadata=bilingualTitle("My staff profile · Medicuria","Mon profil professionnel · Medicuria");
// total-doctor-pages: doctors (the same menus as the clinical route's PHYSICIAN_MENUS) see the drawn doctor profile; everyone else keeps MyProfile.
const PHYSICIAN_MENUS=new Set(["R01","R03","R04"]);
/** The signed-in person's own staff profile. The service resolves the record from the token; the page takes no staff id. */
export default async function MyProfilePage(){
 const shellState=await loadShellState();
 if(PHYSICIAN_MENUS.has(dashboardProfile(shellState.roleProfile)??""))return <DoctorProfile/>;
 return <MyProfile/>;
}
