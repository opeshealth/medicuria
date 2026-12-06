import { SYNTHETIC_ISSUER, demoLoginEnabled } from "./demo-login.mjs";
import { opsConfig } from "./operations-auth";
import { AUDIENCE_ENV } from "./service-token-exchange.mjs";
import { verifiedClaims } from "./app-shell/verified-claims.mjs";
import { signSyntheticToken, syntheticJwks } from "./synthetic-oidc";

export type ServiceName = keyof typeof AUDIENCE_ENV;

export type ServiceBearerResult =
  | { ok: true; token: string }
  | { ok: false; status: number; error: string };

export async function serviceBearer(
  sessionToken: string | undefined,
  service: ServiceName
): Promise<ServiceBearerResult> {
  if (!sessionToken) {
    return { ok: false, status: 401, error: "missing_session" };
  }
  const audienceEnv = AUDIENCE_ENV[service];
  const audience = process.env[audienceEnv] || `medicuria-${service}`;

  if (demoLoginEnabled(process.env)) {
    const config = opsConfig();
    const claims = verifiedClaims(sessionToken, {
      issuer: SYNTHETIC_ISSUER,
      audience: config.clientId,
      jwks: syntheticJwks(),
    }) as Record<string, unknown> | null;
    if (!claims) {
      return { ok: false, status: 401, error: "invalid_session" };
    }
    const persona =
      typeof claims.medicuria_persona === "string"
        ? claims.medicuria_persona
        : typeof claims.preferred_username === "string"
          ? claims.preferred_username
          : "clinician";
    const token = signSyntheticToken(persona, audience, service);
    return { ok: true, token };
  }

  return { ok: false, status: 503, error: "service_token_not_configured" };
}
