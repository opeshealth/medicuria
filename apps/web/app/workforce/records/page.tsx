import {redirect} from "next/navigation";
import {opensDesk} from "../../../lib/app-shell/own-home";
import {RecordsScreen} from "../../../components/records/RecordsScreen";
import {loadShellState} from "../../../lib/app-shell/load-shell-state";
import {registerTitle} from "../../../lib/app-shell/drawn-title";
import {SPEC_21} from "../../../components/records/spec-21";
import {SLUGS_21} from "../../../components/records/routes";
export const generateMetadata=registerTitle(SPEC_21,SLUGS_21,["Records","Dossiers"],"home");

export const dynamic="force-dynamic";
/** My work of drawing 21. ?role= picks the drawing's role (records, doctor, nurse, clerk, store, admin). */
export default async function Page(){
 const state=await loadShellState();
 // Another job is sent back to its own work with the notice, instead of seeing the records officer's page.
 if(state.identityReady&&state.signedIn&&!opensDesk("records",state.roleProfile,state.statuses))redirect("/workforce?refused=1");
 return <RecordsScreen screen="home" user={state.user}/>;
}
