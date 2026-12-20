import {listCorrections} from "../../../../../lib/observation-governance.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** M06 observation corrections waiting for a second person (GET, drawing 21). Read-only. */
export async function GET(request:Request):Promise<Response>{return listCorrections(request);}
