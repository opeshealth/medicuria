/**
 * Check of a billing document by its number and signature (the QR code on the paper). It asks the billing part of the operations service and changes
 * nothing. A signed-in person's token is sent along when there is one; without a session a document number is needed.
 */
import {NextRequest,NextResponse} from "next/server";
import {operationsSegmentAuthorized} from "../../../../../lib/issue71-module-gate.mjs";
import {OPS_COOKIE,opsConfig} from "../../../../../lib/operations-auth";
import {serviceBearer} from "../../../../../lib/service-token";
import {syntheticInProcessEnabled} from "../../../../../lib/synthetic-preview/oidc.mjs";

const DOC_RE=/^[A-Za-z0-9._-]{1,64}$/;
const SIG_RE=/^[A-Za-z0-9]{4,64}$/;

/** Public & staff endpoint for verifying official M19 document numbers and QR cryptographic signatures. */
export async function GET(request:NextRequest){
 if(!operationsSegmentAuthorized("M19",process.env)){
  return NextResponse.json({error:"module_not_authorized"},{status:503,headers:{"Cache-Control":"no-store"}});
 }
 let config;
 try{
  config=opsConfig();
 }catch{
  return NextResponse.json({error:"verify_unavailable"},{status:503,headers:{"Cache-Control":"no-store"}});
 }
 const rawDoc=(request.nextUrl.searchParams.get("doc")??"").trim();
 const rawSig=(request.nextUrl.searchParams.get("sig")??"").trim();
 if(rawDoc&&!DOC_RE.test(rawDoc)){
  return NextResponse.json({error:"invalid_document_number"},{status:400,headers:{"Cache-Control":"no-store"}});
 }
 if(rawSig&&!SIG_RE.test(rawSig)){
  return NextResponse.json({error:"invalid_signature"},{status:400,headers:{"Cache-Control":"no-store"}});
 }
 const url=new URL("/api/v1/operations/M19/billing/verify",config.apiOrigin);
 if(rawDoc)url.searchParams.set("doc",rawDoc);
 if(rawSig)url.searchParams.set("sig",rawSig);

 const headers:Record<string,string>={Accept:"application/json"};
 const sessionToken=request.cookies.get(OPS_COOKIE.token)?.value;
 if(sessionToken){
  const exchanged=await serviceBearer(sessionToken,"operations");
  if(exchanged.ok){
   headers.Authorization=`Bearer ${exchanged.token}`;
  }
 }else if(!syntheticInProcessEnabled(process.env)&&!rawDoc){
  return NextResponse.json({error:"identity_denied"},{status:401,headers:{"Cache-Control":"no-store"}});
 }

 try{
  const upstream=await fetch(url,{headers,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
  if(![200,400,401,403,404,422,503].includes(upstream.status)){
   return NextResponse.json({error:"verify_unavailable"},{status:503,headers:{"Cache-Control":"no-store"}});
  }
  // The operations service answers this check only to a signed-in person, with an empty 401: said as such, not as a fault of the service.
  if(upstream.status===401)return NextResponse.json({error:"sign_in_required"},{status:401,headers:{"Cache-Control":"no-store"}});
  const data=await upstream.json();
  return NextResponse.json(data,{status:upstream.status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 }catch{
  return NextResponse.json({error:"verify_unavailable"},{status:503,headers:{"Cache-Control":"no-store"}});
 }
}
