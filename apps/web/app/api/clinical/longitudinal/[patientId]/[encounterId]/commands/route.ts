import {writeNoteCommand} from "../../../../../../../lib/longitudinal-note-commands.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** M05 note commands only (POST). Same-origin, JSON, bounded; scope comes from the verified staff session. */
export async function POST(request:Request,{params}:{params:Promise<{patientId:string;encounterId:string}>}):Promise<Response>{
 const {patientId,encounterId}=await params;
 return writeNoteCommand(request,patientId,encounterId);
}
