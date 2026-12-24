import {bilingualTitle} from "../../../lib/app-shell/page-title";
import {redirect} from "next/navigation";
export const generateMetadata=bilingualTitle("Clinical workspace · Medicuria","Espace clinique · Medicuria");
/** Keep every registered screen; the former directory entry now opens the working app. */
export default function ClinicalOperationsIndex(){
 redirect("/workforce");
}
