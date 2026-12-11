import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
/** Navigation only: no authority, measurement defaults, notes or draft content. */
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const OBSERVATION_CAPTURE_ROUTE=screenPath("M06-S01");
export const OBSERVATION_HANDOFF_TTL_MS=120000;
export type ObservationCaptureHandoff={patient:string;encounter:string};
type Pending={context:ObservationCaptureHandoff;created:number;expires:number;boundary:string};
let pending:Pending|null=null;
/** A change of the existing CSRF cookie invalidates navigation state. It never authorizes a read. */
export function observationSessionBoundary():string|null{
 if(typeof document==="undefined")return null;
 const prefix="__Host-synq_ops_csrf=";
 try{
  const pair=document.cookie.split(";").map(value=>value.trim()).find(value=>value.startsWith(prefix));
  return pair?.slice(prefix.length)||null;
 }catch{return null;}
}
export function clearObservationCaptureHandoff():void{pending=null;}
export function handoffToObservationCapture(context:ObservationCaptureHandoff,now=Date.now()):boolean{
 const boundary=observationSessionBoundary();
 if(!context||typeof context.patient!=="string"||typeof context.encounter!=="string"||!UUID.test(context.patient)||!UUID.test(context.encounter)||!boundary||!Number.isFinite(now)){pending=null;return false;}
 pending={context:{patient:context.patient.toLowerCase(),encounter:context.encounter.toLowerCase()},created:now,expires:now+OBSERVATION_HANDOFF_TTL_MS,boundary};return true;
}
export function takeObservationCaptureHandoff(now=Date.now()):ObservationCaptureHandoff|null{
 const value=pending;pending=null;
 if(!value||!Number.isFinite(now)||value.created>now+5000||now>value.expires||observationSessionBoundary()!==value.boundary)return null;
 return {...value.context};
}
