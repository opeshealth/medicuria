import {MaternityDrawn} from "../../../../components/wards-maternity/MaternityDrawn";
import {MATERNITY_VIEWS,type MaternityView} from "../../../../components/wards-maternity/ward-routes";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Maternity — Medicuria","Maternité — Medicuria");
/** The drawn maternity screens (14-wards-maternity.html): ?view=anc (antenatal care, with &id= for one woman), labour, births, newborn.
 *  A plain-word address under the wards work area; the ward board itself stays at /workforce/wards/<ward>. */
export default async function MaternityRoute({searchParams}:{searchParams:Promise<{view?:string|string[];id?:string|string[]}>}){
 const q=await searchParams;
 const v=typeof q.view==="string"?q.view:"";
 const view=(MATERNITY_VIEWS as string[]).includes(v)?v as MaternityView:"anc";
 const id=typeof q.id==="string"&&q.id.length<=80?q.id:undefined;
 return <MaternityDrawn view={view} id={id}/>;
}