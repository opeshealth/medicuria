import {loadShellState} from "../../../lib/app-shell/load-shell-state";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";

/** The hospital director, the acting director and the deputy. */
const DIRECTORS=new Set(["R38","R38A","R38D"]);
/** Opens the page where this person decides: for the director the request itself when the notice names it, for the others the payroll approvals. */
export async function decisionsAddress(request?:string):Promise<never>{
 const own=DIRECTORS.has((await loadShellState()).roleProfile??"");
 const known=request&&/^[0-9a-f-]{36}$/i.test(request)?"&key="+request:"";
 redirect(own?"/workforce/analytics/director?view=approvals"+known:screenPath("M24-S06"));
}
