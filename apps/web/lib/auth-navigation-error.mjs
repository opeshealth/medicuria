/**
 * The page a person sees when signing in fails: service unavailable, request declined or request expired, in both languages.
 * Used by the sign-in start and callback routes when the browser opened them as a page; scripts get a JSON answer instead.
 * The page never shows the technical reason and allows no script (strict content security policy).
 */
import {screenPath} from "../lib/app-shell/workforce-routes.mjs";
import { createHash } from "node:crypto";

const entries = new Map([
  ["/api/operations/auth/start", "/login?workspace=operations"],
  ["/api/operations/auth/demo-start", "/login"],
  ["/api/operations/auth/callback", "/login"],
  ["/api/auth/oidc/start", screenPath("G-S01")],
  ["/api/auth/oidc/callback", screenPath("G-S01")],
]);
const copy = {
  en: {
    unavailable: "Sign-in service unavailable",
    unavailableHint: "Please try again in a moment. If the problem continues, contact your hospital support team.",
    denied: "Sign-in request declined",
    deniedHint: "Return to sign-in to start a new request from this workstation.",
    expired: "Start sign-in again",
    expiredHint: "This sign-in request could not be completed. Open the sign-in page to start again.",
    back: "Return to sign-in",
  },
  fr: {
    unavailable: "Service de connexion indisponible",
    unavailableHint: "Réessayez dans un instant. Si le problème persiste, contactez l’assistance de votre établissement.",
    denied: "Demande de connexion refusée",
    deniedHint: "Revenez à la page de connexion pour recommencer depuis ce poste.",
    expired: "Recommencez la connexion",
    expiredHint: "Cette demande de connexion n’a pas abouti. Ouvrez la page de connexion pour recommencer.",
    back: "Retour à la connexion",
  },
};
const css = `*{box-sizing:border-box}html{color-scheme:light;font:20px/1.55 system-ui,sans-serif;color:#172b4d;background:#f7f5f0}body{margin:0;padding:clamp(16px,6vw,80px)}main{max-width:36rem;margin:4vh auto;padding:clamp(20px,5vw,48px);background:white;border:1px solid #dedcd5;border-radius:10px}h1{font-size:clamp(28px,5vw,40px);line-height:1.15;color:#073656}p{overflow-wrap:anywhere}a{display:inline-block;min-height:48px;padding:10px 0;color:#0b4aa2;text-underline-offset:3px}a:focus-visible{outline:3px solid #1664d4;outline-offset:4px}`;
const styleHash = createHash("sha256").update(css).digest("base64");

function language(header = "") {
  const supported = header.split(",").map((entry) => {
    const [range, weight] = entry.trim().toLowerCase().split(/\s*;\s*q=/);
    return { name: range.split("-")[0], weight: weight === undefined ? 1 : Number(weight) };
  }).filter(({ name, weight }) => (name === "en" || name === "fr") && weight > 0 && weight <= 1);
  return supported.sort((a, b) => b.weight - a.weight)[0]?.name ?? "en";
}

/** The saved display choice (LANGUAGE_PREFERENCE) comes before the browser's languages, as on the sign-in page. */
function savedLanguage(cookies = "") {
  return cookies.split(";").map(item => item.trim()).find(item => item === "synq_lang=en" || item === "synq_lang=fr")?.slice(-2);
}

function acceptsHtml(header) {
  return header.split(",").some(item => {
    const [type, ...params] = item.trim().toLowerCase().split(/\s*;\s*/);
    const quality = params.find(param => param.startsWith("q="));
    return type === "text/html" && (quality === undefined || Number(quality.slice(2)) > 0);
  });
}

/** Render only top-level HTML sign-in failures. Retry targets and page text are fixed. */
export function authNavigationError(path, requestHeaders, status) {
  if (status < 400 || status > 599) return null;
  const destination = entries.get(path);
  if (!destination || requestHeaders.get("sec-fetch-mode") !== "navigate" ||
      requestHeaders.get("sec-fetch-dest") !== "document" || !acceptsHtml(requestHeaders.get("accept") ?? "")) return null;
  const lang = savedLanguage(requestHeaders.get("cookie") ?? "") ?? language(requestHeaders.get("accept-language") ?? "");
  const labels = copy[lang];
  const message = status >= 500 || status === 429 ? "unavailable" : status === 403 ? "denied" : "expired";
  const retry = destination.startsWith("/login")
    ? destination + (destination.includes("?") ? "&amp;" : "?") + "lang=" + lang
    : destination;
  const body = `<!doctype html><html lang="${lang}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${labels[message]} · Medicuria</title><style>${css}</style></head>
<body><main><strong>Medicuria</strong><h1>${labels[message]}</h1>
<p>${labels[message + "Hint"]}</p><a href="${retry}">${labels.back}</a></main></body></html>`;
  const headers = {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Language": lang,
    "Content-Security-Policy": `default-src 'none'; style-src 'sha256-${styleHash}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    "Cache-Control": "no-store, private",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Vary": "Accept, Accept-Language, Cookie, Sec-Fetch-Dest, Sec-Fetch-Mode",
  };
  return {body, headers};
}

/** Direct Next.js deployments use the same document as the synthetic HTTPS edge.
 * expiredCookies names the one-use sign-in cookies that a failed callback must not leave behind.
 */
export function operationsSignInError(request, status, error, expiredCookies = []) {
  const page = authNavigationError(new URL(request.url).pathname, request.headers, status);
  const response = page ? new Response(page.body, {status, headers:page.headers}) : Response.json({error}, {status, headers:{"Cache-Control":"no-store, private"}});
  for (const name of expiredCookies) response.headers.append("Set-Cookie", name + "=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax");
  return response;
}
