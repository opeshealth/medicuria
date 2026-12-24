import {DirectorWorkspace} from "../../../../components/analytics/director/DirectorWorkspace";
import {loadShellState} from "../../../../lib/app-shell/load-shell-state";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Director · Medicuria","Direction · Medicuria");
/** The drawn director workspace (12-director.html), chosen by the sidebar with ?view=. Figures come from the statistics service, which decides what this person may read;
 *  links to other screens show only for modules the shell says this session may open. */
export default async function DirectorRoute(){
 const state=await loadShellState();
 return <DirectorWorkspace state={state}/>;
}
