import {NextRequest,NextResponse} from "next/server";
import {operationsSegmentAuthorized} from "../../../../../../lib/issue71-module-gate.mjs";
import {serviceBearer} from "../../../../../../lib/service-token";
import {OPS_COOKIE,opsConfig} from "../../../../../../lib/operations-auth";
import {storedPrint} from "../../../../../../lib/billing-and-cashier/stored-print.mjs";

/** M19-S05 and other M19 printables: the recorded print copy, shown by `src` in a sandboxed frame. The operations service authorises every request. */
export async function GET(request:NextRequest,context:{params:Promise<{documentId:string}>}){
 const off=(error:string)=>NextResponse.json({error},{status:503,headers:{"Cache-Control":"no-store"}});
 if(!operationsSegmentAuthorized("M19",process.env))return off("module_not_authorized");
 let config;
 try{config=opsConfig();}catch{return off("operations_not_configured");}
 return storedPrint(request,await context.params,{apiOrigin:config.apiOrigin,fetch,
  bearer:()=>serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"operations")});
}
