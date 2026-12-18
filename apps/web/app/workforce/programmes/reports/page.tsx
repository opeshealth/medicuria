import {ReportsPage} from "../../../../components/programmes/drawn/Pages";
import {programmeViewer} from "../../../../components/programmes/drawn/areaPage";

export default async function ProgrammesReports(){
 const v=await programmeViewer();
  return <ReportsPage role={v.role}/>;
}

