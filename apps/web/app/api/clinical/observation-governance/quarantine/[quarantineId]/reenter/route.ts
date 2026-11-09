import {reenterQuarantine} from "../../../../../../../lib/observation-governance.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** M06 re-entry of a RELEASED quarantine (POST {expectedRevision}). The value, patient, encounter and scope come from the sealed quarantine row on the backend, never from the browser. */
export async function POST(request:Request,{params}:{params:Promise<{quarantineId:string}>}):Promise<Response>{
 const {quarantineId}=await params;
 return reenterQuarantine(request,quarantineId);
}
