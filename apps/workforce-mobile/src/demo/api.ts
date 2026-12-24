/** Sign-in with a prepared job, offered only where the hospital's server allows it. */
import { currentRequestLanguage, setToken } from '../api/client';
import { asStaffRole, getSession, hydrateSession, setStaffSession, signOut, type StaffRole } from '../shell/session';
import { MEDICURIA } from '../medicuria/config';
import { DEMO_JOBS, demoJob } from '../medicuria/demoAccounts';
import { jobOf } from '../medicuria/jobs';
import { nativeHereDeps } from '../medicuria/native';
import { jobSignIn } from '../medicuria/signInHere';
import { setOfflineToken } from '../offline/runtime';

/*
 * Demo mode on a Medicuria training server (EXPO_PUBLIC_MEDICURIA_DEMO=1): a job chosen from the list signs in through Medicuria's own
 * sign-in, as that job's demo account. Patients use the patient app, so there is no patient in the list.
 */
export type DemoInfo = { enabled: boolean; roles: { role: string; label: string }[] };

export async function getDemo(): Promise<DemoInfo> {
  if (!MEDICURIA.demo) return { enabled: false, roles: [] };
  const lang = currentRequestLanguage();
  return { enabled: true, roles: DEMO_JOBS.map((j) => ({ role: j.role, label: j[lang] })) };
}

/**
 * Signs in as the demo account of the job and stores the session. Returns the app's older role of that job, or null when it has none;
 * the desk then comes from the job, as after a normal sign-in. A refusal by the server is thrown on (SignInError) for the page to say.
 */
export async function demoStaffSignIn(role: string): Promise<StaffRole | null> {
  const job = MEDICURIA.demo ? demoJob(role) : null;
  if (!job) throw new Error('demo_unavailable');
  const language = currentRequestLanguage();
  const s = await jobSignIn(nativeHereDeps, job.account, language);
  // As in a normal sign-in: nothing of an earlier person stays on the phone for another one.
  await hydrateSession();
  const before = getSession();
  if (before.kind && before.id !== s.sub) await signOut();
  await setToken(s.token);
  await setOfflineToken(s.offlineToken);
  const staffRole = asStaffRole(role);
  setStaffSession(staffRole ?? jobOf(s.job)?.desk ?? null, job[language], s.sub, s.job);
  return staffRole;
}

/** Patient sign-in moved to the patient app. */
export async function demoPatientSignIn(): Promise<void> {
  throw new Error('patient_app_only');
}
