/** Reports of the health programmes, for the person's role in them. */
import {ReportsPage} from "../../../../components/programmes/drawn/Pages";
import {programmeViewer} from "../../../../components/programmes/drawn/areaPage";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Reports · Medicuria","Rapports · Medicuria");

export default async function ProgrammesReports(){
 const v=await programmeViewer();
  return <ReportsPage role={v.role}/>;
}

