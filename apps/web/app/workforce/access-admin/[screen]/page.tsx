/** Older coded addresses of these screens: each leads to its plain address, so saved links keep working. An unknown code is not found. */
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {notFound,redirect} from "next/navigation";
import {M33_SCREEN_IDS} from "../../../../components/identity-and-access/M33Workstation";

export function generateStaticParams(){return M33_SCREEN_IDS.map(screen=>({screen}));}
export default async function M33Route({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(!(M33_SCREEN_IDS as readonly string[]).includes(screen))notFound();
 redirect(screenPath(screen));
}
