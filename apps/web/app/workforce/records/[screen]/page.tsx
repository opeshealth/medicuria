import {notFound} from "next/navigation";
import {RecordsScreen} from "../../../../components/records/RecordsScreen";
import {inGroup_21,SLUGS_21} from "../../../../components/records/routes";
import {DrawnWithDetailed} from "../../../../components/app-shell/DrawnWithDetailed";
import {DRAWN_OVER,detailedPath} from "../../../../lib/app-shell/detailed-view.mjs";
import {registerTitle} from "../../../../lib/app-shell/drawn-title";
import {SPEC_21} from "../../../../components/records/spec-21";
export const generateMetadata=registerTitle(SPEC_21,SLUGS_21,["Records","Dossiers"]);

export const dynamic="force-dynamic";
/** Drawing 21, records and corrections: the address segment names the screen; a record is opened with ?record=. */
export default async function Page({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(!inGroup_21("/workforce/records/",screen))notFound();
 // The earlier screen of a drawn page, for the steps the drawn page does not carry.
 const old=DRAWN_OVER[SLUGS_21[screen]];
 return <DrawnWithDetailed detailedHref={old?detailedPath(old):undefined}><RecordsScreen screen={screen}/></DrawnWithDetailed>;
}