/** Records the decision on a proposed set of triage levels. */
import {decideAcuityPolicy} from "../../../../../../../lib/triage-acuity-policy.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{policyId:string;action:string}>};
export async function POST(request:Request,context:Context):Promise<Response>{
 const {policyId,action}=await context.params;
 return decideAcuityPolicy(request,policyId,action);
}
