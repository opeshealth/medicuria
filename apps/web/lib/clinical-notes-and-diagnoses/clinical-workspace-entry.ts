import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {uuid} from "../clinical-bff";
import {observationSessionBoundary} from "./observation-handoff";

/** A navigation hint, never authority: no URL, browser storage, note or draft data. */
export const CLINICAL_WORKSPACE_ROUTE=screenPath("M05-S01");
export const CLINICAL_WORKSPACE_ENTRY_TTL_MS=120000;
/** `triageEntryId`: the queue ticket whose triage record the chart shows. `ticketId`: the queue ticket of a consultation in progress, which the chart may finish.
 * Both are hints for the next screen only; a reload loses them and the chart asks the server for the clinician's own consultations in progress. */
export type ClinicalWorkspaceEntry={patient:string;encounter:string;triageEntryId?:string;ticketId?:string};
let pending:{context:ClinicalWorkspaceEntry;created:number;expires:number;boundary:string}|null=null;
export const clinicalWorkspaceSessionBoundary=observationSessionBoundary;
export function clearClinicalWorkspaceEntry():void{pending=null;}
export function handoffClinicalWorkspace(context:ClinicalWorkspaceEntry,boundary:string|null,now=Date.now()):boolean{
 return storeEntry(context,boundary,now,false);
}
/** Queue tickets from registration or triage may not yet identify a visit. An empty visit requires an explicit choice. */
export function handoffQueueWorkspace(context:ClinicalWorkspaceEntry,boundary:string|null,now=Date.now()):boolean{
 return storeEntry(context,boundary,now,true);
}
function storeEntry(context:ClinicalWorkspaceEntry,boundary:string|null,now:number,fromQueue:boolean):boolean{
 const current=clinicalWorkspaceSessionBoundary();
 if(!context||typeof context.patient!=="string"||typeof context.encounter!=="string"||!uuid.test(context.patient)||!(uuid.test(context.encounter)||(fromQueue&&context.encounter===""))||!boundary||boundary!==current||!Number.isFinite(now)){pending=null;return false;}
 pending={context:{patient:context.patient.toLowerCase(),encounter:context.encounter.toLowerCase(),...(fromQueue&&context.triageEntryId&&uuid.test(context.triageEntryId)?{triageEntryId:context.triageEntryId.toLowerCase()}:{}),...(fromQueue&&context.ticketId&&uuid.test(context.ticketId)?{ticketId:context.ticketId.toLowerCase()}:{})},created:now,expires:now+CLINICAL_WORKSPACE_ENTRY_TTL_MS,boundary};return true;
}
export function takeClinicalWorkspaceEntry(now=Date.now()):ClinicalWorkspaceEntry|null{
 const value=pending;pending=null;
 if(!value||!Number.isFinite(now)||value.created>now+5000||now>value.expires||clinicalWorkspaceSessionBoundary()!==value.boundary)return null;
 return {...value.context};
}
