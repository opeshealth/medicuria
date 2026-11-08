import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig} from "../../../../../lib/operations-auth";
import {isAllowed,isSafeSegments,safeQuery} from "../../../../../lib/analytics/proxy-policy";

/**
 * Same-origin proxy for the M28 browser screens. It adds the bearer token from the HttpOnly session
 * cookie, enforces CSRF + Origin on writes, allow-lists every route and query key, and never exposes the
 * integration-only feed endpoints. Cell/facility scope comes from the verified token on the service.
 * Reuses the operations hospital sign-in session; no IAM change is made here.
 */
type RouteContext={params:Promise<{segments:string[]}>};
function send(error:string,status:number){return NextResponse.json({error,details:[]},{status,headers:{"Cache-Control":"no-store"}});}
function apiOrigin():string{
 const raw=process.env.SYNQORIA_ANALYTICS_API_ORIGIN;
 if(!raw)throw new Error("analytics_not_configured");
 const url=new URL(raw);
 if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||url.pathname!=="/")throw new Error("analytics_not_configured");
 return url.origin;
}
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
async function proxy(request:NextRequest,context:RouteContext,method:"GET"|"POST"){
 let config,origin;
 try{config=opsConfig();origin=apiOrigin();}catch{return send("analytics_not_configured",503);}
 const parts=(await context.params).segments;
 if(!isSafeSegments(parts))return send("invalid_path",404);
 const path=parts.join("/");
 if(!isAllowed(method,path))return send("route_denied",404);
 const token=request.cookies.get(OPS_COOKIE.token)?.value;
 if(!token||token.length>16000||token.length<80)return send("identity_denied",401);
 if(method==="POST"&&(!opsCheckOrigin(request,config)||!opsCheckCsrf(request)))return send("csrf_denied",403);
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
  try{raw=await boundedText(request.body,32*1024);}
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
