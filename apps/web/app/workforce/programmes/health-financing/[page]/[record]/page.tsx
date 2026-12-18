import {ProgrammeAreaPage} from "../../../../../../components/programmes/drawn/areaPage";

/** One record of a drawn register: /workforce/programmes/health-financing/<page>/<record>. */
export default async function FinancePageRecord({params}:{params:Promise<{page:string;record:string}>}){
 const {page,record}=await params;
 return <ProgrammeAreaPage area="health-financing" slug={page} record={decodeURIComponent(record)} old={()=>null}/>;
}
