/**
 * Where this app signs in and which address it calls. Set per EAS profile (eas.json):
 *   EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER        e.g. https://app.medicuria.com/oidc
 *   EXPO_PUBLIC_MEDICURIA_CLIENT_ID          the app's public client at that issuer
 *   EXPO_PUBLIC_MEDICURIA_GATEWAY_AUDIENCE   the mobile gateway audience the app exchanges its session for
 *   EXPO_PUBLIC_MEDICURIA_GATEWAY_URL        e.g. https://app.medicuria.com/api/mobile/v1
 *   EXPO_PUBLIC_MEDICURIA_DEMO=1             show the demo account buttons (demo servers only)
 *   EXPO_PUBLIC_MEDICURIA_OFFLINE_API        e.g. https://app.medicuria.com/api/v1/offline (M38 offline sync; optional)
 *   EXPO_PUBLIC_MEDICURIA_OFFLINE_AUDIENCE   the offline service audience the session is also exchanged for (optional)
 */
export const REDIRECT_URI = 'com.medicuria.app://oauth/callback';
// Static process.env accesses only: Metro inlines EXPO_PUBLIC_* values at bundle time
// for literal member expressions; a dynamic process.env[k] lookup stays empty on device.
export const MEDICURIA = Object.freeze({
  issuer: (process.env.EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER ?? '').trim(),
  clientId: (process.env.EXPO_PUBLIC_MEDICURIA_CLIENT_ID ?? '').trim(),
  gatewayAudience: (process.env.EXPO_PUBLIC_MEDICURIA_GATEWAY_AUDIENCE ?? '').trim(),
  gatewayUrl: (process.env.EXPO_PUBLIC_MEDICURIA_GATEWAY_URL ?? '').trim().replace(/\/+$/, ''),
  demo: process.env.EXPO_PUBLIC_MEDICURIA_DEMO === '1',
});
/** M38 offline service. Both values set and https, or offline sync stays off (the panel says so). Static access so Expo inlines them. */
export const OFFLINE = Object.freeze(((): { api: string; audience: string } | null => {
  const apiUrl = (process.env.EXPO_PUBLIC_MEDICURIA_OFFLINE_API ?? '').trim().replace(/\/+$/, '');
  const audience = (process.env.EXPO_PUBLIC_MEDICURIA_OFFLINE_AUDIENCE ?? '').trim();
  try {
    const u = new URL(apiUrl);
    return u.protocol === 'https:' && !u.username && !u.password && !u.search && !u.hash && audience ? { api: apiUrl, audience } : null;
  } catch { return null; }
})());
/** Null when sign-in can start; otherwise what is missing. */
export function configError(c = MEDICURIA): string | null {
  if (!/^https:\/\//.test(c.issuer)) return 'EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER must be an https address.';
  if (!c.clientId) return 'EXPO_PUBLIC_MEDICURIA_CLIENT_ID is not set.';
  if (!c.gatewayAudience) return 'EXPO_PUBLIC_MEDICURIA_GATEWAY_AUDIENCE is not set.';
  if (!/^https:\/\//.test(c.gatewayUrl)) return 'EXPO_PUBLIC_MEDICURIA_GATEWAY_URL must be an https address.';
  return null;
}
