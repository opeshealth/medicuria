/**
 * A staff page was opened while the sign-in of this browser rests (lib/app-shell/resting-session.mjs). With the issuer's yes the person goes on to that
 * page; otherwise to the sign-in page, which says that the sign-in ended. It changes no record and never says why.
 */
import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE,opsConfig,opsCookieOptions,opsRandom,opsRequestOrigin} from "../../../../../lib/operations-auth";
import {secondsLeft} from "../../../../../lib/session-renewal.mjs";
import {clearResting,keepResting,restSeconds,resumeTarget} from "../../../../../lib/app-shell/resting-session.mjs";
import {resumeSession} from "../../../../../lib/app-shell/resume-session";

export const dynamic="force-dynamic";
const go=(to:string)=>{const response=NextResponse.redirect(to,303);response.headers.set("Cache-Control","no-store, private");return response;};

export async function GET(request:NextRequest){
 let base:string,config;
 try{config=opsConfig();base=opsRequestOrigin(request,config);}catch{return NextResponse.json({error:"operations_identity_unavailable"},{status:503});}
 const to=resumeTarget(request.nextUrl.searchParams.get("to"))??"/workforce";
 const found=await resumeSession(request,config).catch(()=>({state:"waiting" as const}));
 if(found.state!=="renewed"){
  const response=go(base+"/login?ended=1");
  if(found.state==="ended"){clearResting(response,opsCookieOptions);response.cookies.set(OPS_COOKIE.csrf,"",opsCookieOptions({sameSite:"strict",httpOnly:false,maxAge:0}));}
  return response;
 }
 const response=go(base+to);
 response.cookies.set(OPS_COOKIE.token,found.token,opsCookieOptions({sameSite:"strict",maxAge:Math.max(1,secondsLeft(found.claims))}));
 response.cookies.set(OPS_COOKIE.csrf,request.cookies.get(OPS_COOKIE.csrf)?.value||opsRandom(),opsCookieOptions({sameSite:"strict",httpOnly:false,maxAge:restSeconds(found.claims)}));
 keepResting(response,found.token,found.claims,opsCookieOptions);
 return response;
}
