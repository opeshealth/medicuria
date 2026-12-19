import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {notFound,redirect} from "next/navigation";
import {SCREEN_IDS} from "../../../../lib/blood-bank/screens";
import {RegisterExtraRoute,pageTitle} from "../../../../components/drawn-support/register/RegisterPage";

/** Old screen codes redirect to the registered screen; Reports, Settings, Help and Notifications (M37 inbox) of the drawing 16 (blood bank) have their own plain-word address. */
const EXTRA=["reports","settings","help","notifications"] as const;
type Extra=typeof EXTRA[number];
export const dynamic="force-dynamic";
export function generateStaticParams(){return [...SCREEN_IDS,...EXTRA].map(screen=>({screen}));}
export async function generateMetadata({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 return (EXTRA as readonly string[]).includes(screen)?pageTitle(screen as Extra):{};
}
export default async function BloodBankScreen({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if((EXTRA as readonly string[]).includes(screen))return <RegisterExtraRoute area="blood" kind={screen as Extra} workingSettings="/workforce/blood-bank/blood-unit-intake-and-screening?classic=1"/>;
 if(!(SCREEN_IDS as readonly string[]).includes(screen))notFound();
 redirect(screenPath(screen));
}
