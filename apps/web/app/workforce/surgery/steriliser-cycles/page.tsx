import {redirect} from "next/navigation";
import {loadShellState} from "../../../../lib/app-shell/load-shell-state";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {dashboardProfile} from "../../../../lib/app-shell/role-nav.mjs";
import {theatreViewerRole} from "../../../../components/surgery-and-theatre/viewer-role";
import {TheatreCssdScreen} from "../../../../components/surgery-and-theatre/TheatreCssd";
export const generateMetadata=bilingualTitle("Steriliser cycles · Medicuria","Cycles de stérilisation · Medicuria");
export const dynamic="force-dynamic";
/** Drawn theatre page (13-theatre.html): steriliser cycles; ?cycle= opens one cycle. The theatre module gate and role check stay in force. */
export default async function SteriliserCyclesRoute({searchParams}:{searchParams:Promise<{cycle?:string|string[]}>}){
 const shellState=await loadShellState(),access=shellState.statuses.M14;
 if(access==="role"||access==="off")redirect("/workforce?refused=1");
 const q=await searchParams;
 const id=typeof q.cycle==="string"&&q.cycle.length>0&&q.cycle.length<=80?q.cycle:undefined;
 return id?<TheatreCssdScreen view="cycle" id={id}/>:<TheatreCssdScreen view="cycles" machinesLink={theatreViewerRole(dashboardProfile(shellState.roleProfile))==="nurse"}/>;
}
