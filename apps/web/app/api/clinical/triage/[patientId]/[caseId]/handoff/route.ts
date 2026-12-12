import {readTriageHandoff} from "../../../../../../../lib/triage-connected.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** Read only: where the patient of this triage case stands for the doctor's queue (contract operation readTriageHandoff). */
export async function GET(request:Request,{params}:{params:Promise<{patientId:string;caseId:string}>}):Promise<Response>{
 const {patientId,caseId}=await params;
 return readTriageHandoff(request,patientId,caseId);
}
