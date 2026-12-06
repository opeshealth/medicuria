import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { SYNTHETIC_ISSUER, demoLoginEnabled } from "./demo-login.mjs";
import { issueSyntheticCode } from "./synthetic-oidc";

export const OPS_COOKIE = Object.freeze({
  token: "medicuria_ops_session",
  csrf: "medicuria_ops_csrf",
  state: "medicuria_ops_state",
  verifier: "medicuria_ops_verifier",
  demoRole: "medicuria_demo_role",
});

export interface OpsConfig {
  issuer: string;
  clientId: string;
  clientSecret: string;
  webOrigin: string;
}

export interface OpsDiscovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
}

export const opsCookieDefaults = {
  httpOnly: true,
  path: "/",
  sameSite: "none" as const,
  secure: true,
};

export function opsConfig(): OpsConfig {
  const demo = demoLoginEnabled(process.env);
  const issuer = process.env.MEDICURIA_OPS_OIDC_ISSUER || (demo ? SYNTHETIC_ISSUER : "");
  const clientId = process.env.MEDICURIA_OPS_OIDC_CLIENT_ID || (demo ? "medicuria-web-synthetic" : "");
  const clientSecret = process.env.MEDICURIA_OPS_OIDC_CLIENT_SECRET || (demo ? "synthetic-preview-secret" : "");
  const webOrigin = (process.env.MEDICURIA_WEB_ORIGIN || "http://127.0.0.1:3000").replace(/\/$/, "");
  if (!issuer || !clientId) {
    throw new Error("operations_oidc_not_configured");
  }
  return { issuer: issuer.replace(/\/$/, ""), clientId, clientSecret, webOrigin };
}

export function opsCallback(config: OpsConfig): string {
  return `${config.webOrigin}/api/operations/auth/callback`;
}

export function opsRandom(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function opsEqual(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

export function opsCheckOrigin(request: Request, config: OpsConfig): boolean {
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const candidate = origin || (referer ? new URL(referer).origin : "");
  if (!candidate) return true;
  if (candidate === config.webOrigin) return true;
  const forwardedHost = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (forwardedHost) {
    try {
      const parsed = new URL(candidate);
      if (parsed.host === forwardedHost) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function opsCheckCsrf(request: Request & { cookies?: { get(name: string): { value: string } | undefined } }): boolean {
  const header = request.headers.get("x-csrf-token") || "";
  const cookie = request.cookies?.get(OPS_COOKIE.csrf)?.value || "";
  return Boolean(header && cookie && opsEqual(header, cookie));
}

export async function opsDiscovery(config: OpsConfig): Promise<OpsDiscovery> {
  if (demoLoginEnabled(process.env) && config.issuer === SYNTHETIC_ISSUER) {
    return {
      issuer: SYNTHETIC_ISSUER,
      authorization_endpoint: "http://127.0.0.1:3000/api/operations/auth/callback",
      token_endpoint: "http://127.0.0.1:3000/api/operations/auth/synthetic-token",
      jwks_uri: "http://127.0.0.1:3000/api/operations/auth/synthetic-token",
    };
  }
  const res = await fetch(`${config.issuer}/.well-known/openid-configuration`, {
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error("oidc_discovery_failed");
  return (await res.json()) as OpsDiscovery;
}

export async function opsBeginLogin(loginHint?: string): Promise<NextResponse> {
  const config = opsConfig();
  const state = opsRandom(24);
  const verifier = opsRandom(48);
  const demo = demoLoginEnabled(process.env) && config.issuer === SYNTHETIC_ISSUER;

  if (demo) {
    const code = issueSyntheticCode(loginHint || "clinician");
    const target = `/api/operations/auth/callback?state=${encodeURIComponent(state)}&code=${encodeURIComponent(code)}`;
    const response = new NextResponse(null, {
      status: 303,
      headers: { Location: target },
    });
    response.cookies.set(OPS_COOKIE.state, state, { ...opsCookieDefaults, maxAge: 300 });
    response.cookies.set(OPS_COOKIE.verifier, verifier, { ...opsCookieDefaults, maxAge: 300 });
    return response;
  }

  const discovery = await opsDiscovery(config);
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  const url = new URL(discovery.authorization_endpoint);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", opsCallback(config));
  url.searchParams.set("scope", "openid profile");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  if (loginHint) url.searchParams.set("login_hint", loginHint);

  const response = NextResponse.redirect(url.toString(), 303);
  response.cookies.set(OPS_COOKIE.state, state, { ...opsCookieDefaults, maxAge: 300 });
  response.cookies.set(OPS_COOKIE.verifier, verifier, { ...opsCookieDefaults, maxAge: 300 });
  return response;
}
