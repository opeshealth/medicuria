/** Older coded addresses of these screens: each leads to its plain address, so saved links keep working. An unknown code is not found. */
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {notFound,redirect} from "next/navigation";
import {screens} from "../../../../lib/devices-and-gateways/screens";
export function generateStaticParams(){return screens.map(s=>({screen:s.id}));}
export default async function DeviceIntegrationScreen({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(!screens.some(s=>s.id===screen))notFound();
 redirect(screenPath(screen));
}
