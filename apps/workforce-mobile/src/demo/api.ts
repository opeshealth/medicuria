import { setToken } from '../api/client';
import { setStaffSession, type StaffRole } from '../shell';
import { MEDICURIA } from '../medicuria/config';
import { DEMO_ACCOUNTS, DEMO_LABELS } from '../medicuria/demoAccounts';
import { medicuriaSignIn } from '../medicuria/signIn';
import { nativeSignInDeps } from '../medicuria/native';
import { setOfflineToken } from '../offline/runtime';

/*
 * Demo mode on a Medicuria demo server (EXPO_PUBLIC_MEDICURIA_DEMO=1): one button per app role signs in through Medicuria's own sign-in,
 * as that role's demo job account. Patients use the patient app, so there is no patient button here.
 */
export type DemoInfo = { enabled: boolean; roles: { role: string; label: string }[] };

export async function getDemo(): Promise<DemoInfo> {
  if (!MEDICURIA.demo) return { enabled: false, roles: [] };
  return { enabled: true, roles: (Object.keys(DEMO_ACCOUNTS) as StaffRole[]).map((role) => ({ role, label: DEMO_LABELS[role] })) };
}

/** Signs in as the demo job account for the role and stores the session; returns the role. */
export async function demoStaffSignIn(role: string): Promise<StaffRole> {
  const staffRole = role as StaffRole;
  const account = DEMO_ACCOUNTS[staffRole];
  if (!account) throw new Error('demo_unavailable');
  const s = await medicuriaSignIn(nativeSignInDeps, { demoAccount: account });
  await setToken(s.token);
  await setOfflineToken(s.offlineToken);
  setStaffSession(staffRole, DEMO_LABELS[staffRole], s.sub);
  return staffRole;
}

/** Patient sign-in moved to the patient app. */
export async function demoPatientSignIn(): Promise<void> {
  throw new Error('patient_app_only');
}
