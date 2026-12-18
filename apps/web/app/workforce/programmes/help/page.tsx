import {HelpPage} from "../../../../components/programmes/drawn/Pages";
import {programmeViewer} from "../../../../components/programmes/drawn/areaPage";

export default async function ProgrammesHelp(){
 const v=await programmeViewer();
  return <HelpPage role={v.role}/>;
}

