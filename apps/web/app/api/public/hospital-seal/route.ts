import {readPublicIdentity} from "../../../../lib/patient-portal/read-public-identity";
import {sealMark} from "../../../../lib/patient-portal/seal-address";

/**
 * The hospital's own seal as a picture (no sign-in), for the sign-in page. The same public seal as /api/public/hospital-identity
 * (contract: contracts/openapi/medicuria-m29-public-hospital-identity-v1.yaml, sealBase64); nothing else of the profile. Nothing of the visitor is
 * passed on: v only says which picture the page expects, so that the browser keeps the right one. 404 while the hospital has no seal.
 */
export const runtime="nodejs";
export const dynamic="force-dynamic";

export async function GET(request:Request):Promise<Response>{
 const {identity}=await readPublicIdentity(),mark=sealMark(identity);
 if(!mark||!identity.sealBase64)return new Response(null,{status:404,headers:{"Cache-Control":"no-store"}});
 const expected=new URL(request.url).searchParams.get("v")===mark;
 return new Response(Buffer.from(identity.sealBase64,"base64"),{headers:{"Content-Type":"image/png","X-Content-Type-Options":"nosniff",
  "Cache-Control":expected?"public, max-age=31536000, immutable":"no-store"}});
}
