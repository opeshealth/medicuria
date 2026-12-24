import {GateHome} from "../../../components/gate/GateHome";
import {loadShellState} from "../../../lib/app-shell/load-shell-state";
import {bilingualTitle} from "../../../lib/app-shell/page-title";

/** My work of the gate attendant: visitors expected and inside, and the staff ID scan. Every read and step is authorised by the HR service. */
export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Gate · Medicuria","Poste de garde · Medicuria");
export default async function GatePage(){const state=await loadShellState();return <GateHome user={state.user}/>;}
