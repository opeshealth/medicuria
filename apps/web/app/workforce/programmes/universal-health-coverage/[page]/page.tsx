import {ProgrammeAreaPage} from "../../../../../components/programmes/drawn/areaPage";
import {UhcWorkspace} from "../../../../../components/programmes/UhcWorkspace";
import {uhcPageOf} from "../../../../../lib/programmes/pages";
import {slugsOf} from "../../../../../lib/programmes/drawn/routes.ts";
import {programmeTitle} from "../../../../../lib/app-shell/drawn-title";
export const generateMetadata=programmeTitle("universal-health-coverage");

export function generateStaticParams(){return slugsOf("universal-health-coverage").map(page=>({page}));}
/** A drawn page of 19-health-programmes, or an earlier page of this area (?view=detailed opens the earlier workspace of a page the drawing replaced). */
export default async function UhcPage({params,searchParams}:{params:Promise<{page:string}>;searchParams:Promise<{view?:string|string[]}>}){
 const {page}=await params,view=(await searchParams).view;
 return <ProgrammeAreaPage area="universal-health-coverage" slug={page} detailed={view==="detailed"} old={slug=>uhcPageOf(slug)?<UhcWorkspace slug={slug as never}/>:null}/>;
}
