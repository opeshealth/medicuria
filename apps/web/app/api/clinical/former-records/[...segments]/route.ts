/**
 * Web door to the records of the hospital's former system (clinical-core, contracts/openapi/medicuria-clinical-former-records-v1.json). Reading only: how many
 * records of each kind a patient has, one page of one kind, and the laboratory's register. The access token stays in the server-side cookie; the clinical
 * service checks the right, the patient's care relation and consent, and writes each reading to the audit.
 */
import {NextRequest,NextResponse} from "next/server";
import {serviceBearer} from "../../../../../lib/service-token";
import {ASK_HEADER} from "../../../../../lib/restricted-records/record-reason.mjs";
import {OPS_COOKIE,opsConfig} from "../../../../../lib/operations-auth";
import {upstream} from "../../../../../lib/former-records/patient-route";
function fail(error:string,status:number){return NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});}
function origin(){
 const value=process.env.MEDICURIA_CLINICAL_API_ORIGIN;
 if(!value)throw Error("missing_origin");
 const parsed=new URL(value);
 if(parsed.protocol!=="https:"||parsed.username||parsed.password||parsed.search||parsed.hash||parsed.pathname!=="/")throw Error("invalid_origin");
 return parsed.origin;
}
export async function GET(request:NextRequest,context:{params:Promise<{segments:string[]}>}){
 let source;
 try{opsConfig();source=origin();}catch{return fail("cell_not_integrated",503);}
 const path=upstream((await context.params).segments,request.nextUrl.searchParams);
 if(!path)return fail("route_denied",404);
 const exchange=await serviceBearer(request.cookies.get(OPS_COOKIE.token)?.value,"clinical");
 if(!exchange.ok)return fail(exchange.error,exchange.status);
 const access=exchange.token;
 if(!access||access.length<80||access.length>16000)return fail("identity_denied",401);
 try{
  // The laboratory's register lists many patients and is never answered with the question; a patient's own records are (record-reason.mjs).
  const res=await fetch(new URL(path,source),{headers:{"Accept":"application/json","Authorization":"Bearer "+access,...ASK_HEADER},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000)});
  if(![200,400,401,403,404,409,503].includes(res.status))return fail("service_unavailable",503);
  const raw=await res.text();
  if(raw.length>1048576)return fail("response_too_large",503);
  let value;
  try{value=JSON.parse(raw);}catch{return fail("service_protocol_error",503);}
  return NextResponse.json(value,{status:res.status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return fail("service_unavailable",503);}
}
