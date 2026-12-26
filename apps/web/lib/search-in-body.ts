import {NextRequest,NextResponse} from "next/server";
import {readBoundedBody} from "./bounded-body";
import {OPS_COOKIE,opsCheckCsrf,opsCheckOrigin,opsConfig} from "./operations-auth";
import {serviceBearer} from "./service-token";

type Search={/** The front of the error codes: "hr" gives hr_unavailable. */name:string;audience:Parameters<typeof serviceBearer>[1];/** The setting that holds the service's origin. */origin:string;
 /** The list of the service. */path:string;/** The module's own check of a question: its keys and values, or null to refuse. */question:(asked:URLSearchParams)=>URLSearchParams|null};
/**
 * A list searched by typed words: the browser asks in the body, like the patient search. This stays a read: the service is asked with GET, by the person's own token, and decides who may see the list. Nothing is
 * written, so no idempotency key is asked for.
 */
export async function searchInBody(request:NextRequest,{name,audience,origin,path,question}:Search){
 const send=(error:string,status:number)=>NextResponse.json({error,details:[]},{status,headers:{"Cache-Control":"no-store"}});
 let config,service:URL;
 try{
  config=opsConfig();service=new URL(process.env[origin]??"");
  if(service.protocol!=="https:"||service.username||service.password||service.search||service.hash||service.pathname!=="/")throw Error();
 }catch{return send(name+"_not_configured",503);}
 const exchange=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,audience);
 if(!exchange.ok)return send(exchange.error,exchange.status);
 const token=exchange.token;
 if(!token||token.length>16000||token.length<80)return send("identity_denied",401);
 if(!opsCheckOrigin(request,config)||!opsCheckCsrf(request))return send("csrf_denied",403);
 if(request.nextUrl.search)return send("unsupported_filter",400);
 if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return send("json_required",415);
 const read=await readBoundedBody(request,2048);
 if(!read.ok)return send(read.status===413?"payload_too_large":"malformed_request",read.status);
 const asked=new URLSearchParams();
 try{
  const body:unknown=JSON.parse(read.text);
  if(!body||typeof body!=="object"||Array.isArray(body))throw Error();
  for(const [k,v] of Object.entries(body)){
   if(v===null||v==="")continue;
   if(!["string","number","boolean"].includes(typeof v))throw Error();
   asked.append(k,String(v));
  }
 }catch{return send("malformed_request",400);}
 const query=asked.get("q")?.trim()?question(asked):null;
 if(!query)return send("unsupported_filter",400);
 const url=new URL(path,service);url.search=query.toString();
 try{
  const upstream=await fetch(url,{method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(9000)});
  if(![200,400,401,403,404,409,422,503].includes(upstream.status))return send(name+"_unavailable",503);
  const raw=await upstream.text();
  if(raw.length>2097152)return send(name+"_unavailable",503);
  return NextResponse.json(JSON.parse(raw),{status:upstream.status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return send(name+"_unavailable",503);}
}
