/** Requests from the pharmacy to the administrator (pharmacy service, contract medicuria-m13-pharmacy-admin-requests-v1.yaml): the list, the answer and their words. */
import {bff} from "../../../lib/clinical-bff";
import {intentIds} from "../../../lib/uuid";
import type {Phase} from "./useAdminData";

export type PharmacyRequest={requestId:string;staffRef:string;changeAsked:string;status:"SENT"|"CLOSED";requestedBy:string;requestedAt:string;closedBy?:string|null;closedAt?:string|null;closeNote?:string|null};

const phaseOf=(r:{status:number;error:string}):Exclude<Phase,"ready"|"none"|"loading">=>r.error==="offline"?"offline":r.error==="module_not_authorized"||r.error==="cell_not_integrated"?"off":r.status===401?"signin":r.status===403?"forbidden":"error";
export async function readPharmacyRequests():Promise<{phase:"ready";items:PharmacyRequest[]}|{phase:Exclude<Phase,"ready"|"none"|"loading">;items:[]}>{
 const r=await bff<PharmacyRequest[]>("pharmacy","GET","admin-requests");
 if(!r.ok)return {phase:phaseOf(r),items:[]};
 return Array.isArray(r.data)?{phase:"ready",items:r.data}:{phase:"error",items:[]};
}
// One command per answer, kept until the service has answered: pressing again after a lost reply never closes twice.
const ids=intentIds();
export async function answerPharmacyRequest(id:string,note:string):Promise<{ok:true}|{ok:false;code:string}>{
 const path="admin-requests/"+id.toLowerCase()+"/close",intent=path+"|"+note;
 const r=await bff("pharmacy","POST",path,{body:{note},idempotencyKey:ids.id(intent)});
 ids.settle(intent,r.status);
 return r.ok?{ok:true}:{ok:false,code:r.error};
}
/** The answer the service takes: 3 to 1000 characters. */
export const answerFits=(note:string)=>note.trim().length>=3&&note.trim().length<=1000;
