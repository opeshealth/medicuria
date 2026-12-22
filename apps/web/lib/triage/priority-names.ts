import {useSyncExternalStore} from "react";
/**
 * May this person read the hospital's priority names (triage:prioritize)? The triage queue read says so with its answer; a page that waits for it
 * never asks /api/clinical/triage/acuity-labels for a job without the right, which only brought a refusal (404) for every nurse. Without the names the lists show
 * the recorded codes, as before. A display hint only: the route and clinical-core check the right on every request.
 */
let right:boolean|undefined;
const watching=new Set<()=>void>();
/** Called by every reader of the queue with the answer's body. An answer of an older server, without the member, leaves the question to the route. */
export function notePriorityRight(body:unknown):void{
 if(!body||typeof body!=="object")return;
 const next=(body as {canReadPriorityNames?:unknown}).canReadPriorityNames!==false;
 if(next===right)return;
 right=next;for(const tell of [...watching])tell();
}
export const priorityRight=():boolean|undefined=>right;
const watch=(tell:()=>void)=>{watching.add(tell);return()=>{watching.delete(tell);};};
/** undefined until a queue was read. */
export const usePriorityRight=():boolean|undefined=>useSyncExternalStore(watch,priorityRight,()=>undefined);
