import {operationsSignInError} from "../../../../../lib/auth-navigation-error.mjs";
import {NextRequest,NextResponse} from "next/server";
import {OPS_COOKIE,opsCallback,opsConfig,opsCookieDefaults,
 opsDiscovery,opsEqual,opsRandom} from "../../../../../lib/operations-auth";
import {demoLoginEnabled,demoRole} from "../../../../../lib/demo-login.mjs";
import {patientCookieName} from "../../../../../lib/m18/patient-policy";
import {serviceBearer} from "../../../../../lib/service-token";
import {CHECKIN_RETURN_COOKIE,checkInPath} from "../../../../../lib/check-in/return.mjs";

const FLOW_COOKIES=[OPS_COOKIE.state,OPS_COOKIE.verifier,OPS_COOKIE.demoRole];

export async function GET(request:NextRequest){
 const state=request.nextUrl.searchParams.get("state")||"";
 const code=request.nextUrl.searchParams.get("code")||"";
 const stored=request.cookies.get(OPS_COOKIE.state)?.value||"";
 const verifier=request.cookies.get(OPS_COOKIE.verifier)?.value||"";
 try{
  const config=opsConfig();
  if(!state||!stored||!opsEqual(state,stored)||!code||code.length>4096||
    !/^[A-Za-z0-9_~-]{40,128}$/.test(verifier))
   return operationsSignInError(request,400,"invalid_oauth_callback",FLOW_COOKIES);
  const discovery=await opsDiscovery(config);
  const params=new URLSearchParams({
   grant_type:"authorization_code",client_id:config.clientId,code,
   redirect_uri:opsCallback(config),code_verifier:verifier
  });
  if(config.clientSecret)params.set("client_secret",config.clientSecret);
  const exchange=await fetch(discovery.token_endpoint,{
   method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},
   body:params.toString(),cache:"no-store",signal:AbortSignal.timeout(8000)
  });
  if(!exchange.ok)return operationsSignInError(request,401,"oauth_exchange_rejected",FLOW_COOKIES);
  const result=await exchange.json() as Record<string,unknown>;
  if(result.token_type!=="Bearer"||typeof result.access_token!=="string"||
     result.access_token.length>16000||result.access_token.length<80 ||
     !Number.isFinite(Number(result.expires_in))||Number(result.expires_in)<60)
   return operationsSignInError(request,401,"invalid_oidc_response",FLOW_COOKIES);
  const maxAge=Math.min(Math.floor(Number(result.expires_in)),900);
  // The demo role only chooses the landing page and session kind; grants still come from the issuer for whoever actually signed in.
  const demo=demoLoginEnabled(process.env)?demoRole(request.cookies.get(OPS_COOKIE.demoRole)?.value):null;
  // A scanned consultation-point check-in resumes after sign-in; only the point token is remembered.
  const back=checkInPath(request.cookies.get(CHECKIN_RETURN_COOKIE)?.value);
  const clear=(target:NextResponse)=>{
   target.cookies.set(CHECKIN_RETURN_COOKIE,"",{...opsCookieDefaults,maxAge:0});
   for(const name of FLOW_COOKIES)
    target.cookies.set(name,"",{...opsCookieDefaults,maxAge:0});
   return target;
  };
  const redirectTo=(path:string)=>new NextResponse(null,{status:303,headers:{Location:path}});
  const sessionSameSite=demo?"none" as const:"strict" as const;
  if(demo?.portal){
   // A patient gets only a portal-audience token and no staff session cookies.
   const cookieName=patientCookieName(),portal=await serviceBearer(result.access_token,"portal");
   if(!cookieName||!portal.ok)return clear(redirectTo("/login?error=demo"));
   const landing=clear(redirectTo(back??demo.home));
   landing.cookies.set(cookieName,portal.token,{...opsCookieDefaults,maxAge});
   return landing;
  }
  const response=clear(redirectTo(back??demo?.home??"/workforce"));
  response.cookies.set(OPS_COOKIE.token,result.access_token,{
   ...opsCookieDefaults,sameSite:sessionSameSite,maxAge
  });
  response.cookies.set(OPS_COOKIE.csrf,opsRandom(),{
   path:"/",secure:true,sameSite:sessionSameSite,httpOnly:false,maxAge
  });
  return response;
 }catch{return operationsSignInError(request,503,"operations_identity_unavailable",FLOW_COOKIES);}
}
