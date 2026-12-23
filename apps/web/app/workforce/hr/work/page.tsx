/** Work desk of human resources. Another job is sent back to its own work. */
import {redirect} from "next/navigation";
import {loadShellState} from "../../../../lib/app-shell/load-shell-state";
import {opensDesk} from "../../../../lib/app-shell/own-home";
import {hrTitle,renderPeople} from "../../../../lib/hr/people/page";
export const dynamic="force-dynamic";
export const generateMetadata=hrTitle("My work","Mon travail");
export default async function Page(){
 const state=await loadShellState();
 // Another job is sent back to its own work with the notice, instead of an empty human resources desk.
 if(state.identityReady&&state.signedIn&&!opensDesk("hr",state.roleProfile,state.statuses))redirect("/workforce?refused=1");
 return renderPeople({kind:"home"});
}
