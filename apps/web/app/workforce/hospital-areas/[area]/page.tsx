import {notFound} from "next/navigation";
import {AreaPage} from "../../../../components/hospital-areas/AreaPage";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {codeFromSlug} from "../../../../lib/hospital-areas/areas.mjs";
export const generateMetadata=bilingualTitle("Hospital area · Medicuria","Service de l'hôpital · Medicuria");
/** One hospital area, addressed by its short code (for example /workforce/hospital-areas/duty-room). The page reads the area list itself. */
export default async function HospitalAreaPage({params}:{params:Promise<{area:string}>}){
 const {area}=await params;
 // A readable slug only (duty-room); anything else is refused before the page renders or reads.
 if(!codeFromSlug(area))notFound();
 return <AreaPage slug={area}/>;
}
