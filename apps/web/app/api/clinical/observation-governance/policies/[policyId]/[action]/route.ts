import {decidePolicy} from "../../../../../../../lib/observation-governance.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** M06 policy activate / reject / retire (POST). A second person must activate; the backend enforces maker-checker. */
export async function POST(request:Request,{params}:{params:Promise<{policyId:string;action:string}>}):Promise<Response>{
 const {policyId,action}=await params;
 return decidePolicy(request,policyId,action);
}
