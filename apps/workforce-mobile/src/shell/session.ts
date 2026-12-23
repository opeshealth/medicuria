import { useSyncExternalStore } from 'react';
import { Alert } from 'react-native';
import { within } from '../../../../packages/mobile-runtime/src/limit.ts';
import { currentRequestLanguage, setToken } from '../api/client';
import { readKey, writeKey } from './storage';
import { clearLockPin } from '../security/pin';
import { unregisterPush } from '../push/register';
import { offline } from '../offline/runtime';
import { clearAllGateScans, countGateScans } from '../attendance/gateScanStore';
import { USE_MOCKS } from '../medicuria/flags';
import { clearPausedForms } from '../drawn/paused';
import { forgetRows } from '../drawn/wire/rows';
import { forgetMoney } from '../drawn/wire/money/kit';
import { keepUnanswered } from '../api/intents';
import { forgetUnits } from '../money/units';

/** Staff roles the app supports (server: MobileTokens::STAFF_SCOPES). */
export type StaffRole = 'doctor' | 'nurse' | 'ward_nurse' | 'lab' | 'radiologist' | 'sonographer' | 'pediatrician' | 'obstetrician' | 'pharmacist' | 'cashier' | 'security' | 'admin';
export type SessionKind = 'staff' | 'patient';

export type Session = {
  kind: SessionKind | null;
  role: StaffRole | null;
  /** The drawn desk the person chose to work at (drawing 22: thirty desks). `role` is the same desk when it is one of the app's older roles, otherwise null. */
  desk: string | null;
  /** The sign-in ran out while the app was open: the page stays as it was, covered, until the same person signs in again. */
  expired: boolean;
  name: string | null;
  /** Signed-in account id (staff user id / patient UUID) — used e.g. to not alarm the emergency declarer. */
  id: string | number | null;
  /** Staff screen-saver timeout in minutes (0 = never). */
  lockMinutes: number;
  hydrated: boolean;
};

const KEY = 'opes.session';
const STAFF_ROLES: StaffRole[] = ['doctor', 'nurse', 'ward_nurse', 'lab', 'radiologist', 'sonographer', 'pediatrician', 'obstetrician', 'pharmacist', 'cashier', 'security', 'admin'];
export const DEFAULT_LOCK_MINUTES = 5;

let state: Session = { kind: null, role: null, desk: null, expired: false, name: null, id: null, lockMinutes: DEFAULT_LOCK_MINUTES, hydrated: false };
const listeners = new Set<() => void>();

function emit(next: Partial<Session>, persist = true) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
  if (persist) {
    const { kind, role, desk, name, id, lockMinutes } = state;
    void writeKey(KEY, JSON.stringify({ kind, role, desk, name, id, lockMinutes }));
  }
}

export function asStaffRole(role: string | null | undefined): StaffRole | null {
  return role && (STAFF_ROLES as string[]).includes(role) ? (role as StaffRole) : null;
}

export async function hydrateSession(): Promise<Session> {
  if (state.hydrated) return state;
  const raw = await readKey(KEY);
  let saved: Partial<Session> = {};
  try { saved = raw ? JSON.parse(raw) : {}; } catch { saved = {}; }
  emit({
    kind: saved.kind ?? null,
    role: asStaffRole(saved.role ?? null),
    desk: typeof saved.desk === 'string' ? saved.desk : asStaffRole(saved.role ?? null),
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
export function setStaffSession(role: string | null | undefined, name?: string | null, id?: string | number | null) {
  emit({ kind: 'staff', role: asStaffRole(role), desk: role ?? null, expired: false, name: name ?? null, id: id ?? null });
}

/** The desk chosen on "Choose where you are working". It only sets the menu and home page; every service checks the person's own rights. */
export function setDesk(desk: string | null) { emit({ role: asStaffRole(desk), desk }); }
export function setSessionName(name: string) { emit({ name }); }
export function setExpired(expired: boolean) { emit({ expired }, false); }

/** Call after a successful patient sign-in. */
export function setPatientSession(name?: string | null, id?: string | number | null) {
  emit({ kind: 'patient', role: null, desk: null, expired: false, name: name ?? null, id: id ?? null });
}

/** Staff screen-saver timeout (G9 profile setting). 0 disables it. */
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

/** Clears the token locally and forgets the role. Medicuria tokens expire on their own; no server sign-out call is needed.
 *  `expired` (a 401 from the gateway): the offline queue is locked and its token dropped from memory, but an unconfirmed gate scan
 *  is kept so the same person can sign in again and retry it with the same key (SM-04). A real sign-out clears both. */
export async function signOut(opts?: { expired?: boolean }): Promise<void> {
  let left: string | null = null;
  if (opts?.expired) await step(() => offline.expire());
  else {
    if (state.kind === 'staff') left = await within(whatIsLeft(), STEP_MS).catch(() => null);
    await step(() => offline.signOut());
    await step(() => clearAllGateScans());
  }
  // Drop this device's push token while the bearer token is still valid, then forget the lock PIN.
  if (!USE_MOCKS) {
    await step(() => unregisterPush());
  }
  await step(() => clearLockPin());
  // Paused forms belong to the person signing out (drawing 22): never left for the next user.
  await step(() => clearPausedForms());
  forgetRows(); forgetMoney(); forgetUnits();
  await step(() => setToken(null));
  emit({ kind: null, role: null, desk: null, expired: false, name: null, id: null });
  // Said once the person is out, whichever button they used. The entries stay theirs (api/offline.ts).
  if (left) Alert.alert(currentRequestLanguage() === 'fr' ? 'Pas encore envoyé' : 'Not sent yet', left);
}
