/** Older coded addresses of these screens: each leads to its plain address, so saved links keep working. An unknown code is not found. */
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {notFound,redirect} from "next/navigation";
const ids=["M20-S01","M20-S02","M20-S03","M20-S04","M20-S05","M20-S06"] as const;
export function generateStaticParams(){return ids.map(screen=>({screen}));}
export default async function InsuranceScreen({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(!(ids as readonly string[]).includes(screen))notFound();
 redirect(screenPath(screen));
}
