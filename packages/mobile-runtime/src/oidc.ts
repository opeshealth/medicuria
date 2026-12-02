// Authorization-code + PKCE sign-in for a public (no secret) mobile client, then RFC 8693 exchange for one token per service.
// Tokens are not verified here: every service verifies signature, issuer and audience itself.
// The claim checks below only stop the app from presenting a wrong or expired token as a session.
import { secureBase } from "../../offline-device-sdk/src/mobile.ts";

export type HttpLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
export type Primitives = { randomBytes(n: number): Uint8Array; sha256(data: Uint8Array): Promise<ArrayBuffer | Uint8Array> };
export type OidcConfig = { issuer: string; clientId: string; redirectUri: string };
export type Endpoints = { authorization: string; token: string };
export type Claims = { sub: string; exp: number; cell: string | null; facility: string | null; permissions: string[] };
export type OidcResult<T> = { ok: true; value: T } | { ok: false; code: string };

const b64url = (u: Uint8Array) => { let s = ""; for (const b of u) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const form = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v)).join("&");
const FORM = { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" };

export async function createPkce(p: Primitives): Promise<{ verifier: string; challenge: string; state: string }> {
 const verifier = b64url(p.randomBytes(32));
 const digest = await p.sha256(new TextEncoder().encode(verifier));
 return { verifier, challenge: b64url(digest instanceof Uint8Array ? digest : new Uint8Array(digest)), state: b64url(p.randomBytes(16)) };
}

/** Reads discovery and refuses endpoints that are not on the configured issuer's origin. */
export async function discover(http: HttpLike, issuer: string): Promise<OidcResult<Endpoints>> {
 const base = secureBase(issuer);
 if (!base) return { ok: false, code: "issuer_not_secure" };
 try {
  const r = await http(base + "/.well-known/openid-configuration", { method: "GET", headers: { Accept: "application/json" } });
  if (!r.ok) return { ok: false, code: "issuer_unavailable" };
  const d = await r.json() as { issuer?: unknown; authorization_endpoint?: unknown; token_endpoint?: unknown };
  if (d.issuer !== issuer || typeof d.authorization_endpoint !== "string" || typeof d.token_endpoint !== "string") return { ok: false, code: "issuer_mismatch" };
  const origin = new URL(base).origin;
  if (new URL(d.authorization_endpoint).origin !== origin || new URL(d.token_endpoint).origin !== origin) return { ok: false, code: "issuer_mismatch" };
  return { ok: true, value: { authorization: d.authorization_endpoint, token: d.token_endpoint } };
 } catch { return { ok: false, code: "issuer_unavailable" }; }
}

export function authorizeUrl(c: OidcConfig, e: Endpoints, p: { challenge: string; state: string }): string {
 return e.authorization + "?" + form({ response_type: "code", client_id: c.clientId, redirect_uri: c.redirectUri, scope: "openid", code_challenge: p.challenge, code_challenge_method: "S256", state: p.state });
}

/** The redirect must be our exact redirect URI and carry the state we generated. */
export function parseCallback(url: string, redirectUri: string, state: string): OidcResult<string> {
 const at = url.indexOf("?");
 if (at < 0 || url.slice(0, at) !== redirectUri) return { ok: false, code: "callback_invalid" };
 const q = new URLSearchParams((url.slice(at + 1).split("#")[0]) ?? "");
 if (q.get("state") !== state) return { ok: false, code: "state_mismatch" };
 if (q.get("error")) return { ok: false, code: "signin_refused" };
 const code = q.get("code");
 return code ? { ok: true, value: code } : { ok: false, code: "callback_invalid" };
}

async function postToken(http: HttpLike, endpoint: string, body: Record<string, string>): Promise<OidcResult<string>> {
 try {
  const r = await http(endpoint, { method: "POST", headers: FORM, body: form(body) });
  const j = await r.json().catch(() => null) as { access_token?: unknown; error?: unknown } | null;
  if (!r.ok || typeof j?.access_token !== "string") return { ok: false, code: typeof j?.error === "string" ? j.error : "token_unavailable" };
  return { ok: true, value: j.access_token };
 } catch { return { ok: false, code: "token_unavailable" }; }
}
export const redeemCode = (http: HttpLike, e: Endpoints, c: OidcConfig, code: string, verifier: string) =>
 postToken(http, e.token, { grant_type: "authorization_code", client_id: c.clientId, redirect_uri: c.redirectUri, code, code_verifier: verifier });
export const exchangeFor = (http: HttpLike, e: Endpoints, c: OidcConfig, sessionToken: string, audience: string) =>
 postToken(http, e.token, { grant_type: "urn:ietf:params:oauth:grant-type:token-exchange", client_id: c.clientId, subject_token: sessionToken, subject_token_type: "urn:ietf:params:oauth:token-type:access_token", audience });

export function readClaims(token: string, issuer: string, audience: string, now: number): OidcResult<Claims> {
 try {
  const part = token.split(".")[1];
  if (!part) return { ok: false, code: "token_malformed" };
  const c = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), x => x.charCodeAt(0)))) as Record<string, unknown>;
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (c.iss !== issuer || !aud.includes(audience)) return { ok: false, code: "token_wrong_audience" };
  if (typeof c.sub !== "string" || typeof c.exp !== "number" || c.exp * 1000 <= now) return { ok: false, code: "token_expired" };
  const text = (v: unknown) => typeof v === "string" ? v : null;
  return { ok: true, value: { sub: c.sub, exp: c.exp * 1000, cell: text(c.medicuria_cell), facility: text(c.medicuria_facility), permissions: Array.isArray(c.medicuria_permissions) ? c.medicuria_permissions.filter((x): x is string => typeof x === "string") : [] } };
 } catch { return { ok: false, code: "token_malformed" }; }
}
