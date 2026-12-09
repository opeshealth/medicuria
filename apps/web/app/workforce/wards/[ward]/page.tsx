import {notFound} from "next/navigation";
import {WardPage} from "../../../../components/beds/WardPage";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {validWardSlug} from "../../../../lib/beds/ward-slug.mjs";
export const generateMetadata=bilingualTitle("Ward · Medicuria","Service · Medicuria");
/** One ward, addressed by its readable code (for example /workforce/wards/w-07). The page reads the ward list itself. */
export default async function WardRoute({params}:{params:Promise<{ward:string}>}){
 const {ward}=await params;
 if(!validWardSlug(ward))notFound();
 return <WardPage slug={ward}/>;
}
