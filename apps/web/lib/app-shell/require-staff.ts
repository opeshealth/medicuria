import {redirect} from "next/navigation";
import {loadShellState} from "./load-shell-state";

/** Server only. A visitor without a verified staff session gets the sign-in page and nothing else.
 * A deployment without operations identity (identityReady false) keeps its own P03 sign-in; the services still refuse there. */
export async function requireStaff(){
 const state=await loadShellState();
 if(state.identityReady&&!state.signedIn)redirect("/login");
 return state;
}
