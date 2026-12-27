import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE} from "../../../../lib/operations-auth";
import {serviceBearer} from "../../../../lib/service-token";
import {censusMethod,countsPatients} from "../../../../lib/statistics/census-method.mjs";
import {isStatArea,statOrigin,statPassThrough,statQuery,statServiceName,statUpstream} from "../../../../lib/statistics/proxy-policy.mjs";

/**
 * Same-origin, read-only proxy of the hospital statistician screens. One registered area per call; the staff session is exchanged for the token of
 * the service that owns the area, and that service enforces its own "view facility aggregates" permission and facility scope.
 * A 503 from a module that is not enabled is passed on as it is, so the screen can say so.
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
/** Reads the figures of one area for a period. An unknown area or filter is refused before any service is asked. */
export async function GET(request:NextRequest,context:Context){
 const area=(await context.params).area;
 const service=statServiceName(area);
 if(!isStatArea(area)||!service)return fail("unknown_area",404);
 const query=statQuery(request.nextUrl.searchParams);
 if(!query.ok)return fail(query.error,400);
 const origin=statOrigin(area,process.env);
 if(!origin)return fail("statistics_not_configured",503);
 const endpoint=statUpstream(area,query.query,origin);
 if(!endpoint)return fail("unknown_area",404);
 const session=request.cookies.get(OPS_COOKIE.token)?.value;
 // The way patients are counted is the hospital's setting: it goes with the question and comes back with the figures.
 const [exchange,method]=await Promise.all([serviceBearer(session,service),
  countsPatients(area)?censusMethod({bearer:()=>serviceBearer(session,"analytics",true),origin:process.env.MEDICURIA_ANALYTICS_API_ORIGIN}):null]);
 if(!exchange.ok)return fail(exchange.error,exchange.status);
 const access=exchange.token;
 if(!access||access.length<80||access.length>16000)return fail("identity_denied",401);
 try{
  const upstream=await fetch(method?endpoint+"&censusMethod="+method:endpoint,{method:"GET",headers:{"Accept":"application/json","Authorization":"Bearer "+access},
   cache:"no-store",redirect:"error",signal:AbortSignal.timeout(20000)});
  if(!statPassThrough(upstream.status))return fail("statistics_unavailable",503);
  const raw=await boundedText(upstream.body,4*1024*1024);
  if(raw===null)return fail("statistics_unavailable",503);
  let data;
  try{data=JSON.parse(raw);}catch{return fail("statistics_unavailable",503);}
  if(method&&upstream.ok&&data&&typeof data==="object")data.censusMethod=method;
  return NextResponse.json(data,{status:upstream.status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return fail("statistics_unavailable",503);}
}
