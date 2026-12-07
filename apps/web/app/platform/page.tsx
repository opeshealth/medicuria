import {ModuleHome} from "../../components/app-shell/ModuleHome";
import {loadShellState} from "../../lib/app-shell/load-shell-state";
export const metadata={title:"Platform administration · Medicuria"};
export default async function PlatformHome(){return <ModuleHome scope="platform" state={await loadShellState()}/>;}
