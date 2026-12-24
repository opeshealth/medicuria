// The page staff see while a release restarts the web app: plain words in English and French, and the page reloads by itself (updating.html).
// Without it the edge answered an empty 502 and the browser showed its own "This page isn't working". Only a page a person opens gets it;
// scripts, pictures and API calls keep the plain 502 their callers already understand.
import { createHash } from "node:crypto";
import fs from "node:fs";

const body = fs.readFileSync(new URL("./updating.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const style = createHash("sha256").update(/<style>([\s\S]*?)<\/style>/.exec(body)[1]).digest("base64");

/** Answers a page visit with the updating page; false when the request is not one, and then nothing was written. */
export function writeUpdatingPage(request, response) {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  const mode = request.headers["sec-fetch-mode"];
  if (mode !== undefined && mode !== "navigate") return false;
  if (!/(^|,)\s*text\/html\s*(;|,|$)/i.test(request.headers.accept || "")) return false;
  if (/^\/api(\/|$)/.test((request.url || "").split("?")[0])) return false;
  response.writeHead(503, {
    "Content-Type": "text/html; charset=utf-8",
    "Retry-After": "10",
    "Cache-Control": "no-store, private",
    "Content-Security-Policy": `default-src 'none'; style-src 'sha256-${style}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Vary": "Accept, Sec-Fetch-Mode",
  });
  response.end(request.method === "HEAD" ? undefined : body);
  return true;
}
