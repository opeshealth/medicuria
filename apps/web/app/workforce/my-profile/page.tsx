import {MyProfile} from "../../../components/profile/MyProfile";
import {bilingualTitle} from "../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("My staff profile · Medicuria","Mon profil professionnel · Medicuria");
/** The signed-in person's own staff profile. The service resolves the record from the token; the page takes no staff id. */
export default function MyProfilePage(){return <MyProfile/>;}
