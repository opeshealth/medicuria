import {listStandardLimits} from "../../../../../../lib/observation-governance.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** Published critical limits the hospital may still send for approval (GET). Read-only. */
export async function GET(request:Request):Promise<Response>{return listStandardLimits(request);}
