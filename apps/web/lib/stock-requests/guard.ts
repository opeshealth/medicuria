import {notFound,redirect} from "next/navigation";
import {loadShellState} from "../app-shell/load-shell-state";
import {REQUEST_NO} from "./api";

/**
 * Server-side page guards for the stock request pages. They only decide whether to render; every read and write is still
 * authorised by the operations service (m22:request plus unit membership, or m22:read/approve/reserve/issue).
 */
/** Department pages: shown unless stores is switched off. A person without m22:request gets the service's refusal on the page. */
export async function guardDepartmentPage():Promise<void>{
 if((await loadShellState()).statuses.M22==="off")redirect("/workforce?refused=1");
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
