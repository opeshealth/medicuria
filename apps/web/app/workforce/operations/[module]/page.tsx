import {notFound,redirect} from "next/navigation";
import catalog from "../../../../lib/operations-screen-catalog.json";
type Params={params:Promise<{module:string}>};
export function generateStaticParams(){
 return [...catalog.modules.map(module=>({module:module.id})),{module:"M27"}];
}
/** A module address (a role's home such as /workforce/operations/M21) opens that module's first screen inside the workforce shell instead of a bare 404. */
export default async function OperationsModuleHome({params}:Params){
 const {module}=await params;
 if(module==="M27")redirect("/workforce/mortuary");
 const first=catalog.modules.find(x=>x.id===module)?.screens[0];
 if(!first)notFound();
 redirect("/workforce/clinical/"+first.id);
}
