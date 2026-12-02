import {redirect} from "next/navigation";
export const metadata={title:"Clinical workspace · Medicuria"};
/** Keep every registered screen; the former directory entry now opens the working app. */
export default function ClinicalOperationsIndex(){
 redirect("/workforce");
}
