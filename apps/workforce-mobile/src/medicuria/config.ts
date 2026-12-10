/**
 * Where this app signs in and which address it calls. Set per EAS profile (eas.json):
 *   EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER        e.g. https://app.medicuria.com/oidc
 *   EXPO_PUBLIC_MEDICURIA_CLIENT_ID          the app's public client at that issuer
 *   EXPO_PUBLIC_MEDICURIA_GATEWAY_AUDIENCE   the mobile gateway audience the app exchanges its session for
 *   EXPO_PUBLIC_MEDICURIA_GATEWAY_URL        e.g. https://app.medicuria.com/api/mobile/v1
 *   EXPO_PUBLIC_MEDICURIA_DEMO=1             show the demo account buttons (demo servers only)
 */
export const REDIRECT_URI = 'com.medicuria.app://oauth/callback';
const env = (k: string) => (process.env[k] ?? '').trim();
export const MEDICURIA = Object.freeze({
  issuer: env('EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER'),
  clientId: env('EXPO_PUBLIC_MEDICURIA_CLIENT_ID'),
  gatewayAudience: env('EXPO_PUBLIC_MEDICURIA_GATEWAY_AUDIENCE'),
  gatewayUrl: env('EXPO_PUBLIC_MEDICURIA_GATEWAY_URL').replace(/\/+$/, ''),
  demo: env('EXPO_PUBLIC_MEDICURIA_DEMO') === '1',
});
/** Null when sign-in can start; otherwise what is missing. */
export function configError(c = MEDICURIA): string | null {
  if (!/^https:\/\//.test(c.issuer)) return 'EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER must be an https address.';
  if (!c.clientId) return 'EXPO_PUBLIC_MEDICURIA_CLIENT_ID is not set.';
  if (!c.gatewayAudience) return 'EXPO_PUBLIC_MEDICURIA_GATEWAY_AUDIENCE is not set.';
  if (!/^https:\/\//.test(c.gatewayUrl)) return 'EXPO_PUBLIC_MEDICURIA_GATEWAY_URL must be an https address.';
  return null;
}
