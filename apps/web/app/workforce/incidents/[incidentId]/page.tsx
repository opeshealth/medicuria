import {notFound,redirect} from "next/navigation";
import {isDirector} from "../../../../lib/app-shell/own-records";
import {loadShellState} from "../../../../lib/app-shell/load-shell-state";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Where the message about an incident leads: to the director's own page of it, and for everybody else to the incident among what was given to them. */
export default async function IncidentLink({params}:{params:Promise<{incidentId:string}>}){
 const {incidentId}=await params;
 if(!UUID.test(incidentId))notFound();
 const state=await loadShellState(),id=incidentId.toLowerCase();
 redirect(isDirector(state.roleProfile)?"/workforce/analytics/director?view=quality&key="+id:"/workforce/given-to-me?incident="+id);
}
