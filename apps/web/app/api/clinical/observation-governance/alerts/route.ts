import {listAlerts} from "../../../../../lib/observation-governance.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** M06 unresolved alerts of the facility (GET, cursor paged), or the alert of one measurement (GET ?observationId=). */
export async function GET(request:Request):Promise<Response>{return listAlerts(request);}
