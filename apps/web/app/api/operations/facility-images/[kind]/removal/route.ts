import type {NextRequest} from "next/server";
import {forwardImages,imageError,imageKind} from "../../../../../../lib/m29/facility-images-bff";
type Context={params:Promise<{kind:string}>};
/** POST {expectedVersion,commandId,reason}: removes one print image. The service requires m29:settings_manage and keeps the history. */
export async function POST(request:NextRequest,context:Context){
 const kind=imageKind((await context.params).kind);
 return kind?forwardImages(request,"POST","M29/facility-images/"+kind+"/removal"):imageError("route_denied",404);
}
