/** Sends one triage command (a step on one case) to the clinical service. */
import {writeTriageCommand} from "../../../../../../../lib/triage-connected.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:Request,{params}:{params:Promise<{patientId:string;caseId:string}>}):Promise<Response>{
 const {patientId,caseId}=await params;
 return writeTriageCommand(request,patientId,caseId);
}
