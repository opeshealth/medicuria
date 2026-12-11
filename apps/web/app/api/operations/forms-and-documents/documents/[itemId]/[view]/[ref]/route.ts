import {NextRequest,NextResponse} from "next/server";
import {operationsSegmentAuthorized} from "../../../../../../../../lib/issue71-module-gate.mjs";
import {serviceBearer} from "../../../../../../../../lib/service-token";
import {OPS_COOKIE,opsConfig} from "../../../../../../../../lib/operations-auth";
import {storedView} from "../../../../../../../../lib/forms-and-documents/stored-view.mjs";

/** M31-S04/S05/S06: the stored document or recorded print, shown by `src` in a sandboxed frame. The operations service authorises every request. */
export async function GET(request:NextRequest,context:{params:Promise<{itemId:string;view:string;ref:string}>}){
 const off=(error:string)=>NextResponse.json({error},{status:503,headers:{"Cache-Control":"no-store"}});
 if(!operationsSegmentAuthorized("M31",process.env))return off("module_not_authorized");
 let config;
 try{config=opsConfig();}catch{return off("operations_not_configured");}
 return storedView(request,await context.params,{apiOrigin:config.apiOrigin,fetch,
  bearer:()=>serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"operations")});
}
