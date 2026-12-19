import {deviceVerification} from "../../../../../../../../lib/observation-governance.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{proposalId:string;decision:string}>};
/** Another person approves or rejects the open proposal to change the device-reading setting. */
export async function POST(request:Request,context:Context):Promise<Response>{const p=await context.params;return deviceVerification(request,{},{proposalId:p.proposalId,decision:p.decision});}
