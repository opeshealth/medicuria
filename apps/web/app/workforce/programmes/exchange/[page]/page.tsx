import {ProgrammeAreaPage} from "../../../../../components/programmes/drawn/areaPage";
import {ExchangeWorkspace} from "../../../../../components/programmes/ExchangeWorkspace";
import {pageOf} from "../../../../../lib/programmes/pages";
import {slugsOf} from "../../../../../lib/programmes/drawn/routes.ts";
import {programmeTitle} from "../../../../../lib/app-shell/drawn-title";
export const generateMetadata=programmeTitle("exchange");

export function generateStaticParams(){return slugsOf("exchange").map(page=>({page}));}
/** A drawn page of 19-health-programmes, or an earlier page of this area (?view=detailed opens the earlier workspace of a page the drawing replaced). */
export default async function ExchangePage({params,searchParams}:{params:Promise<{page:string}>;searchParams:Promise<{view?:string|string[]}>}){
 const {page}=await params,view=(await searchParams).view;
 return <ProgrammeAreaPage area="exchange" slug={page} detailed={view==="detailed"} old={slug=>pageOf(slug)?<ExchangeWorkspace slug={slug as never}/>:null}/>;
}
