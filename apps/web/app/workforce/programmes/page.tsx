import {HomePage} from "../../../components/programmes/drawn/Pages";
import {programmeViewer} from "../../../components/programmes/drawn/areaPage";
import {bilingualTitle} from "../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("My work · Medicuria","Mon travail · Medicuria");

/** My work: the drawn home of 19-health-programmes for the person's role. Each page of the role's menu is one click away; nothing is counted from a page that has no service yet. */
export default async function ProgrammesHome(){
 const v=await programmeViewer();
 return <HomePage role={v.role} known={v.known} user={v.user}/>;
}
