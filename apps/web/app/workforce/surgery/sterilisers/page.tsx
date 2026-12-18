import {redirect} from "next/navigation";
import {loadShellState} from "../../../../lib/app-shell/load-shell-state";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {TheatreCssdScreen} from "../../../../components/surgery-and-theatre/TheatreCssd";
export const generateMetadata=bilingualTitle("Sterilisers - Medicuria","Stérilisateurs - Medicuria");
export const dynamic="force-dynamic";
/** Drawn theatre page (13-theatre.html): the sterilisers. The theatre module gate and role check stay in force. */
export default async function SterilisersRoute(){
 const access=(await loadShellState()).statuses.M14;
 if(access==="role"||access==="off")redirect("/workforce?refused=1");
 return <TheatreCssdScreen view="sterilisers"/>;
}
