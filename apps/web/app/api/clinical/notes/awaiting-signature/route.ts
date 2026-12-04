import {readNoteSignatureWorklist} from "../../../../../lib/staff-worklists.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** M05 role-home worklist: notes waiting for the signed-in clinician's signature or co-signature. Read-only. */
export async function GET(request:Request):Promise<Response>{return readNoteSignatureWorklist(request);}
