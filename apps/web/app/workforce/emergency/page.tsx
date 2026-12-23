import {Suspense} from "react";
import {EmergencyWorkspace} from "../../../components/dashboards/triage/emergency/EmergencyWorkspace";
import {loadShellState} from "../../../lib/app-shell/load-shell-state";
import {bilingualTitle} from "../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Emergency · Medicuria","Urgences · Medicuria");
/** The drawn emergency workspace (10-emergency.html), chosen by the sidebar with ?view=. A plain-word address under the workforce area; every read
 *  and command still goes through the existing triage, operations and statistics services. The role profile only picks which job's screens show. */
export default async function EmergencyRoute(){
 const state=await loadShellState();
 return <Suspense fallback={null}><EmergencyWorkspace profile={state.roleProfile??null} person={state.user??null}/></Suspense>;
}
