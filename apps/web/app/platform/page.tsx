/** Home of the platform pages. */
import {ModuleHome} from "../../components/app-shell/ModuleHome";
import {loadShellState} from "../../lib/app-shell/load-shell-state";
import {bilingualTitle} from "../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Platform administration · Medicuria","Administration de la plateforme · Medicuria");
export default async function PlatformHome(){return <ModuleHome scope="platform" state={await loadShellState()}/>;}
