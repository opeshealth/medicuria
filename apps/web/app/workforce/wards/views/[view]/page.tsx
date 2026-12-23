import {notFound} from "next/navigation";
import {WardRoleHome} from "../../../../../components/wards-maternity/WardsHome";
import {WardViewScreen} from "../../../../../components/wards-maternity/WardScreens";
import {HandedInpatientRecord} from "../../../../../components/beds/HandedInpatientRecord";
import {WardSettings,WardStayList} from "../../../../../components/wards-maternity/InpatientRecord";
import {WARD_VIEWS,wardRoleFor,type WardView} from "../../../../../components/wards-maternity/ward-routes";
import {loadShellState} from "../../../../../lib/app-shell/load-shell-state";
import {bilingualTitle} from "../../../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Wards · Medicuria","Services · Medicuria");
/** Drawn ward pages without an M04 screen: /workforce/wards/views/home (My work of the five ward roles), handover, orders, registers, newborn. */
export default async function WardViewRoute({params,searchParams}:{params:Promise<{view:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const {view}=await params;
 const q=await searchParams;const one=(k:string)=>{const v=q[k];return typeof v==="string"?v:undefined;};
 if(!(WARD_VIEWS as string[]).includes(view))notFound();
 if(view==="home"){
  const state=await loadShellState();
  return <WardRoleHome role={wardRoleFor(state.roleProfile)} user={state.user}/>;
 }
 if(view==="record")return <HandedInpatientRecord patient={one("patient")} bed={one("bed")}/>;
 if(view==="transfers"||view==="discharges")return <WardStayList kind={view}/>;
 if(view==="settings")return <WardSettings/>;
 return <WardViewScreen view={view as "patients"|"handover"|"orders"|"registers"|"newborn"|"stock"}/>;
}