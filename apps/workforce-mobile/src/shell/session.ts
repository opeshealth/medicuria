import { useSyncExternalStore } from 'react';
import { api, setToken } from '../api/client';
import { readKey, writeKey } from './storage';
import { clearLockPin } from '../security/pin';
import { unregisterPush } from '../push/register';

/** Staff roles the app supports (server: MobileTokens::STAFF_SCOPES). */
export type StaffRole = 'doctor' | 'nurse' | 'ward_nurse' | 'lab' | 'radiologist' | 'sonographer' | 'pediatrician' | 'obstetrician' | 'pharmacist' | 'cashier' | 'security' | 'admin';
export type SessionKind = 'staff' | 'patient';

export type Session = {
  kind: SessionKind | null;
  role: StaffRole | null;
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

let state: Session = { kind: null, role: null, name: null, id: null, lockMinutes: DEFAULT_LOCK_MINUTES, hydrated: false };
const listeners = new Set<() => void>();

function emit(next: Partial<Session>, persist = true) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
  if (persist) {
    const { kind, role, name, id, lockMinutes } = state;
    void writeKey(KEY, JSON.stringify({ kind, role, name, id, lockMinutes }));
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
  emit({ kind: 'staff', role: asStaffRole(role), name: name ?? null, id: id ?? null });
}

/** Call after a successful patient sign-in. */
export function setPatientSession(name?: string | null, id?: string | number | null) {
  emit({ kind: 'patient', role: null, name: name ?? null, id: id ?? null });
}

/** Staff screen-saver timeout (G9 profile setting). 0 disables it. */
export function setLockMinutes(minutes: number) { emit({ lockMinutes: Math.max(0, Math.round(minutes)) }); }

/** Revokes the token on the server (POST /auth/logout), clears it locally and forgets the role. */
export async function signOut(): Promise<void> {
  // Drop this device's push token while the bearer token is still valid, then revoke and forget the lock PIN.
  if (process.env.EXPO_PUBLIC_USE_MOCKS !== '1') {
    await unregisterPush().catch(() => undefined);
    await api.post('/auth/logout').catch(() => undefined);
  }
  await clearLockPin().catch(() => undefined);
  await setToken(null);
  emit({ kind: null, role: null, name: null, id: null });
}
