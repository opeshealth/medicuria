import {MyProfile} from "../../../components/profile/MyProfile";
import {RoleChoice} from "../../../components/hr/pay/RoleChoice";
import {DoctorProfile} from "../../../components/dashboards/doctor/drawn/DoctorProfile";
import {PrivacyNoticeLink} from "../../../components/privacy/PrivacyNoticeLink";
import {ReportIncident} from "../../../components/profile/ReportIncident";
import {bilingualTitle} from "../../../lib/app-shell/page-title";
import {loadShellState} from "../../../lib/app-shell/load-shell-state";
import {dashboardProfile} from "../../../lib/app-shell/role-nav.mjs";
export const generateMetadata=bilingualTitle("My staff profile · Medicuria","Mon profil professionnel · Medicuria");
// total-doctor-pages: doctors (the same menus as the clinical route's PHYSICIAN_MENUS) see the drawn doctor profile; everyone else keeps MyProfile.
const PHYSICIAN_MENUS=new Set(["R01","R03","R04"]);
/** The signed-in person's own staff profile. The service resolves the record from the token; the page takes no staff id. */
/** ?view=workspace shows G-S03 "Choose where you are working" (drawing 22), reached from the profile as drawn ("You can change it from your profile"). */
export default async function MyProfilePage({searchParams}:{searchParams?:Promise<{view?:string}>}){
 if((await searchParams)?.view==="workspace")return <RoleChoice/>;
 const shellState=await loadShellState();
 if(PHYSICIAN_MENUS.has(dashboardProfile(shellState.roleProfile)??""))return <><DoctorProfile/><ReportIncident/><PrivacyNoticeLink/></>;
 return <><MyProfile/><ReportIncident/><PrivacyNoticeLink/></>;
}
