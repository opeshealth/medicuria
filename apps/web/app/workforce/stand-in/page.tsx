import {StandInPage} from "../../../components/hr/StandInPage";
import {bilingualTitle} from "../../../lib/app-shell/page-title";
import {requireStaff} from "../../../lib/app-shell/require-staff";
export const generateMetadata=bilingualTitle("For the director · Medicuria","À la place du directeur · Medicuria");
/** Every member of staff may open it: the sign-in service answers with the reader's own periods only. */
export default async function Page(){
 const {statuses}=await requireStaff();
 return <StandInPage off={Object.keys(statuses).filter(id=>statuses[id]==="off")}/>;
}
