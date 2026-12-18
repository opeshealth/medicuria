import {EmergencyWorkspace} from "../../../components/dashboards/triage/emergency/EmergencyWorkspace";
import {bilingualTitle} from "../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Emergency — Medicuria","Urgences — Medicuria");
/** The drawn emergency workspace (10-emergency.html): My work, Emergency patients, New arrival, Mass casualty and the rest, chosen with ?view=.
 *  A plain-word address under the workforce area; every read and command still goes through the existing triage, operations and statistics services. */
export default function EmergencyRoute(){return <EmergencyWorkspace/>;}
