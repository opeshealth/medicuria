import {csrfHeader} from "../clinical-bff";
import type {QueueCommand} from "./queue-commands.mjs";

/** The consultation queue behind the web BFF (lib/consultation-bff.mjs). */
export const QUEUE_API="/api/clinical/triage/consultation/queue";
/** The clinician's own consultations in progress: what the chart restores itself from after a reload. */
export const OWN_CONSULTATIONS_API=QUEUE_API+"?scope=mine-in-consultation";
/** Longer than the BFF's own wait for clinical-core, so a slow answer is the BFF's to report; past it the reply counts as lost. */
export const QUEUE_SEND_TIMEOUT_MS=20000;

/** Sends one queue action. Throws when the network fails or no answer comes in time: sendQueueCommand then repeats the identical request. */
export async function postQueueAction(entryId:string,body:QueueCommand["body"]):Promise<Response>{
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),QUEUE_SEND_TIMEOUT_MS);
 try{
  return await fetch(QUEUE_API+"/"+entryId,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
   cache:"no-store",credentials:"same-origin",redirect:"error",signal:controller.signal,body:JSON.stringify(body)});
 }finally{clearTimeout(timer);}
}

/** Two places on one page start consultations, and a lost answer is looked for during seconds: only the doctor's latest press may open a chart. */
let consultPress=0;
export const newConsultPress=():number=>++consultPress;
export const isLastConsultPress=(press:number):boolean=>press===consultPress;
