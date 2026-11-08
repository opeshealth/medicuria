import {listQuarantine} from "../../../../../lib/observation-governance.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** M06 open quarantine items (GET, cursor paged). The sealed payload is never returned. */
export async function GET(request:Request):Promise<Response>{return listQuarantine(request);}
