import {listPolicies,proposePolicy} from "../../../../../lib/observation-governance.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** M06 reviewed-policy history (GET ?code=) and proposal (POST). Scope comes from the verified staff session only. */
export async function GET(request:Request):Promise<Response>{return listPolicies(request);}
export async function POST(request:Request):Promise<Response>{return proposePolicy(request);}
