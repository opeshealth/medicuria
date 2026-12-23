/** The facility the signed-in person works in, from the clinical service. */
import {readFacility} from "../../../../lib/clinical-cell.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request):Promise<Response>{return readFacility(request);}
