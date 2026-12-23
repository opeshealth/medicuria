import {ProgrammeAreaPage} from "../../../../../../components/programmes/drawn/areaPage";
import {programmeTitle} from "../../../../../../lib/app-shell/drawn-title";
export const generateMetadata=programmeTitle("malaria");

/** One record of a drawn register: /workforce/programmes/malaria/<page>/<record>. */
export default async function MalariaPageRecord({params}:{params:Promise<{page:string;record:string}>}){
 const {page,record}=await params;
 return <ProgrammeAreaPage area="malaria" slug={page} record={decodeURIComponent(record)} old={()=>null}/>;
}
