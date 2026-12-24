import {ProgrammeAreaPage} from "../../../../../components/programmes/drawn/areaPage";
import {MalariaWorkspace} from "../../../../../components/programmes/SurveillanceWorkspace";
import {malPageOf} from "../../../../../lib/programmes/pages";
import {slugsOf} from "../../../../../lib/programmes/drawn/routes.ts";
import {programmeTitle} from "../../../../../lib/app-shell/drawn-title";
export const generateMetadata=programmeTitle("malaria");

export function generateStaticParams(){return slugsOf("malaria").map(page=>({page}));}
/** A drawn page of 19-health-programmes, or an earlier page of this area (?view=detailed opens the earlier workspace of a page the drawing replaced). */
export default async function MalariaPage({params,searchParams}:{params:Promise<{page:string}>;searchParams:Promise<{view?:string|string[]}>}){
 const {page}=await params,view=(await searchParams).view;
 return <ProgrammeAreaPage area="malaria" slug={page} detailed={view==="detailed"} old={slug=>malPageOf(slug)?<MalariaWorkspace slug={slug as never}/>:null}/>;
}
