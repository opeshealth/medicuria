import {changeAlert} from "../../../../../../../lib/observation-governance.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** M06 alert acknowledge / action / escalate (POST). The backend refuses an acknowledgement by the person who recorded the value. */
export async function POST(request:Request,{params}:{params:Promise<{alertId:string;action:string}>}):Promise<Response>{
 const {alertId,action}=await params;
 return changeAlert(request,alertId,action);
}
