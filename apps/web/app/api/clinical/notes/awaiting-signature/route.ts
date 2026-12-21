import {readNoteSignatureWorklist} from "../../../../../lib/staff-worklists.mjs";
import {asksOwnDocuments,readOwnDocuments} from "../../../../../lib/clinical-documents/own-documents-proxy.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** M05 role-home worklist: notes waiting for the signed-in clinician's signature or co-signature. Read-only. */
export async function GET(request:Request):Promise<Response>{
 // V1177: scope=mine (own documents, drafts included) and scope=numbers (document numbers of one patient) have their own strict query and answer.
 return asksOwnDocuments(request.url)?readOwnDocuments(request):readNoteSignatureWorklist(request);
}
