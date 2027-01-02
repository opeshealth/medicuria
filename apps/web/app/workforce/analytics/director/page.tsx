import {DirectorWorkspace} from "../../../../components/analytics/director/DirectorWorkspace";
import {loadShellState,type ShellState} from "../../../../lib/app-shell/load-shell-state";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {dashboardProfile} from "../../../../lib/app-shell/role-nav.mjs";
import {isDirector} from "../../../../lib/app-shell/own-records";
import {redirect} from "next/navigation";
import {mayOpenDirectorView,STAND_IN_PATH} from "../../../../lib/hr/stand-in-pages.mjs";
import {standInDecisions} from "../../../../lib/hr/stand-in-session";
export const generateMetadata=bilingualTitle("Director · Medicuria","Direction · Medicuria");
/** Whoever stands in today gets the acting view for a page of their picked decisions, and is sent to their own list from every other one. Anybody else is unchanged. */
async function asStandIn(state:ShellState,view:string|string[]|undefined):Promise<ShellState>{
 if(!state.signedIn||isDirector(dashboardProfile(state.roleProfile)))return state;
 const given=await standInDecisions();
 if(!given.length)return state;
 if(!mayOpenDirectorView(given,typeof view==="string"?view:null))redirect(STAND_IN_PATH);
 return {...state,roleProfile:"R38A"};
}
/** The drawn director workspace (12-director.html), chosen by the sidebar with ?view=. Figures come from the statistics service, which decides what this person may read;
 *  links to other screens show only for modules the shell says this session may open.
 *  The page belongs to the director, the acting director and the deputy: the server sends any other job to its own home, as /workforce/registers does. Whoever
 *  stands in for the director opens the pages of the decisions they were given, as the acting view draws them, and no other. */
export default async function DirectorRoute({searchParams}:{searchParams:Promise<{view?:string|string[]}>}){
 const state=await asStandIn(await loadShellState(),(await searchParams).view);
 if(!isDirector(dashboardProfile(state.roleProfile)))redirect("/workforce?refused=1");
 return <DirectorWorkspace state={state}/>;
}
