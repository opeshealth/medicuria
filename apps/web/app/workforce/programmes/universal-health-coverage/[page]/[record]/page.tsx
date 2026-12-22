import {ProgrammeAreaPage} from "../../../../../../components/programmes/drawn/areaPage";
import {programmeTitle} from "../../../../../../lib/app-shell/drawn-title";
export const generateMetadata=programmeTitle("universal-health-coverage");

/** One record of a drawn register: /workforce/programmes/universal-health-coverage/<page>/<record>. */
export default async function UhcPageRecord({params}:{params:Promise<{page:string;record:string}>}){
 const {page,record}=await params;
 return <ProgrammeAreaPage area="universal-health-coverage" slug={page} record={decodeURIComponent(record)} old={()=>null}/>;
}
