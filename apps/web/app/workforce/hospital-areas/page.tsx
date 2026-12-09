import {AreasDirectory} from "../../../components/hospital-areas/AreasDirectory";
import {bilingualTitle} from "../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Hospital areas · Medicuria","Services de l'hôpital · Medicuria");
/** The hospital's own areas (duty room, outpatients, inpatients, emergency, theatre, maternity and others), as the administrator set them up. */
export default function HospitalAreasPage(){return <AreasDirectory/>;}
