import {NextRequest,NextResponse} from "next/server";
import {serviceBearer} from "../../../../lib/service-token";
import {OPS_COOKIE,opsConfig} from "../../../../lib/operations-auth";

/**
 * "Waiting for you" (contracts/openapi/medicuria-director-governance-v1.yaml, GET /approvals-inbox): proxy only. It exchanges the session
 * for an operations token and, when it can, an HR token, which goes along as X-Medicuria-Hr-Token so HR items are read with the viewer's
 * own HR permissions. Without an HR token the service lists HR as not read. No filtering or business rule here.
 */
export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"};
const send=(body:unknown,status:number)=>NextResponse.json(body,{status,headers});

/** Reads what waits for the viewer. A missing staff-service token does not stop the rest of the list. */
export async function GET(request:NextRequest){
 let config;
 try{config=opsConfig();}catch{return send({error:"operations_not_configured"},503);}
 const session=request.cookies.get(OPS_COOKIE.token)?.value;
 const ops=await serviceBearer(session,"operations");
 if(!ops.ok)return send({error:ops.error},ops.status);
 if(!ops.token||ops.token.length>16000||ops.token.length<80)return send({error:"sign_in_required"},401);
 const h:Record<string,string>={Authorization:"Bearer "+ops.token,Accept:"application/json"};
 try{
  const hr=await serviceBearer(session,"hr");
  if(hr.ok&&hr.token&&hr.token.length>=80&&hr.token.length<=16000)h["X-Medicuria-Hr-Token"]=hr.token;
 }catch{/* HR not configured here: the service names it in unavailable */}
 try{
  const res=await fetch(new URL("/api/v1/operations/governance/approvals-inbox",config.apiOrigin),{headers:h,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
  const text=await res.text();
  if(text.length>2_000_000)return send({error:"operations_unavailable"},502);
  let body:unknown;try{body=JSON.parse(text);}catch{return send({error:"operations_unavailable"},502);}
  return send(body,res.status);
 }catch{return send({error:"operations_unavailable"},502);}
}
