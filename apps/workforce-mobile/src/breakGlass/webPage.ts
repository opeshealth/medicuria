/**
 * Emergency (break-glass) access is decided by the identity service (services/identity/db/break_glass_v1.sql), reached only through the
 * web server's M33 route. The mobile gateway has no identity service, so the phone explains the rules and opens the web page.
 */
export function emergencyAccessRequestPage(issuer: string): string | null {
  try { return `${new URL(issuer).origin}/workforce/workspace/emergency-access-request`; } catch { return null; }
}
