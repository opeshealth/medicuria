import {NextRequest,NextResponse} from "next/server";
import {serviceBearer} from "../../../../lib/service-token";
import {OPS_COOKIE} from "../../../../lib/operations-auth";
import {speedAlarm} from "../../../../lib/speed-alarm.mjs";

/**
 * Speed alarm report for administrators (M40): p50/p95/p99 per route template and overall, last 5 and 60 minutes, from this web process.
 * The permission check is on the server: the caller's session is exchanged for a reliability token and reliability-core's own
 * facility-settings read (permission m40 health read) must succeed. That same answer carries the facility's speed_alarm_* settings,
 * which the alarm then uses. Route templates hold no identifiers, so no patient data is returned.
 */
function send(error:string,status:number){return NextResponse.json({error,details:[]},{status,headers:{"Cache-Control":"no-store"}});}
/** The reliability service must first accept the caller's token; only then is the report of this web process given. */
export async function GET(request:NextRequest){
 const raw=process.env.MEDICURIA_RELIABILITY_API_ORIGIN;
 let origin:string;
 try{const u=new URL(raw??"");if(u.protocol!=="https:"||u.username||u.password)throw Error();origin=u.origin;}catch{return send("reliability_not_configured",503);}
 const exchange=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"reliability");
 if(!exchange.ok)return send(exchange.error,exchange.status);
 let settings:unknown;
 try{
  const r=await fetch(new URL("/api/v1/reliability/facility-settings",origin),{headers:{Authorization:"Bearer "+exchange.token,Accept:"application/json"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(5000)});
  if(r.status===401||r.status===403)return send("permission_denied",r.status);
  if(r.status!==200)return send("reliability_unavailable",503);
  settings=((await r.json()) as {settings?:unknown}).settings;
 }catch{return send("reliability_unavailable",503);}
 const alarm=speedAlarm();
 if(!alarm)return send("speed_alarm_off",503);
 alarm.applySettings(settings);
 return NextResponse.json(alarm.report(),{headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
}
