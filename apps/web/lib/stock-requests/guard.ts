import {notFound,redirect} from "next/navigation";
import {loadShellState} from "../app-shell/load-shell-state";
import {REQUEST_NO} from "./api";
import roleNav,{dashboardProfile} from "../app-shell/role-nav.mjs";

/**
 * Server-side page guards for the stock request pages. They only decide whether to render; every read and write is still
 * authorised by the operations service (m22:request plus unit membership, or m22:read/approve/reserve/issue).
 */
/** True when this menu profile uses the reception drawing (role-nav.json "drawn", role "reception"): the profile's own drawing first, then the one it behaves as. */
function usesReceptionDrawing(profile:string|null|undefined):boolean{
 const drawn=(roleNav as unknown as {drawn?:Record<string,{role?:string}|string>}).drawn??{};
 let own=profile?drawn[profile]??drawn[dashboardProfile(profile)??""]:undefined;
 if(typeof own==="string")own=drawn[own.slice(1)];
 return typeof own==="object"&&own.role==="reception";
}
/** Department pages: shown unless stores is switched off. A person without m22:request gets the service's refusal on the page.
 *  Answers whether the viewer is a receptionist, whose pages also obey m01.reception.stockRequestsScreen (ReceptionStockGate). */
export async function guardDepartmentPage():Promise<{reception:boolean}>{
 const state=await loadShellState();
 if(state.statuses.M22==="off")redirect("/workforce?refused=1");
 return {reception:usesReceptionDrawing(state.roleProfile)};
}
/** Stock office pages: as every work-area page, not shown to a role that cannot open stores. */
export async function guardStockOfficePage():Promise<void>{
 const access=(await loadShellState()).statuses.M22;
 if(access==="role"||access==="off")redirect("/workforce?refused=1");
}
/** A request number in an address: REQ-nnnn, nothing else reaches the page. */
export function requestNoParam(raw:string):string{
 let value="";
 try{value=decodeURIComponent(raw).toUpperCase();}catch{notFound();}
 if(!REQUEST_NO.test(value))notFound();
 return value;
}
