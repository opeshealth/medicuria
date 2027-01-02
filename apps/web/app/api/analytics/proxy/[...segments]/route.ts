import {NextRequest,NextResponse} from "next/server";
import {getM28StaffAuthorization} from "../staff-authorization.mjs";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig} from "../../../../../lib/operations-auth";
import {serviceBearer} from "../../../../../lib/service-token";
import {syntheticAnalyticsExchange} from "../../../../../lib/analytics/synthetic-exchange.mjs";
import {isAllowed,isSafeSegments,requestBodyLimit,safeQuery} from "../../../../../lib/analytics/proxy-policy";

/**
 * Same-origin proxy for the M28 workstations. Only a verified P03 opaque staff
 * session can supply an upstream bearer. Spring verifies its signature and scope.
 */
type RouteContext={params:Promise<{segments:string[]}>};
function send(error:string,status:number){return NextResponse.json({error,details:[]},{status,headers:{"Cache-Control":"no-store"}});}
function apiOrigin():string{
 const raw=process.env.MEDICURIA_ANALYTICS_API_ORIGIN;
 if(!raw)throw new Error("analytics_not_configured");
 const url=new URL(raw);
 if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||url.pathname!=="/")throw new Error("analytics_not_configured");
 return url.origin;
}
/** Reads a body in pieces and stops as soon as it passes the limit: null means too large, so an oversized body is never held in memory. */
async function boundedText(stream:ReadableStream<Uint8Array>|null,limit:number):Promise<string|null>{
 if(!stream)return "";
 const reader=stream.getReader();
 const decoder=new TextDecoder("utf-8",{fatal:true});
 let size=0;
 const chunks:string[]=[];
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>limit){await reader.cancel();return null;}
   chunks.push(decoder.decode(value,{stream:true}));
  }
  chunks.push(decoder.decode());
  return chunks.join("");
 }finally{reader.releaseLock();}
}
/**
 * Carries one call to the analytics service. The token comes from the staff session runtime when it is installed; a synthetic installation exchanges
 * the session cookie instead, and then checks the page's origin and form token itself. A write without an idempotency key is refused, because a
 * repeat could then run twice.
 */
async function proxy(request:NextRequest,context:RouteContext,method:"GET"|"POST"){
 let origin;
 try{origin=apiOrigin();}catch{return send("analytics_not_configured",503);}
 const staff=getM28StaffAuthorization();
 // Without the P03 runtime, only hospital mode or an explicitly synthetic deployment may use the service token exchange that the other BFFs use.
 const synthetic=!staff&&syntheticAnalyticsExchange(process.env);
 if(!staff&&!synthetic)return send("analytics_not_configured",503);
 const parts=(await context.params).segments;
 if(!isSafeSegments(parts))return send("invalid_path",404);
 const path=parts.join("/");
 if(!isAllowed(method,path))return send("route_denied",404);
 // A write requires the P03 public Origin, browser fetch metadata and a
 // non-simple JSON request with an idempotency header. No cross-origin CORS is offered.
 if(method==="POST"&&staff&&(request.headers.get("origin")!==staff.publicOrigin||
    request.headers.get("sec-fetch-site")!=="same-origin"))return send("csrf_denied",403);
 if(method==="POST"&&synthetic){
  let config;
  try{config=opsConfig();}catch{return send("analytics_not_configured",503);}
  if(!opsCheckOrigin(request,config)||!opsCheckCsrf(request))return send("csrf_denied",403);
 }
 let token:string;
 if(staff){try{token=await staff.bearerFor(request);}catch{return send("identity_denied",401);}}
 else{
  const exchange=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"analytics");
  if(!exchange.ok)return send(exchange.error,exchange.status);
  token=exchange.token;
 }
 const query=safeQuery(request.nextUrl.searchParams);
 if(!query)return send("unsupported_filter",400);
 const url=new URL("/api/v1/analytics/"+path,origin);
 query.forEach((v,k)=>url.searchParams.append(k,v));
 const headers:Record<string,string>={"Authorization":"Bearer "+token,"Accept":"application/json"};
 let body:string|undefined;
 if(method==="POST"){
  if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return send("json_required",415);
  const key=request.headers.get("idempotency-key")||"";
  if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key))return send("idempotency_key_required",422);
  headers["Idempotency-Key"]=key;headers["Content-Type"]="application/json";
  let raw:string|null;
  // 32 KB, except a statistical report snapshot (2 MB).
  try{raw=await boundedText(request.body,requestBodyLimit(method,path));}
  catch{return send("malformed_request",400);}
  if(raw===null)return send("payload_too_large",413);
  body=raw;
  try{const parsed=JSON.parse(body);if(!parsed||Array.isArray(parsed)||typeof parsed!=="object")throw Error();}
  catch{return send("malformed_request",400);}
 }
 try{
  const upstream=await fetch(url,{method,headers,body,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(9000)});
  if(![200,201,202,400,401,403,404,409,422,503].includes(upstream.status))return send("analytics_unavailable",503);
  // The service permits 5 MiB of CSV. JSON may escape a byte as six characters.
  const download=method==="POST"&&path.startsWith("exports/")&&path.endsWith("/download");
  const raw=await boundedText(upstream.body,(download?32:2)*1024*1024);
  if(raw===null)return send("analytics_unavailable",503);
  let data;
  try{data=JSON.parse(raw);}catch{return send("analytics_unavailable",503);}
  return NextResponse.json(data,{status:upstream.status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return send("analytics_unavailable",503);}
}
export async function GET(request:NextRequest,context:RouteContext){return proxy(request,context,"GET");}
export async function POST(request:NextRequest,context:RouteContext){return proxy(request,context,"POST");}
