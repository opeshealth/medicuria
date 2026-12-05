import {notFound,redirect} from "next/navigation";
import catalog from "../../../../lib/operations-screen-catalog.json";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
export const dynamic="force-dynamic";
type Params={params:Promise<{module:string}>};
/** A module address (a role's home such as /workforce/operations/M21) shows that module's first screen in place, inside the workforce shell, instead of a bare 404. */
export default async function OperationsModuleHome({params}:Params){
 const {module}=await params;
 const first=catalog.modules.find(x=>x.id===module)?.screens[0];
 if(!first)notFound();
 redirect(screenPath(first.id));
}
