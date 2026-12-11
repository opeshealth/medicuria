import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {notFound,redirect} from "next/navigation";
import {SCREEN_IDS} from "../../../../lib/blood-bank/screens";
export function generateStaticParams(){return SCREEN_IDS.map(screen=>({screen}));}
export default async function BloodBankScreen({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(!(SCREEN_IDS as readonly string[]).includes(screen))notFound();
 redirect(screenPath(screen));
}
