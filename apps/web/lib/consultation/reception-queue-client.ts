import {csrfHeader} from "../clinical-bff";
import {QUEUE_SEND_TIMEOUT_MS} from "./queue-client";

/**
 * Reception's "Today's queue" (drawing 4) behind the arrivals BFF (lib/consultation/arrivals-bff.mjs): clinical-core's front-desk queue,
 * which needs consultation:arrival only and answers number, point, state, call facts and payment state, never what triage recorded.
 */
export const RECEPTION_QUEUE_API="/api/clinical/triage/arrivals/queue";
/** The front-desk actions: Call next, Call again, No answer, Gone in, Remove. */
export type DeskAction="CALL"|"CALL_AGAIN"|"NO_ANSWER"|"SENT_IN"|"REMOVE";
/** Why the desk removes a ticket, in the order of the drawn reasons (t.reasons). */
export const REMOVE_CODES=["PATIENT_LEFT","REGISTERED_TWICE","SENT_TO_EMERGENCY","OTHER"] as const;
export type DeskBody={commandId:string;action:DeskAction;expectedRevision:number;reasonCode?:string};
/** One live ticket as the desk sees it (ReceptionQueueEntry in the contract). */
export type DeskEntry={entryId:string;arrivalId:string;queueNumber:number;pointId:string;state:string;stage:string;revision:number;
 calledAt:string|null;calledCount:number;sentInAt:string|null;paymentState:string|null;paymentDeferred:boolean;patientId:string|null};

/** Sends one desk action. Throws when the network fails or no answer comes in time: sendQueueCommand then repeats the identical request. */
export async function postDeskAction(entryId:string,body:DeskBody):Promise<Response>{
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),QUEUE_SEND_TIMEOUT_MS);
 try{
  return await fetch(RECEPTION_QUEUE_API+"/"+entryId,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
   cache:"no-store",credentials:"same-origin",redirect:"error",signal:controller.signal,body:JSON.stringify(body)});
 }finally{clearTimeout(timer);}
}
