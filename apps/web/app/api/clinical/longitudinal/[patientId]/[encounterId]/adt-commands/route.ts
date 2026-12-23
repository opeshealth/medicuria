/** Sends an admission, transfer or discharge command for one visit to the clinical service. */
import {writeAdtEncounterCommand} from "../../../../../../../lib/adt-commands.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:Request,{params}:{params:Promise<{patientId:string;encounterId:string}>}):Promise<Response>{
 const {patientId,encounterId}=await params;
 return writeAdtEncounterCommand(request,patientId,encounterId);
}
