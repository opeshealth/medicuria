import {readQueueAnnotations} from "../../../../../../lib/triage-connected.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** Explicit-case read-only POST: wait duration, priority label, overdue reassessment. */
export async function POST(request:Request,{params}:{params:Promise<{patientId:string}>}):Promise<Response>{
 const {patientId}=await params;
 return readQueueAnnotations(request,patientId);
}
