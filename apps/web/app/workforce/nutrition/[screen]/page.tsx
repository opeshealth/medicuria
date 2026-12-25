import {notFound} from "next/navigation";
import {SupportClinicsScreen} from "../../../../components/support-clinics/SupportClinicsScreen";
import {inGroup_18,SLUGS_18} from "../../../../components/support-clinics/routes";
import {registerTitle} from "../../../../lib/app-shell/drawn-title";
import {DrawnWithDetailed} from "../../../../components/app-shell/DrawnWithDetailed";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {SPEC_18} from "../../../../components/support-clinics/spec-18";
export const generateMetadata=registerTitle(SPEC_18,SLUGS_18,["Nutrition","Nutrition"]);

export const dynamic="force-dynamic";
/** The earlier screen of each drawn page: it keeps the steps the drawn page does not carry (revoke, close ended orders, cancel a plan, kitchen sheet, acknowledge). */
const DETAILED:Record<string,string>={patients:"M26-S01",orders:"M26-S02",production:"M26-S03",subst:"M26-S03",delivery:"M26-S04",kincident:"M26-S04"};
/** Drawing 18, nutrition group: the address segment names the screen; a record is opened with ?record=. */
export default async function Page({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(!inGroup_18("/workforce/nutrition/",screen))notFound();
 const old=DETAILED[SLUGS_18[screen]??screen];
 return <DrawnWithDetailed detailedHref={old?screenPath(old)+"?view=detailed":undefined}><SupportClinicsScreen screen={screen}/></DrawnWithDetailed>;
}