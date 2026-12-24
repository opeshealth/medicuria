import {redirect} from "next/navigation";
import {loadShellState} from "./load-shell-state";

/** The role-nav profile of a patient (lib/app-shell/role-nav.json). */
const PATIENT_PROFILE="R46";

/** Server only. A visitor without a verified staff session gets the sign-in page and nothing else.
 * A deployment without operations identity (identityReady false) keeps its own P03 sign-in; the services still refuse there. */
export async function requireStaff(){
 const state=await loadShellState();
 if(state.identityReady&&!state.signedIn)redirect("/login");
 // A patient's own sign-in is for the patient portal, never for a staff page.
 if(state.signedIn&&state.roleProfile===PATIENT_PROFILE)redirect("/portal/patient");
 return state;
}
