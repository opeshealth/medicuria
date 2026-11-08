import {writeObservationCommand} from "../../../../../../../lib/longitudinal-observation-commands.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** M06-S01 observation capture commands only (POST). Same-origin, JSON, bounded; scope comes from the verified staff session. */
export async function POST(request:Request,{params}:{params:Promise<{patientId:string;encounterId:string}>}):Promise<Response>{
 const {patientId,encounterId}=await params;
 return writeObservationCommand(request,patientId,encounterId);
}
