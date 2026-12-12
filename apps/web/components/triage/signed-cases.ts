import {signedPlacement,type SignedPlacement} from "../../lib/triage-handoff.mjs";

/**
 * Signed triage assessments and where each patient is now, read for the triage queue ("Sent to …") and for the form that moves a patient to
 * another consultation point. The cases come from the facility queue views AWAITING_ASSIGNMENT and AWAITING_PRIORITY; the place comes from
 * the live tickets of every open consultation point. Read only: clinical-core decides who may read each list and who is queued.
 */
export type SignedRow={patientId:string;caseId:string;stage:string;arrivedAt:string;emergency?:boolean;priorityCode?:string|null};
export type ConsultationPoint={pointId:string;nameEn:string;nameFr:string;active:boolean;staff:{staffId:string;role:string;displayName:string}[]};
type Entry={triageCaseId?:string|null;pointId:string;pointNameEn:string;pointNameFr:string;state:string};
export type SignedCases=
 |{state:"hidden"|"failed"}
 /** `places` has no entry for a case whose place is not known (a point's queue could not be read and the case was not found in the others). */
 |{state:"ready";rows:SignedRow[];points:ConsultationPoint[];places:Partial<Record<string,SignedPlacement>>;truncated:boolean};

const get=(url:string)=>fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
const BASE="/api/clinical/triage/consultation";

export async function loadSignedCases():Promise<SignedCases>{
 try{
  const [q,u,p]=await Promise.all([get("/api/clinical/triage/facility-queue?view=AWAITING_ASSIGNMENT"),get("/api/clinical/triage/facility-queue?view=AWAITING_PRIORITY"),get(BASE+"/points")]);
  // A role without access to either read is not offered this.
  if([q.status,u.status,p.status].some(s=>s===401||s===403||s===404))return {state:"hidden"};
  const v=q.status===200?await q.json() as {items?:SignedRow[];truncated?:boolean}:null;
  const x=u.status===200?await u.json() as {items?:SignedRow[];truncated?:boolean}:null;
  const w=p.status===200?await p.json() as {points?:ConsultationPoint[]}:null;
  if(!v||!Array.isArray(v.items)||!x||!Array.isArray(x.items)||!w||!Array.isArray(w.points))return {state:"failed"};
  const points=w.points.filter(y=>y.active);
  const entries:Entry[]=[];let unread=false;
  await Promise.all(points.map(async y=>{
   try{
    const r=await get(BASE+"/queue?pointId="+y.pointId);
    const body=r.status===200?await r.json() as {entries?:Entry[]}:null;
    if(body&&Array.isArray(body.entries))entries.push(...body.entries);else unread=true;
   }catch{unread=true;}
  }));
  const rows=[...v.items,...x.items],places:Partial<Record<string,SignedPlacement>>={};
  // A case found in a queue is known even when another queue could not be read; "not sent" is only said when every queue was read.
  for(const r of rows){const where=signedPlacement(r.caseId,entries);if(where.kind!=="notSent"||!unread)places[r.caseId]=where;}
  return {state:"ready",rows,points,places,truncated:v.truncated===true||x.truncated===true};
 }catch{return {state:"failed"};}
}
