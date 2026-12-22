import {ProgrammeAreaPage} from "../../../../../../components/programmes/drawn/areaPage";
import {programmeTitle} from "../../../../../../lib/app-shell/drawn-title";
export const generateMetadata=programmeTitle("surveillance");

/** One record of a drawn register: /workforce/programmes/surveillance/<page>/<record>. */
export default async function SurveillancePageRecord({params}:{params:Promise<{page:string;record:string}>}){
 const {page,record}=await params;
 return <ProgrammeAreaPage area="surveillance" slug={page} record={decodeURIComponent(record)} old={()=>null}/>;
}
