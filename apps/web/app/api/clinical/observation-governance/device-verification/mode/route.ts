import {deviceVerification} from "../../../../../../lib/observation-governance.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** Whether a change of the device-reading setting needs a second person (default off). */
export async function POST(request:Request):Promise<Response>{return deviceVerification(request,{},"mode");}
