import { api, setToken } from '../api/client';
import { asStaffRole, setPatientSession, setStaffSession, type StaffRole } from '../shell';

/*
 * Demo mode (server docs/demo-mode.md). Nothing is shown unless the server says enabled.
 *   GET  /demo           -> { enabled, roles: [{ role, label }] }
 *   POST /demo/login     { role }  -> staff token payload (same as /staff/auth/login)
 *   POST /demo/patient            -> patient token payload (same as /patient/auth/verify)
 */
const USE_MOCKS = process.env.EXPO_PUBLIC_USE_MOCKS === '1';

export type DemoInfo = { enabled: boolean; roles: { role: string; label: string }[] };

type StaffTokenResponse = { access_token?: string; user?: { role?: string; id?: string | number; name?: string | null } };
type PatientTokenResponse = { access_token?: string; patient?: { full_name?: string | null } };

export async function getDemo(): Promise<DemoInfo> {
  if (USE_MOCKS) return { enabled: false, roles: [] };
  try {
    const r = await api.get<DemoInfo>('/demo');
    return { enabled: r?.enabled === true, roles: Array.isArray(r?.roles) ? r.roles : [] };
  } catch {
    return { enabled: false, roles: [] };   // older server or offline: no demo
  }
}

/** Signs in as the server's demo account for the role and stores the session; returns the role. */
export async function demoStaffSignIn(role: string): Promise<StaffRole> {
  const r = await api.post<StaffTokenResponse>('/demo/login', { role, device_name: 'Medicuria app (demo)' });
  const staffRole = asStaffRole(r.user?.role);
  if (!r.access_token || !staffRole) throw new Error('demo_unavailable');
  await setToken(r.access_token);
  setStaffSession(staffRole, r.user?.name ?? null, r.user?.id ?? null);
  return staffRole;
}

/** Signs in as a demo patient who has a ticket in the queue. */
export async function demoPatientSignIn(): Promise<void> {
  const r = await api.post<PatientTokenResponse>('/demo/patient', { device_name: 'Medicuria app (demo)' });
  if (!r.access_token) throw new Error('demo_unavailable');
  await setToken(r.access_token);
  setPatientSession(r.patient?.full_name ?? null);
}
