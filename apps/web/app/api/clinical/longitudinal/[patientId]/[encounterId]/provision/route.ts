/** Opens the clinical record of a new visit in the clinical service. */
import {writeEncounterProvisioning} from "../../../../../../../lib/encounter-provisioning.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:Request,{params}:{params:Promise<{patientId:string;encounterId:string}>}):Promise<Response>{
 const {patientId,encounterId}=await params;
 return writeEncounterProvisioning(request,patientId,encounterId);
}
