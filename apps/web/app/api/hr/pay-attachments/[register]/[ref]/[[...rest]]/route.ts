import {serviceBearer} from "../../../../../../../lib/service-token";
import {NextRequest,NextResponse} from "next/server";
import {readBoundedBody} from "../../../../../../../lib/bounded-body";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig} from "../../../../../../../lib/operations-auth";

/**
 * V1500 attachments of a pay record (drawing 11-payroll.html ACT.r_attach). Same rules as the M24 proxy (session bearer, CSRF + Origin
 * on writes, allow-listed paths) but a larger JSON body for the base64 file (the service applies the facility setting
 * pay_attachment_max_bytes) and a binary reply for the download. POST /api/hr/pay-attachments/{register}/{ref} attaches;
 * GET /api/hr/pay-attachments/{register}/{ref}/{id}/file downloads. Listing goes through the JSON proxy.
 */
type Ctx={params:Promise<{register:string;ref:string;rest?:string[]}>};
const REGISTERS=new Set(["runs","adjustments","advances","settlements","declarations","periods","payments","part-month","pay-questions"]);
const REF=/^[A-Za-z0-9._:|-]{1,120}$/;
const UUID=/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
// 50 MiB (the setting's maximum) as base64 plus the JSON envelope
const MAX_BODY=70*1024*1024;
function send(error:string,status:number){return NextResponse.json({error,details:[]},{status,headers:{"Cache-Control":"no-store"}});}
function apiOrigin():string{
 const raw=process.env.MEDICURIA_HR_API_ORIGIN;
 if(!raw)throw new Error("hr_not_configured");
 const url=new URL(raw);
 if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||url.pathname!=="/")throw new Error("hr_not_configured");
 return url.origin;
}
/** Checks the address and exchanges the session for a token of the staff service. Null: unknown address; "nc": not configured. */
async function scope(request:NextRequest,ctx:Ctx){
 const p=await ctx.params;
 if(!REGISTERS.has(p.register)||!REF.test(p.ref)||p.ref.includes(".."))return null;
 let origin;try{opsConfig();origin=apiOrigin();}catch{return "nc" as const;}
 const exchange=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"hr");
 if(!exchange.ok)return {fail:send(exchange.error,exchange.status)};
 if(!exchange.token||exchange.token.length>16000||exchange.token.length<80)return {fail:send("identity_denied",401)};
 return {p,origin,token:exchange.token};
}
/**
 * Adds one file to a pay record. The payroll service checks the person's right; the idempotency key keeps a repeated upload from storing the file
 * twice.
 */
export async function POST(request:NextRequest,ctx:Ctx){
 const s=await scope(request,ctx);
 if(s===null)return send("route_denied",404);if(s==="nc")return send("hr_not_configured",503);if("fail" in s)return s.fail;
 if(s.p.rest?.length)return send("route_denied",404);
 let config;try{config=opsConfig();}catch{return send("hr_not_configured",503);}
 if(!opsCheckOrigin(request,config)||!opsCheckCsrf(request))return send("csrf_denied",403);
 if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return send("json_required",415);
 const key=request.headers.get("idempotency-key")||"";
 if(!UUID.test(key))return send("idempotency_key_required",422);
 const read=await readBoundedBody(request,MAX_BODY);
 if(!read.ok)return send(read.status===413?"payload_too_large":"malformed_request",read.status);
 try{const b=JSON.parse(read.text);if(!b||Array.isArray(b)||typeof b!=="object")throw Error();}catch{return send("malformed_request",400);}
 try{
  const up=await fetch(new URL(`/api/v1/hr/pay-attachments/${s.p.register}/${encodeURIComponent(s.p.ref)}`,s.origin),{method:"POST",cache:"no-store",redirect:"error",
   headers:{Authorization:"Bearer "+s.token,Accept:"application/json","Content-Type":"application/json","Idempotency-Key":key},body:read.text,signal:AbortSignal.timeout(30000)});
  if(![200,201,202,400,401,403,404,409,422,503].includes(up.status))return send("hr_unavailable",503);
  let data;try{data=JSON.parse(await up.text());}catch{return send("hr_unavailable",503);}
  return NextResponse.json(data,{status:up.status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return send("hr_unavailable",503);}
}
/** Downloads one file of a pay record. It is always sent as an attachment of unknown type, so the browser never opens it as a page of this site. */
export async function GET(request:NextRequest,ctx:Ctx){
 const s=await scope(request,ctx);
 if(s===null)return send("route_denied",404);if(s==="nc")return send("hr_not_configured",503);if("fail" in s)return s.fail;
 const rest=s.p.rest??[];
 if(rest.length!==2||!UUID.test(rest[0])||rest[1]!=="file")return send("route_denied",404);
 try{
  const up=await fetch(new URL(`/api/v1/hr/pay-attachments/${s.p.register}/${encodeURIComponent(s.p.ref)}/${rest[0]}/file`,s.origin),{cache:"no-store",redirect:"error",
   headers:{Authorization:"Bearer "+s.token},signal:AbortSignal.timeout(30000)});
  if(!up.ok)return send(up.status===404?"not_found":up.status===403?"permission_denied":"hr_unavailable",[401,403,404].includes(up.status)?up.status:503);
  return new NextResponse(await up.arrayBuffer(),{status:200,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
   "Content-Type":"application/octet-stream","Content-Disposition":up.headers.get("content-disposition")??"attachment"}});
 }catch{return send("hr_unavailable",503);}
}
