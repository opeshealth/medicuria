import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {notFound,redirect} from "next/navigation";
import {screens} from "../../../../lib/m36/screens";
export function generateStaticParams(){return screens.map(s=>({screen:s.id}));}
export default async function DeviceIntegrationScreen({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(!screens.some(s=>s.id===screen))notFound();
 redirect(screenPath(screen));
}
