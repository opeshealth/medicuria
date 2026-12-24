import {ProgrammeAreaPage} from "../../../../../components/programmes/drawn/areaPage";
import {SurveillanceWorkspace} from "../../../../../components/programmes/SurveillanceWorkspace";
import {surPageOf} from "../../../../../lib/programmes/pages";
import {slugsOf} from "../../../../../lib/programmes/drawn/routes.ts";
import {programmeTitle} from "../../../../../lib/app-shell/drawn-title";
export const generateMetadata=programmeTitle("surveillance");

export function generateStaticParams(){return slugsOf("surveillance").map(page=>({page}));}
/** A drawn page of 19-health-programmes, or an earlier page of this area (?view=detailed opens the earlier workspace of a page the drawing replaced). */
export default async function SurveillancePage({params,searchParams}:{params:Promise<{page:string}>;searchParams:Promise<{view?:string|string[]}>}){
 const {page}=await params,view=(await searchParams).view;
 return <ProgrammeAreaPage area="surveillance" slug={page} detailed={view==="detailed"} old={slug=>surPageOf(slug)?<SurveillanceWorkspace slug={slug as never}/>:null}/>;
}
