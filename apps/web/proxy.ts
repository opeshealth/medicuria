import {NextResponse, type NextRequest} from "next/server";
import {canonicalRedirect} from "./lib/app-shell/workforce-routes.mjs";
import {publicPageRedirect} from "./lib/app-shell/public-page-routes.mjs";
import {queryLanguage, LANGUAGE_HEADER} from "./lib/app-shell/display-language";
import {OPS_COOKIE,opsConfig} from "./lib/operations-auth";
import {fetchIssuerJwks} from "./lib/verified-oidc-session.mjs";
import {verifiedClaims} from "./lib/app-shell/verified-claims.mjs";
import {isRemovedRoute} from "./lib/app-shell/drawn-scope.mjs";

// Staff pages and forms. A layout redirect still streams the page body, so a visitor without a verified session is stopped here, before anything is rendered.
const STAFF_PAGES=/^[/](workforce|platform|documents|hospital-documents|ui)([/]|$)/;
async function signedOut(request:NextRequest){
  let config:ReturnType<typeof opsConfig>;
  try{config=opsConfig();}catch{return false;/* no operations identity here: the P03 sign-in and the services decide */}
  if(!config.clientSecret)return false;
  const token=request.cookies.get(OPS_COOKIE.token)?.value;
  if(!token)return true;
  try{return !verifiedClaims(token,{issuer:config.issuer,audience:config.clientId,jwks:await fetchIssuerJwks(config.issuer)});}
  catch{return true;}
}

// Layouts cannot read search parameters. Forward explicit display choices to the root
// on these existing bilingual entry pages, without persisting a prefetch or changing a session.
export async function proxy(request: NextRequest) {
  if(request.method==="GET"||request.method==="HEAD"){
    const destination=canonicalRedirect(request.nextUrl.pathname,request.nextUrl.searchParams)??publicPageRedirect(request.nextUrl.pathname,request.nextUrl.searchParams);
    if(destination){const response=NextResponse.redirect(new URL(destination,request.url),307);response.headers.set("Cache-Control","private, no-store");return response;}
  }
  if(STAFF_PAGES.test(request.nextUrl.pathname)&&await signedOut(request)){
    const to=request.nextUrl.pathname.startsWith("/portal/")?"/portal/patient":"/login";
    const response=new NextResponse(null,{status:307,headers:{Location:new URL(to,request.url).toString(),"Cache-Control":"private, no-store"}});
    return response;
  }
  // Screens the owner has not drawn are deleted (13 and 14 December 2026): their addresses answer "not found".
  if(isRemovedRoute(request.nextUrl.pathname))return NextResponse.rewrite(new URL("/workforce/not-drawn-screen-removed",request.url),{status:404,headers:{"Cache-Control":"private, no-store"}});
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
