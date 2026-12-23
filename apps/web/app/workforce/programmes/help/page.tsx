/** Help for the health programmes, for the person's role in them. */
import {HelpPage} from "../../../../components/programmes/drawn/Pages";
import {programmeViewer} from "../../../../components/programmes/drawn/areaPage";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Help · Medicuria","Aide · Medicuria");

export default async function ProgrammesHelp(){
 const v=await programmeViewer();
  return <HelpPage role={v.role}/>;
}

