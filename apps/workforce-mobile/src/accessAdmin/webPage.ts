/**
 * Sessions, access revocation and locked accounts (M33-S05/S06/S07) are served by the identity service through the web server's own
 * M33 routes, not by any mobile gateway service. The phone opens these web pages instead.
 */
export type AccessAdminPage = 'revocation' | 'sessions' | 'emergencyReview';
const PATHS: Record<AccessAdminPage, string> = {
  revocation: '/workforce/access/access-reviews-and-revocation',
  sessions: '/workforce/access/sessions-and-authentication-security',
  emergencyReview: '/workforce/access/emergency-access-review',
};
export function accessAdminPage(issuer: string, page: AccessAdminPage): string | null {
  try { return `${new URL(issuer).origin}${PATHS[page]}`; } catch { return null; }
}
