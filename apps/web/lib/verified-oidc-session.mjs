import { SYNTHETIC_ISSUER, demoLoginEnabled } from "./demo-login.mjs";
import { syntheticJwks } from "./synthetic-oidc";

const jwksCache = new Map();

export async function fetchIssuerJwks(issuer) {
  const clean = String(issuer || "").replace(/\/$/, "");
  if (demoLoginEnabled(process.env) && clean === SYNTHETIC_ISSUER) {
    return syntheticJwks();
  }
  const cached = jwksCache.get(clean);
  if (cached && cached.expiresAt > Date.now()) return cached.jwks;
  const discRes = await fetch(`${clean}/.well-known/openid-configuration`, {
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!discRes.ok) throw new Error("jwks_discovery_failed");
  const disc = await discRes.json();
  if (!disc.jwks_uri) throw new Error("jwks_uri_missing");
  const jwksRes = await fetch(disc.jwks_uri, {
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!jwksRes.ok) throw new Error("jwks_fetch_failed");
  const jwks = await jwksRes.json();
  jwksCache.set(clean, { jwks, expiresAt: Date.now() + 300_000 });
  return jwks;
}
