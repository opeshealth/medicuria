/** Sends a change of state of one visit to the clinical service. */
import {writeEncounterStateCommand} from "../../../../../../../lib/encounter-state-commands.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:Request,{params}:{params:Promise<{patientId:string;encounterId:string}>}):Promise<Response>{
 const {patientId,encounterId}=await params;
 return writeEncounterStateCommand(request,patientId,encounterId);
}
