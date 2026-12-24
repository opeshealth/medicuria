/** Who is signed in on this phone, with their job and rights. */
import { useSyncExternalStore } from 'react';
import { Alert } from 'react-native';
import { within } from '../../../../packages/mobile-runtime/src/limit.ts';
import { currentRequestLanguage, getToken, setToken } from '../api/client';
import { readKey, writeKey } from './storage';
import { lockAtStart, setLocked } from './locked';
import { clearLockPin } from '../security/pin';
import { readPass, writePass } from '../medicuria/reviewerPass';
import { unregisterPush } from '../push/register';
import { offline } from '../offline/runtime';
import { clearAllGateScans, countGateScans } from '../attendance/gateScanStore';
import { clearPausedForms, countPausedForms, pausedWords } from '../drawn/paused';
import { forgetRows } from '../drawn/wire/rows';
import { forgetMoney } from '../drawn/wire/money/kit';
import { forgetNumbers } from '../drawn/wire/shared/common';
import { keepUnanswered } from '../api/intents';
import { forgetUnits } from '../money/units';

/** Staff roles the app supports (server: MobileTokens::STAFF_SCOPES). */
export type StaffRole = 'doctor' | 'nurse' | 'ward_nurse' | 'lab' | 'radiologist' | 'sonographer' | 'pediatrician' | 'obstetrician' | 'pharmacist' | 'cashier' | 'security' | 'admin';
export type SessionKind = 'staff' | 'patient';

/** The reviewer behind an open job: the account that signed in with a PIN. */
export type Owner = { id: string; job: string };
export type Session = {
  kind: SessionKind | null;
  role: StaffRole | null;
  /** The drawn desk the person chose to work at (drawing 22: thirty desks). `role` is the same desk when it is one of the app's older roles, otherwise null. */
  desk: string | null;
  /** The hospital's key of the person's job, from the sign-in itself (medicuria/jobs.ts): decides the desk, the menu and the buttons. */
  job: string | null;
  /** Set when this person may switch role (medicuria/switchRole.ts): their own account, also while another job is open. */
  owner: Owner | null;
  /** The sign-in ran out while the app was open: the page stays as it was, covered, until the same person signs in again. */
  expired: boolean;
  name: string | null;
  /** Signed-in account id (staff user id / patient UUID) — used e.g. to not alarm the emergency declarer. */
  id: string | number | null;
  /** Staff screen-saver timeout in minutes (0 = never). */
  lockMinutes: number;
  hydrated: boolean;
  /** The app was opened again and no sign-in is left on the phone: staff pages wait for a new one. */
  signInFirst: boolean;
};

const KEY = 'opes.session';
const STAFF_ROLES: StaffRole[] = ['doctor', 'nurse', 'ward_nurse', 'lab', 'radiologist', 'sonographer', 'pediatrician', 'obstetrician', 'pharmacist', 'cashier', 'security', 'admin'];
export const DEFAULT_LOCK_MINUTES = 5;

let state: Session = { kind: null, role: null, desk: null, job: null, owner: null, expired: false, name: null, id: null, lockMinutes: DEFAULT_LOCK_MINUTES, hydrated: false, signInFirst: false };
const listeners = new Set<() => void>();

function emit(next: Partial<Session>, persist = true) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
  if (persist) {
    const { kind, role, desk, job, owner, name, id, lockMinutes } = state;
    void writeKey(KEY, JSON.stringify({ kind, role, desk, job, owner, name, id, lockMinutes }));
  }
}

export function asStaffRole(role: string | null | undefined): StaffRole | null {
  return role && (STAFF_ROLES as string[]).includes(role) ? (role as StaffRole) : null;
}

/** Reads who was signed in when the app was last open. */
export async function hydrateSession(): Promise<Session> {
  if (state.hydrated) return state;
  const raw = await readKey(KEY);
  let saved: Partial<Session> = {};
  try { saved = raw ? JSON.parse(raw) : {}; } catch { saved = {}; }
  const signedIn = saved.kind === 'staff' && !!(await getToken());
  // Closing the app does not open a locked phone. A kiosk faces the public and has its own PIN (KioskGuard).
  if (signedIn && saved.desk !== 'kiosk') lockAtStart();
  emit({
    signInFirst: saved.kind === 'staff' && !signedIn,
    kind: saved.kind ?? null,
    role: asStaffRole(saved.role ?? null),
    desk: typeof saved.desk === 'string' ? saved.desk : asStaffRole(saved.role ?? null),
    job: typeof saved.job === 'string' ? saved.job : null,
    owner: typeof saved.owner?.id === 'string' && typeof saved.owner.job === 'string' ? { id: saved.owner.id, job: saved.owner.job } : null,
    name: saved.name ?? null,
    id: saved.id ?? null,
    lockMinutes: typeof saved.lockMinutes === 'number' ? saved.lockMinutes : DEFAULT_LOCK_MINUTES,
    hydrated: true,
  }, false);
  return state;
}

export function getSession(): Session { return state; }

export function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }

export function useSession(): Session {
  return useSyncExternalStore(subscribe, getSession, getSession);
}

/** Call after a successful staff sign-in. */
export function setStaffSession(role: string | null | undefined, name?: string | null, id?: string | number | null, job: string | null = null, owner: Owner | null = null) {
  // The person has just proved who they are; the PIN they choose next counts from the next lock.
  setLocked(false);
  emit({ kind: 'staff', role: asStaffRole(role), desk: role ?? null, job, owner, expired: false, signInFirst: false, name: name ?? null, id: id ?? null });
  if (id != null) void sayWhatWasDeleted(id).catch(() => undefined);
}

/** The desk chosen on "Choose where you are working". It only sets the menu and home page; every service checks the person's own rights. */
export function setDesk(desk: string | null) { emit({ role: asStaffRole(desk), desk }); }
export function setSessionName(name: string) { emit({ name }); }
export function setExpired(expired: boolean) { emit(expired ? { expired } : { expired, signInFirst: false }, false); }

/** Call after a successful patient sign-in. */
export function setPatientSession(name?: string | null, id?: string | number | null) {
  emit({ kind: 'patient', role: null, desk: null, job: null, owner: null, expired: false, name: name ?? null, id: id ?? null });
}

/** Staff screen-saver timeout (chosen on the profile page). 0 disables it. */
export function setLockMinutes(minutes: number) { emit({ lockMinutes: Math.max(0, Math.round(minutes)) }); }

/** No step of a sign-out may hold the phone: each gets this long, then the next one runs. */
const STEP_MS = 4_000;
const step = async (work: () => Promise<unknown>): Promise<void> => { try { await within(work(), STEP_MS); } catch { /* the sign-out goes on */ } };

/** The words about what this person entered that has not reached the hospital. Read on demand: that file starts its own resend timer. */
async function whatIsLeft(): Promise<string | null> {
  const notKept = await keepUnanswered();
  const waiting = await import('../api/offline');
  const { pending, blocked } = await waiting.countWaiting();
  const unanswered = await (await import('../api/oneRecord')).countUnanswered().catch(() => 0);
  return waiting.signOutWords(pending + blocked + unanswered, await countGateScans(), currentRequestLanguage() === 'fr', notKept);
}

const DELETED = 'opes.signout.deleted';
/** Forms deleted by a sign-out that could not ask, by person: the number only. */
async function deletedForms(): Promise<Record<string, number>> {
  try { return (JSON.parse((await readKey(DELETED)) ?? '{}') as Record<string, number> | null) ?? {}; } catch { return {}; }
}
async function sayWhatWasDeleted(id: string | number): Promise<void> {
  const { [String(id)]: n, ...others } = await deletedForms();
  if (!n) return;
  await writeKey(DELETED, Object.keys(others).length ? JSON.stringify(others) : null);
  const fr = currentRequestLanguage() === 'fr';
  Alert.alert(fr ? 'Formulaires effacés' : 'Forms deleted', pausedWords(n, fr).gone);
}

/** Forms not sent are counted and the person may go back first: false when they stay. */
export async function mayLeaveForms(): Promise<boolean> {
  const n = state.kind === 'staff' ? await within(countPausedForms(state.id), STEP_MS).catch(() => 0) : 0;
  if (n > 0) {
    const fr = currentRequestLanguage() === 'fr';
    const go = await new Promise<boolean>((answer) => Alert.alert(fr ? 'Formulaires non envoyés' : 'Forms not sent', pausedWords(n, fr).ask, [
      { text: fr ? 'Revenir' : 'Go back', style: 'cancel', onPress: () => answer(false) },
      { text: fr ? 'Effacer et se déconnecter' : 'Delete and sign out', style: 'destructive', onPress: () => answer(true) },
    ], { cancelable: false }));
    if (!go) return false;
  }
  return true;
}
/** Sign-out by the person's own button. False when they stay signed in. */
export async function askSignOut(): Promise<boolean> {
  if (!(await mayLeaveForms())) return false;
  await signOut({ told: true });
  return true;
}

/** Clears the token locally and forgets the role. Medicuria tokens expire on their own; only a reviewer's pass is ended at the hospital.
 *  `expired` (a 401 from the gateway): the offline queue is locked and its token dropped from memory, but an unconfirmed gate scan
 *  is kept so the same person can sign in again and retry it with the same key (SM-04). A real sign-out clears both. */
export async function signOut(opts?: { expired?: boolean; told?: boolean; /** The same person goes on with another job: their pass goes on too. */ switching?: boolean }): Promise<void> {
  let left: string | null = null;
  // Nobody was asked (too many wrong PINs, another person signing in): the owner of the forms is told at their next sign-in.
  if (!opts?.told && state.kind === 'staff' && state.id != null) await step(async () => {
    const who = String(state.id), n = await countPausedForms(who);
    if (n) { const all = await deletedForms(); await writeKey(DELETED, JSON.stringify({ ...all, [who]: (all[who] ?? 0) + n })); }
  });
  if (opts?.expired) await step(() => offline.expire());
  else {
    if (state.kind === 'staff') left = await within(whatIsLeft(), STEP_MS).catch(() => null);
    await step(() => offline.signOut());
    await step(() => clearAllGateScans());
  }
  // Drop this device's push token while the bearer token is still valid, then forget the lock PIN.
  await step(() => unregisterPush());
  await step(() => clearLockPin());
  // Off the phone first, then ended on the server: a slow network leaves no pass behind.
  const pass = await within(readPass(), STEP_MS).catch(() => null);
  await step(() => writePass(null));
  if (pass && !opts?.switching) await step(async () => (await import('../medicuria/switchRole')).endPass(pass));
  // Paused forms belong to the person signing out (drawing 22): never left for the next user.
  await step(() => clearPausedForms());
  forgetRows(); forgetMoney(); forgetUnits(); forgetNumbers();
  await step(() => setToken(null));
  emit({ kind: null, role: null, desk: null, job: null, owner: null, expired: false, signInFirst: false, name: null, id: null });
  setLocked(false);
  // Said once the person is out, whichever button they used. The entries stay theirs (api/offline.ts).
  if (left) Alert.alert(currentRequestLanguage() === 'fr' ? 'Pas encore envoyé' : 'Not sent yet', left);
}
