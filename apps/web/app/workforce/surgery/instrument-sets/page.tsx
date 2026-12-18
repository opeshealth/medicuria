import {redirect} from "next/navigation";
import {loadShellState} from "../../../../lib/app-shell/load-shell-state";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {TheatreCssdScreen} from "../../../../components/surgery-and-theatre/TheatreCssd";
export const generateMetadata=bilingualTitle("Instrument sets - Medicuria","Jeux d’instruments - Medicuria");
export const dynamic="force-dynamic";
/** Drawn theatre page (13-theatre.html): instrument sets; ?set= opens one set. The theatre module gate and role check stay in force. */
export default async function InstrumentSetsRoute({searchParams}:{searchParams:Promise<{set?:string|string[]}>}){
 const access=(await loadShellState()).statuses.M14;
 if(access==="role"||access==="off")redirect("/workforce?refused=1");
 const q=await searchParams;
 const id=typeof q.set==="string"&&q.set.length>0&&q.set.length<=80?q.set:undefined;
 return id?<TheatreCssdScreen view="set" id={id}/>:<TheatreCssdScreen view="sets"/>;
}
