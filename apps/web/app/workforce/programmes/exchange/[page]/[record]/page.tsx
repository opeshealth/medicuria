import {ProgrammeAreaPage} from "../../../../../../components/programmes/drawn/areaPage";
import {programmeTitle} from "../../../../../../lib/app-shell/drawn-title";
export const generateMetadata=programmeTitle("exchange");

/** One record of a drawn register: /workforce/programmes/exchange/<page>/<record>. */
export default async function ExchangePageRecord({params}:{params:Promise<{page:string;record:string}>}){
 const {page,record}=await params;
 return <ProgrammeAreaPage area="exchange" slug={page} record={decodeURIComponent(record)} old={()=>null}/>;
}
