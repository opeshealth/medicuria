import {NextResponse, type NextRequest} from "next/server";
import {canonicalRedirect} from "./lib/app-shell/workforce-routes.mjs";
import {queryLanguage, LANGUAGE_HEADER} from "./lib/app-shell/display-language";

// Layouts cannot read search parameters. Forward explicit display choices to the root
// on these existing bilingual entry pages, without persisting a prefetch or changing a session.
export function proxy(request: NextRequest) {
  if(request.method==="GET"||request.method==="HEAD"){
    const destination=canonicalRedirect(request.nextUrl.pathname,request.nextUrl.searchParams);
    if(destination){const response=NextResponse.redirect(new URL(destination,request.url),307);response.headers.set("Cache-Control","private, no-store");return response;}
  }
  const language = queryLanguage(request.nextUrl.searchParams);
  if (!language) return NextResponse.next();
  const headers = new Headers(request.headers);
  headers.set(LANGUAGE_HEADER, language);
  return NextResponse.next({request: {headers}});
}

export const config = {
  matcher: [
    "/workforce/:path*",
    "/portal/patient/:path*",
    {source: "/login", has: [{type: "query", key: "lang"}]},
    {source: "/portal/:path*", has: [{type: "query", key: "lang"}]}
  ]
};
