/**
 * Where this app signs in and which address it calls. Set for each hospital in the build settings (EAS environment), never in code:
 *   EXPO_PUBLIC_MEDICURIA_SERVER             the hospital's own https address. Sign-in, the gateway, offline sync and the hospital's
 *                                            name and seal are all found under it.
 *   EXPO_PUBLIC_MEDICURIA_ISSUER_ALIASES     older names the hospital's sign-in service still gives itself, comma separated (optional)
 *   EXPO_PUBLIC_MEDICURIA_CLIENT_ID          the app's public client at that sign-in service
 *   EXPO_PUBLIC_MEDICURIA_GATEWAY_AUDIENCE   the mobile gateway audience the app exchanges its session for
 *   EXPO_PUBLIC_MEDICURIA_OFFLINE_AUDIENCE   the offline service audience the session is also exchanged for (optional)
 * One address can still be set on its own when it is not under the hospital's address:
 *   EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER, EXPO_PUBLIC_MEDICURIA_GATEWAY_URL, EXPO_PUBLIC_MEDICURIA_OFFLINE_API
 *   EXPO_PUBLIC_MEDICURIA_DEMO=1             job buttons on a training server only; never set for a hospital
 */
export const REDIRECT_URI = 'com.medicuria.app://oauth/callback';

type Env = Partial<Record<'server' | 'aliases' | 'issuer' | 'clientId' | 'gatewayAudience' | 'gatewayUrl' | 'demo' | 'offlineApi' | 'offlineAudience', string | undefined>>;
export type MedicuriaConfig = { server: string | null; issuer: string; aliases: readonly string[]; clientId: string; gatewayAudience: string; gatewayUrl: string; demo: boolean };

const clean = (v: string | undefined) => (v ?? '').trim().replace(/\/+$/, '');
const httpsUrl = (v: string): URL | null => {
  try { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password && !u.search && !u.hash ? u : null; } catch { return null; }
};

export function resolveConfig(e: Env): MedicuriaConfig {
  const root = httpsUrl(clean(e.server));
  const server = root && root.pathname === '/' ? root.origin : null;
  return Object.freeze({
    server,
    issuer: clean(e.issuer) || (server ? `${server}/oidc` : ''),
    aliases: Object.freeze((e.aliases ?? '').split(',').map((x) => x.trim()).filter((x) => httpsUrl(x))),
    clientId: (e.clientId ?? '').trim(),
    gatewayAudience: (e.gatewayAudience ?? '').trim(),
    gatewayUrl: clean(e.gatewayUrl) || (server ? `${server}/api/mobile/v1` : ''),
    demo: e.demo === '1',
  });
}

export function resolveOffline(e: Env): { api: string; audience: string } | null {
  const { server } = resolveConfig(e);
  const api = clean(e.offlineApi) || (server ? `${server}/api/v1/offline` : '');
  const audience = (e.offlineAudience ?? '').trim();
  return httpsUrl(api) && audience ? { api, audience } : null;
}

// Static process.env accesses only: Metro inlines EXPO_PUBLIC_* values at bundle time
// for literal member expressions; a dynamic process.env[k] lookup stays empty on device.
const ENV: Env = {
  server: process.env.EXPO_PUBLIC_MEDICURIA_SERVER,
  aliases: process.env.EXPO_PUBLIC_MEDICURIA_ISSUER_ALIASES,
  issuer: process.env.EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER,
  clientId: process.env.EXPO_PUBLIC_MEDICURIA_CLIENT_ID,
  gatewayAudience: process.env.EXPO_PUBLIC_MEDICURIA_GATEWAY_AUDIENCE,
  gatewayUrl: process.env.EXPO_PUBLIC_MEDICURIA_GATEWAY_URL,
  demo: process.env.EXPO_PUBLIC_MEDICURIA_DEMO,
  offlineApi: process.env.EXPO_PUBLIC_MEDICURIA_OFFLINE_API,
  offlineAudience: process.env.EXPO_PUBLIC_MEDICURIA_OFFLINE_AUDIENCE,
};
export const MEDICURIA = resolveConfig(ENV);
/** M38 offline service. Address and audience both known, or offline sync stays off (the panel says so). */
export const OFFLINE = Object.freeze(resolveOffline(ENV));

/** Null when sign-in can start; otherwise a short code for the support desk (the screen explains it in plain words). */
export function configError(c: MedicuriaConfig = MEDICURIA): string | null {
  if (!httpsUrl(c.issuer)) return 'A1';
  if (!c.clientId) return 'A2';
  if (!c.gatewayAudience) return 'A3';
  if (!httpsUrl(c.gatewayUrl)) return 'A4';
  return null;
}
