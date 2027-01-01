import {writeNoteCommandSequence} from "../../../../../../../lib/longitudinal-note-commands.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** The M05 note commands of one form (create, title, text, sign) in one call (POST). Same-origin, JSON, bounded; scope comes from the verified staff session. */
export async function POST(request:Request,{params}:{params:Promise<{patientId:string;encounterId:string}>}):Promise<Response>{
 const {patientId,encounterId}=await params;
 return writeNoteCommandSequence(request,patientId,encounterId);
}
