import {listCriticalLimits} from "../../../../../lib/observation-governance.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** The hospital's critical limits in force (GET), for the reminder on the triage signing screens. Read-only. */
export async function GET(request:Request):Promise<Response>{return listCriticalLimits(request);}
