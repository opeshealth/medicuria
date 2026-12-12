import {readTriageAssessment} from "../../../../../../../lib/triage-connected.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** Read only: what is saved on this triage case, for the nurse who records it (contract operation readTriageAssessment). */
export async function GET(request:Request,{params}:{params:Promise<{patientId:string;caseId:string}>}):Promise<Response>{
 const {patientId,caseId}=await params;
 return readTriageAssessment(request,patientId,caseId);
}
