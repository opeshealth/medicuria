import {readMyCapabilities} from "../../../../lib/clinical-cell.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** The signed-in person's own capabilities (contracts/openapi/medicuria-clinical-staff-session-v1.json). */
export async function GET(request:Request):Promise<Response>{return readMyCapabilities(request);}
