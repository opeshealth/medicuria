/** Two-step (TOTP) verification for staff, from the app (web parity: Account > security). */
import { notYet } from '../medicuria/gateway';

const onSignInPage = 'two-step sign-in set-up (managed on the Medicuria sign-in page)';

export type TwoFactorInfo = { enabled: boolean; recovery_codes_left?: number; confirmed_at?: string | null };

/** Start enrolment: server keeps the pending secret for 10 minutes; the app renders the QR. */
export async function startTwoFactorEnrolment(): Promise<{ secret: string; otpauth: string; expires_in: number }> {
  return notYet(onSignInPage);
}

/** Confirm with a 6-digit code from the authenticator app. Returns recovery codes, shown once. */
export async function confirmTwoFactorEnrolment(_code: string): Promise<{ recovery_codes: string[] }> {
  return notYet(onSignInPage);
}

/** New recovery codes (needs the account password; old ones stop working). */
export async function regenerateTwoFactorCodes(_password: string): Promise<{ recovery_codes: string[] }> {
  return notYet(onSignInPage);
}

/** Turn two-step off (needs the account password). */
export async function disableTwoFactor(_password: string): Promise<void> {
  return notYet(onSignInPage);
}

/**
 * Two-step sign-in and password reset live on the Medicuria sign-in service, not in this app. This is the web page that manages
 * them (MFA and account recovery), on the same site as the sign-in issuer. Null when the issuer is not configured.
 */
export function signInSecurityPage(issuer: string): string | null {
  try { return `${new URL(issuer).origin}/workforce/workspace/mfa-and-account-recovery`; } catch { return null; }
}
