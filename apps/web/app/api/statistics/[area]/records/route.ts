import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE} from "../../../../../lib/operations-auth";
import {serviceBearer} from "../../../../../lib/service-token";
import {statOrigin,statPassThrough,statServiceName} from "../../../../../lib/statistics/proxy-policy.mjs";
import {isRecordsArea,recordsQuery,recordsUpstream} from "../../../../../lib/statistics/records.mjs";

/**
 * Same-origin, read-only proxy of the "patient records behind a figure" screen of the hospital statistician. Clinical areas only.
 * The staff session is exchanged for the token of the clinical service, which alone decides whether the person may see patient details,
 * keeps the read inside the person's facility and records it with the reason. A reason is required here before anything is asked.
 * Rows pass through to the browser and nowhere else: this route keeps nothing and writes nothing about them. Answers are never cached.
 */
type Context={params:Promise<{area:string}>};
function fail(error:string,status:number){
 return NextResponse.json({error,details:[]},{status,headers:{"Cache-Control":"no-store"}});
}
/** Reads a body in pieces and stops as soon as it passes the limit: null means too large, so an oversized answer is never held in memory. */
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
 * Reads the patient records behind a figure, only for the areas that offer them. An unknown area or filter is refused before any service is asked.
 */
export async function GET(request:NextRequest,context:Context){
 const area=(await context.params).area;
 const service=statServiceName(area);
 if(!isRecordsArea(area)||!service)return fail(service?"records_not_available":"unknown_area",404);
 const query=recordsQuery(request.nextUrl.searchParams);
 if(!query.ok)return fail(query.error,400);
 const origin=statOrigin(area,process.env);
 if(!origin)return fail("statistics_not_configured",503);
 const endpoint=recordsUpstream(area,query.query,origin);
 if(!endpoint)return fail("records_not_available",404);
 const exchange=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,service);
 if(!exchange.ok)return fail(exchange.error,exchange.status);
 const access=exchange.token;
 if(!access||access.length<80||access.length>16000)return fail("identity_denied",401);
 try{
  const upstream=await fetch(endpoint,{method:"GET",headers:{"Accept":"application/json","Authorization":"Bearer "+access},
   cache:"no-store",redirect:"error",signal:AbortSignal.timeout(20000)});
  if(!statPassThrough(upstream.status))return fail("statistics_unavailable",503);
  const raw=await boundedText(upstream.body,2*1024*1024);
  if(raw===null)return fail("statistics_unavailable",503);
  let data;
  try{data=JSON.parse(raw);}catch{return fail("statistics_unavailable",503);}
  return NextResponse.json(data,{status:upstream.status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return fail("statistics_unavailable",503);}
}
