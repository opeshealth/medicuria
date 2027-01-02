import {NextResponse, type NextRequest} from "next/server";
import {canonicalRedirect} from "./lib/app-shell/workforce-routes.mjs";
import {publicPageRedirect} from "./lib/app-shell/public-page-routes.mjs";
import {queryLanguage, LANGUAGE_HEADER} from "./lib/app-shell/display-language";
import {OPS_COOKIE,opsConfig} from "./lib/operations-auth";
import {fetchIssuerJwks} from "./lib/verified-oidc-session.mjs";
import {verifiedClaims} from "./lib/app-shell/verified-claims.mjs";
import {sessionRefused} from "./lib/session-renewal.mjs";
import {modulesOff,switchedOffModule} from "./lib/modules-off.mjs";
import {LAST_PERSON_COOKIE,RETURN_PAGE_COOKIE,RETURN_PAGE_SECONDS,returnAddress} from "./lib/app-shell/return-page.mjs";
import {RESUME_ROUTE} from "./lib/app-shell/resting-session.mjs";
import {LOCKED_MARKER} from "./components/app-shell/screen-lock.mjs";

// Staff pages and forms. A layout redirect still streams the page body, so a visitor without a verified session is stopped here, before anything is rendered.
const STAFF_PAGES=/^[/](workforce|platform|documents|hospital-documents|ui)([/]|$)/;
// Issuer keys, kept for a few minutes per issuer. Without this every staff page paid two serial HTTPS calls (discovery, then JWKS) to the
// issuer before rendering. Only a successful load is kept; a token that fails against kept keys is checked once more against fresh keys,
// so a key rotation is picked up at once and a revoked key stops working within the keep time.
const JWKS_KEEP_MS=300_000;
const jwksKept=new Map<string,{keys:unknown,at:number}>();
async function issuerJwks(issuer:string,fresh:boolean){
  const kept=jwksKept.get(issuer);
  if(!fresh&&kept&&Date.now()-kept.at<JWKS_KEEP_MS)return {keys:kept.keys,cached:true};
  const keys=await fetchIssuerJwks(issuer);
  jwksKept.set(issuer,{keys,at:Date.now()});
  return {keys,cached:false};
}
function verifiedWith(token:string,issuer:string,audience:string,jwks:unknown){
  try{return Boolean(verifiedClaims(token,{issuer,audience,jwks}));}catch{return false;}
}
async function signedOut(request:NextRequest){
  let config:ReturnType<typeof opsConfig>;
  try{config=opsConfig();}catch{return false;/* no operations identity here: the P03 sign-in and the services decide */}
  // Without the web server's own secret no service can be asked for anybody, so nobody is signed in.
  if(!config.clientSecret)return true;
  const token=request.cookies.get(OPS_COOKIE.token)?.value;
  if(!token)return true;
  try{
    const first=await issuerJwks(config.issuer,false);
    if(verifiedWith(token,config.issuer,config.clientId,first.keys))return await sessionRefused(token);
    if(!first.cached)return true;
    return !verifiedWith(token,config.issuer,config.clientId,(await issuerJwks(config.issuer,true)).keys)||await sessionRefused(token);
  }catch{return true;}
}

// Layouts cannot read search parameters. Forward explicit display choices to the root
// on these existing bilingual entry pages, without persisting a prefetch or changing a session.
export async function proxy(request: NextRequest) {
  if(request.method==="GET"||request.method==="HEAD"){
    const destination=canonicalRedirect(request.nextUrl.pathname,request.nextUrl.searchParams)??publicPageRedirect(request.nextUrl.pathname,request.nextUrl.searchParams);
    if(destination){const response=NextResponse.redirect(new URL(destination,request.url),307);response.headers.set("Cache-Control","private, no-store");return response;}
  }
  if(STAFF_PAGES.test(request.nextUrl.pathname)&&await signedOut(request)){
    // The screen is locked: the session token is held for the lock address only, so this is not a sign-out. The address stays and only the lock
    // page is rendered, never the page behind it. The marker grants nothing: without a held session the lock page goes to the sign-in page.
    if(!request.nextUrl.pathname.startsWith("/portal/")&&request.cookies.get(LOCKED_MARKER)?.value==="1"){
      const response=NextResponse.rewrite(new URL("/locked",request.url));
      response.headers.set("Cache-Control","private, no-store");
      return response;
    }
    // No short token but still the form token: the device slept. The resume address asks the issuer and comes back here, or goes to the sign-in page.
    // Not for a page fetched ahead: only a person who opens a page goes on.
    if(request.method==="GET"&&!request.nextUrl.pathname.startsWith("/portal/")&&!request.cookies.get(OPS_COOKIE.token)?.value&&request.cookies.get(OPS_COOKIE.csrf)?.value
      &&request.headers.get("sec-purpose")===null&&request.headers.get("next-router-prefetch")===null){
      const resume=new URL(RESUME_ROUTE,request.url);
      resume.searchParams.set("to",request.nextUrl.pathname+request.nextUrl.search);
      return new NextResponse(null,{status:307,headers:{Location:resume.toString(),"Cache-Control":"private, no-store"}});
    }
    const to=request.nextUrl.pathname.startsWith("/portal/")?"/portal/patient":"/login";
    // A sign-in of this browser ran out (it was not a sign-out): the sign-in page says so, and the same person returns to this address.
    const back=to==="/login"&&request.cookies.get(LAST_PERSON_COOKIE)?.value?returnAddress(request.nextUrl.pathname,request.nextUrl.searchParams):null;
    const response=new NextResponse(null,{status:307,headers:{Location:new URL(back?to+"?ended=1":to,request.url).toString(),"Cache-Control":"private, no-store"}});
    if(back&&request.headers.get("sec-purpose")===null)response.cookies.set(RETURN_PAGE_COOKIE,back,{secure:true,httpOnly:true,path:"/",sameSite:"lax",maxAge:RETURN_PAGE_SECONDS});
    return response;
  }
  // A page of a module the hospital switched off is not opened: the person reads that on their own work. The list comes from memory.
  if((request.method==="GET"||request.method==="HEAD")&&STAFF_PAGES.test(request.nextUrl.pathname)&&switchedOffModule(request.nextUrl.pathname,(await modulesOff()).off,request.nextUrl.searchParams)){
    const response=NextResponse.redirect(new URL("/workforce?refused=off",request.url),307);
    response.headers.set("Cache-Control","private, no-store");
    return response;
  }
  const language = queryLanguage(request.nextUrl.searchParams);
  if (!language) return NextResponse.next();
  const headers = new Headers(request.headers);
  headers.set(LANGUAGE_HEADER, language);
  return NextResponse.next({request: {headers}});
}

export const config = {
  matcher: [
    "/:legacy(M[0-9]{2}(?:-P[0-9]{2})?(?:-S[0-9]{2})?|G-S[0-9]{2})",
    "/ui/:path*",
    "/platform/:path*",
    "/hospital-documents/:path*",
    "/documents/:path*",
    "/portal/documents/:path*",
    "/workforce/:path*",
    "/portal/patient/:path*",
    {source: "/login", has: [{type: "query", key: "lang"}]},
    {source: "/portal/:path*", has: [{type: "query", key: "lang"}]}
  ]
};
