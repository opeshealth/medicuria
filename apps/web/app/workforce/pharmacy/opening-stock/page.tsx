import {redirect} from "next/navigation";
import {MedicineOpeningPage} from "../../../../components/medicine-opening-stock/MedicineOpeningPage";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {loadShellState} from "../../../../lib/app-shell/load-shell-state";

/** Opening stock of medicines from Excel (owner, 28 December 2026): download the template with the hospital's medicines, fill it, upload, check, apply. Desktop only. */
export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Opening stock of medicines · Medicuria","Stock d’ouverture des médicaments · Medicuria");
export default async function MedicineOpeningRoute(){
 // A session that cannot open the pharmacy goes back to its own workspace with the plain refusal notice, as the stores pages do.
 const access=(await loadShellState()).statuses.M13;
 if(access==="role"||access==="off")redirect("/workforce?refused=1");
 return <MedicineOpeningPage/>;
}
