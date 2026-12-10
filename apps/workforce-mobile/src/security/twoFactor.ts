/** Two-step (TOTP) verification for staff, from the app (web parity: Account > security). */
import { api } from '../api/client';

export type TwoFactorInfo = { enabled: boolean; recovery_codes_left?: number; confirmed_at?: string | null };

/** Start enrolment: server keeps the pending secret for 10 minutes; the app renders the QR. */
export async function startTwoFactorEnrolment(): Promise<{ secret: string; otpauth: string; expires_in: number }> {
  return (await api.post<{ data: { secret: string; otpauth: string; expires_in: number } }>('/account/two-factor/start', {})).data;
}

/** Confirm with a 6-digit code from the authenticator app. Returns recovery codes, shown once. */
export async function confirmTwoFactorEnrolment(code: string): Promise<{ recovery_codes: string[] }> {
  return (await api.post<{ data: { recovery_codes: string[] } }>('/account/two-factor/confirm', { code: code.trim() })).data;
}

/** New recovery codes (needs the account password; old ones stop working). */
export async function regenerateTwoFactorCodes(password: string): Promise<{ recovery_codes: string[] }> {
  return (await api.post<{ data: { recovery_codes: string[] } }>('/account/two-factor/recovery', { password })).data;
}

/** Turn two-step off (needs the account password). */
export async function disableTwoFactor(password: string): Promise<void> {
  await api.post('/account/two-factor/disable', { password });
}
