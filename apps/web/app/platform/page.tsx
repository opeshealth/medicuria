/** Home of the platform pages. */
import {ModuleHome} from "../../components/app-shell/ModuleHome";
import {loadShellState} from "../../lib/app-shell/load-shell-state";
import {platformHomeEmpty} from "../../lib/app-shell/navigation-contract.mjs";
import {redirect} from "next/navigation";
import {bilingualTitle} from "../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Platform administration · Medicuria","Administration de la plateforme · Medicuria");
export default async function PlatformHome(){
 const state=await loadShellState();
 // Nothing of this page is open to the job: their own work, with the notice, instead of an empty page.
 if(platformHomeEmpty(state))redirect("/workforce?refused=1");
 return <ModuleHome scope="platform" state={state}/>;
}
