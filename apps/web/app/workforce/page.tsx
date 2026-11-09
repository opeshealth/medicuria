import {ModuleHome} from "../../components/app-shell/ModuleHome";
import {loadShellState} from "../../lib/app-shell/load-shell-state";
export default async function WorkforceHome(){return <ModuleHome scope="workforce" state={await loadShellState()}/>;}
