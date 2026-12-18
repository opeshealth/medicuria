import {ProgrammeAreaPage} from "../../../../../../components/programmes/drawn/areaPage";

/** One record of a drawn register: /workforce/programmes/surveillance/<page>/<record>. */
export default async function SurveillancePageRecord({params}:{params:Promise<{page:string;record:string}>}){
 const {page,record}=await params;
 return <ProgrammeAreaPage area="surveillance" slug={page} record={decodeURIComponent(record)} old={()=>null}/>;
}
