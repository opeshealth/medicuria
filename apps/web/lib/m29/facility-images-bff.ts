/**
 * Server side of the hospital print images (logo, seal, watermark): the BFF routes under /api/operations/facility-images forward to
 * operations-core /api/v1/operations/M29/facility-images with the signed-in person's own operations token. The service decides
 * who may read (any member of the facility) and who may change (m29:settings_manage); nothing is decided here except the shape of
 * the request. Image bytes are passed through only when the service says PNG or JPEG, with nosniff and a sandboxing policy.
 */
import {NextRequest,NextResponse} from "next/server";
import {operationsSegmentAuthorized} from "../issue71-module-gate.mjs";
import {serviceBearer} from "../service-token";
import {readBoundedBody} from "../bounded-body";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig} from "../operations-auth";
import {FACILITY_IMAGE_KINDS,MAX_IMAGE_BYTES,type FacilityImageKind} from "./facility-images";

/** A JSON upload carries the base64 of at most 1 MiB, plus the reason and ids. */
export const MAX_UPLOAD_BODY=Math.ceil(MAX_IMAGE_BYTES/3)*4+4096;
const send=(error:string,status:number)=>NextResponse.json({error},{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
export function imageKind(value:unknown):FacilityImageKind|null{return (FACILITY_IMAGE_KINDS as readonly unknown[]).includes(value)?value as FacilityImageKind:null;}

type Method="GET"|"PUT"|"POST";
/** Forwards one request. `path` is fixed by the route file, never taken from the caller beyond the checked kind. */
export async function forwardImages(request:NextRequest,method:Method,path:string,binary=false):Promise<NextResponse>{
 if(!operationsSegmentAuthorized("M29",process.env))return send("module_not_authorized",503);
 let config;
 try{config=opsConfig();}catch{return send("operations_not_configured",503);}
 if([...request.nextUrl.searchParams.keys()].some(k=>k!=="v"))return send("unsupported_filter",400);
 const exchange=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"operations");
 if(!exchange.ok)return send(exchange.error,exchange.status);
 const token=exchange.token;
 if(!token||token.length>16000||token.length<80)return send("sign_in_required",401);
 let body:string|undefined;
 if(method!=="GET"){
  if(!opsCheckOrigin(request,config)||!opsCheckCsrf(request))return send("csrf_denied",403);
  if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return send("json_required",415);
  if(Number(request.headers.get("content-length")||"0")>MAX_UPLOAD_BODY)return send("payload_too_large",413);
  const read=await readBoundedBody(request,MAX_UPLOAD_BODY);
  if(!read.ok)return send(read.status===413?"payload_too_large":"malformed_request",read.status);
  body=read.text;
  try{const parsed=JSON.parse(body);if(!parsed||Array.isArray(parsed)||typeof parsed!=="object")throw Error();}
  catch{return send("invalid_json",400);}
 }
 try{
  const upstream=await fetch(new URL("/api/v1/operations/"+path,config.apiOrigin),{method,
   headers:{"Authorization":"Bearer "+token,"Accept":binary?"image/png, image/jpeg":"application/json",...(body?{"Content-Type":"application/json"}:{})},
   ...(body?{body}:{}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
  if(binary&&upstream.status===200){
   const type=upstream.headers.get("content-type")?.split(";")[0].trim()??"";
   if(type!=="image/png"&&type!=="image/jpeg")return send("operations_protocol_error",503);
   const bytes=await upstream.arrayBuffer();
   if(bytes.byteLength>MAX_IMAGE_BYTES)return send("response_too_large",503);
   const digest=upstream.headers.get("x-content-sha256")??"";
   return new NextResponse(bytes,{status:200,headers:{"Content-Type":type,"Cache-Control":"private, no-cache","X-Content-Type-Options":"nosniff",
    "Content-Security-Policy":"default-src 'none'; sandbox",...(/^[0-9a-f]{64}$/.test(digest)?{"ETag":"\""+digest+"\"","X-Content-Sha256":digest}:{})}});
  }
  if(![200,201,400,401,403,404,409,412,413,422,503].includes(upstream.status))return send("operations_upstream_unavailable",503);
  const raw=await upstream.text();
  if(raw.length>65536)return send("response_too_large",503);
  let data;
  try{data=JSON.parse(raw);}catch{return send("operations_protocol_error",503);}
  return NextResponse.json(data,{status:upstream.status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return send("operations_unavailable",503);}
}
export {send as imageError};
