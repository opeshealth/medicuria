import {NextResponse} from "next/server";
import {NONE,publicIdentity} from "../../../../lib/patient-portal/public-identity";

/**
 * Public hospital identity (no sign-in) for the letterhead of public blank forms. Proxies operations-core
 * GET /api/v1/operations/public/hospital-identity (contract: contracts/openapi/medicuria-m29-public-hospital-identity-v1.yaml).
 * No cookie, header or query of the visitor is forwarded; the facility is chosen by the server. Only the public fields are passed on.
 * Cached for 5 minutes. When the service is not reachable or not configured, the answer is configured:false and nothing is invented.
 */
export const runtime="nodejs";
export const revalidate=300;


export async function GET():Promise<Response>{
 const headers={"Cache-Control":"public, max-age=300"};
 const raw=process.env.MEDICURIA_OPS_API_ORIGIN;
 if(!raw)return NextResponse.json(NONE,{headers});
 try{
  const url=new URL("/api/v1/operations/public/hospital-identity",new URL(raw).origin);
  const r=await fetch(url,{redirect:"error",headers:{Accept:"application/json"},signal:AbortSignal.timeout(5000),next:{revalidate:300}});
  if(!r.ok)return NextResponse.json(NONE,{headers:{"Cache-Control":"no-store"}});
  return NextResponse.json(publicIdentity(await r.json()),{headers});
 }catch{return NextResponse.json(NONE,{headers:{"Cache-Control":"no-store"}});}
}
