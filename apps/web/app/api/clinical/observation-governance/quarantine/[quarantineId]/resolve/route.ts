import {resolveQuarantine} from "../../../../../../../lib/observation-governance.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** M06 quarantine release or discard (POST). A second person than the quarantiner; the backend enforces it. */
export async function POST(request:Request,{params}:{params:Promise<{quarantineId:string}>}):Promise<Response>{
 const {quarantineId}=await params;
 return resolveQuarantine(request,quarantineId);
}
