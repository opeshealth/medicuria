import {writeLifecycleCommand} from "../../../../../../../lib/longitudinal-observation-lifecycle.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** M06-S03/S05 observation lifecycle commands (POST): verify, reject, recheck, correction, invalidation. Same-origin, JSON, bounded; scope comes from the verified staff session. */
export async function POST(request:Request,{params}:{params:Promise<{patientId:string;encounterId:string}>}):Promise<Response>{
 const {patientId,encounterId}=await params;
 return writeLifecycleCommand(request,patientId,encounterId);
}
