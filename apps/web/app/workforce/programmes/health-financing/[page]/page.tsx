import {ProgrammeAreaPage} from "../../../../../components/programmes/drawn/areaPage";
import {FinanceWorkspace} from "../../../../../components/programmes/FinanceWorkspace";
import {finPageOf} from "../../../../../lib/programmes/pages";
import {slugsOf} from "../../../../../lib/programmes/drawn/routes.ts";
import {programmeTitle} from "../../../../../lib/app-shell/drawn-title";
export const generateMetadata=programmeTitle("health-financing");

export function generateStaticParams(){return slugsOf("health-financing").map(page=>({page}));}
/** A drawn page of 19-health-programmes, or an earlier page of this area (?view=detailed opens the earlier workspace of a page the drawing replaced). */
export default async function FinancePage({params,searchParams}:{params:Promise<{page:string}>;searchParams:Promise<{view?:string|string[]}>}){
 const {page}=await params,view=(await searchParams).view;
 return <ProgrammeAreaPage area="health-financing" slug={page} detailed={view==="detailed"} old={slug=>finPageOf(slug)?<FinanceWorkspace slug={slug as never}/>:null}/>;
}
