import {DirectorWorkspace} from "../../../../components/analytics/director/DirectorWorkspace";
import {loadShellState} from "../../../../lib/app-shell/load-shell-state";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {dashboardProfile} from "../../../../lib/app-shell/role-nav.mjs";
import {isDirector} from "../../../../lib/app-shell/own-records";
import {redirect} from "next/navigation";
export const generateMetadata=bilingualTitle("Director · Medicuria","Direction · Medicuria");
/** The drawn director workspace (12-director.html), chosen by the sidebar with ?view=. Figures come from the statistics service, which decides what this person may read;
 *  links to other screens show only for modules the shell says this session may open.
 *  The page belongs to the director, the acting director and the deputy: the server sends any other job to its own home, as /workforce/registers does. */
export default async function DirectorRoute(){
 const state=await loadShellState();
 if(!isDirector(dashboardProfile(state.roleProfile)))redirect("/workforce?refused=1");
 return <DirectorWorkspace state={state}/>;
}
