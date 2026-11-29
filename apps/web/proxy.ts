import {NextResponse, type NextRequest} from "next/server";
import {displayLanguage, LANGUAGE_HEADER} from "./lib/app-shell/display-language";

// Layouts cannot read search parameters. Forward explicit display choices to the root
// on these existing bilingual entry pages, without persisting a prefetch or changing a session.
export function proxy(request: NextRequest) {
  const choices = request.nextUrl.searchParams.getAll("lang");
  const language = choices.length === 1 ? displayLanguage(choices[0]) : null;
  if (!language) return NextResponse.next();
  const headers = new Headers(request.headers);
  headers.set(LANGUAGE_HEADER, language);
  return NextResponse.next({request: {headers}});
}

export const config = {
  matcher: [
    {source: "/login", has: [{type: "query", key: "lang"}]},
    {source: "/portal/:path*", has: [{type: "query", key: "lang"}]}
  ]
};
