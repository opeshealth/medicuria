/** Patient lookup of the clinical workstation. It is a POST so that what was typed never stands in an address. */
import {ops001ServerAction} from "../../../../lib/ops001-runtime-bridge.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:Request):Promise<Response>{
 return ops001ServerAction("patient-lookup",request);
}
