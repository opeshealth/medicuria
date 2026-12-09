import {AreasDirectory} from "../../../components/hospital-areas/AreasDirectory";
import {bilingualTitle} from "../../../lib/app-shell/page-title";
import {loadShellState} from "../../../lib/app-shell/load-shell-state";
import {isNavigableStatus} from "../../../lib/app-shell/navigation-contract.mjs";
export const generateMetadata=bilingualTitle("Hospital areas · Medicuria","Services de l'hôpital · Medicuria");
/** The hospital's own areas (duty room, outpatients, inpatients, emergency, theatre, maternity and others), as the administrator set them up.
 *  The person's own consultation points and nurse shifts only order the list; they are read only when the role can open triage or the wards. */
export default async function HospitalAreasPage(){
 const statuses=(await loadShellState()).statuses;
 const can=(m:string)=>isNavigableStatus(statuses[m]);
 return <AreasDirectory reads={{points:can("M03"),shifts:can("M04")||can("M10")}}/>;
}
