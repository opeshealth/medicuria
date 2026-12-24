/** Two-step (TOTP) verification for staff, from the app (web parity: Account > security). */

/**
 * Two-step sign-in and password reset live on the Medicuria sign-in service, not in this app. This is the web page that manages
 * them (MFA and account recovery), on the same site as the sign-in issuer. Null when the issuer is not configured.
 */
export function signInSecurityPage(issuer: string): string | null {
  try { return `${new URL(issuer).origin}/workforce/workspace/mfa-and-account-recovery`; } catch { return null; }
}
