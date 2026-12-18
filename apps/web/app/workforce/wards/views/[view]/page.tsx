import {notFound} from "next/navigation";
import {WardRoleHome,wardRoleFor} from "../../../../../components/wards-maternity/WardsHome";
import {WardViewScreen} from "../../../../../components/wards-maternity/WardScreens";
import {WARD_VIEWS,type WardView} from "../../../../../components/wards-maternity/ward-routes";
import {loadShellState} from "../../../../../lib/app-shell/load-shell-state";
import {bilingualTitle} from "../../../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Wards — Medicuria","Services — Medicuria");
/** Drawn ward pages without an M04 screen: /workforce/wards/views/home (My work of the five ward roles), handover, orders, registers, newborn. */
export default async function WardViewRoute({params}:{params:Promise<{view:string}>}){
 const {view}=await params;
 if(!(WARD_VIEWS as string[]).includes(view))notFound();
 if(view==="home"){
  const state=await loadShellState();
  return <WardRoleHome role={wardRoleFor(state.roleProfile)} user={state.user}/>;
 }
 return <WardViewScreen view={view as Exclude<WardView,"home">}/>;
}