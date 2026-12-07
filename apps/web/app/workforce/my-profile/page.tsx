import {MyProfile} from "../../../components/profile/MyProfile";
export const metadata={title:"My staff profile · Medicuria"};
/** The signed-in person's own staff profile. The service resolves the record from the token; the page takes no staff id. */
export default function MyProfilePage(){return <MyProfile/>;}
