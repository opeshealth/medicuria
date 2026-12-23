/** The hospital's triage levels in use, with their English and French names. */
import {readActiveAcuityLabels} from "../../../../../lib/triage-connected.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request):Promise<Response>{
 return readActiveAcuityLabels(request);
}
