import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {notFound,redirect} from "next/navigation";
import {RecordsScreen} from "../../../../components/records/RecordsScreen";
import {inGroup_21,SLUGS_21} from "../../../../components/records/routes";
import {registerTitle} from "../../../../lib/app-shell/drawn-title";
import {SPEC_21} from "../../../../components/records/spec-21";
export const generateMetadata=registerTitle(SPEC_21,SLUGS_21,["Appointments","Rendez-vous"]);

const ids=["M02-S01","M02-S02","M02-S03","M02-S04","M02-S05"] as const;
export function generateStaticParams(){return ids.map(screen=>({screen}));}
// Doctor and room availability and the waiting list (drawing 21) are drawn here; a coded bookmark of a scheduling screen leads to its plain address.
export default async function SchedulingLegacyRoute({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(inGroup_21("/workforce/scheduling/",screen))return <RecordsScreen screen={screen}/>;
 if(!(ids as readonly string[]).includes(screen))notFound();
 redirect(screenPath(screen));
}