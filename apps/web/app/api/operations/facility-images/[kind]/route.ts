import type {NextRequest} from "next/server";
import {forwardImages,imageError,imageKind} from "../../../../../lib/m29/facility-images-bff";
type Context={params:Promise<{kind:string}>};
/** GET the bytes of one print image (logo, seal or watermark); any signed-in member of the facility. ?v=<digest> only busts the browser cache. */
export async function GET(request:NextRequest,context:Context){
 const kind=imageKind((await context.params).kind);
 return kind?forwardImages(request,"GET","M29/facility-images/"+kind,true):imageError("route_denied",404);
}
/** PUT a new image {expectedVersion,commandId,reason,mediaType,contentBase64}. The service requires m29:settings_manage and checks the magic bytes. */
export async function PUT(request:NextRequest,context:Context){
 const kind=imageKind((await context.params).kind);
 return kind?forwardImages(request,"PUT","M29/facility-images/"+kind):imageError("route_denied",404);
}
