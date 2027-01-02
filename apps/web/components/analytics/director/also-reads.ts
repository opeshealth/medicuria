/**
 * Three lists of decisions that other pages hold and the approvals inbox does not: what staff ask about themselves, the queue of the stores and the
 * opening stock from Excel. They are counted for "Also waiting" (AlsoWaiting.tsx), so that the home never says that nothing waits while they do.
 */
import {isNavigableStatus} from "../../../lib/app-shell/navigation-contract.mjs";
import {listOf,useRead} from "./shared";
import type {DirectorData} from "./data";

/** Kinds of the stores' queue that the approvals inbox lists itself. */
const IN_INBOX=new Set(["REQUEST","REQUISITION","DISPOSAL"]);
/** The stores' queue already leaves out what this person may not decide. */
export const storeDecisions=(b:unknown):number|null=>{const l=listOf(b);return l?l.filter(x=>!IN_INBOX.has(String(x.kind))).length:null;};
/** The file says itself whether this person may apply it: the job picked by the hospital, and a second person where one is asked for. */
export const openingFiles=(b:unknown):number|null=>{const l=listOf(b);return l?l.filter(x=>x.mayApply===true).length:null;};
/** The requests staff made about themselves that this person may decide; never their own. */
export const ownRequests=(b:unknown):number|null=>{const l=listOf(b);return l?l.filter(x=>x.canDecide===true).length:null;};

export function useAlsoReads(w:DirectorData){
 const {role,view,state,tick}=w;
 const on=(module:string)=>isNavigableStatus(state.statuses[module]),deciding=(view==="home"||view==="approvals")&&role==="director";
 return {
  // Drawn by the card of the staff changes on Approvals, which reads them itself.
  selfRequests:useRead("/api/hr/proxy/self-requests",deciding&&view==="home"&&on("M24"),ownRequests,tick),
  storeQueue:useRead("/api/operations/proxy/M22/stores/office/approvals",deciding&&on("M22"),storeDecisions,tick),
  openingStock:useRead("/api/operations/proxy/M22/stores/opening-stock?limit=50",deciding&&on("M22"),openingFiles,tick)};
}
export type AlsoReads=ReturnType<typeof useAlsoReads>;
