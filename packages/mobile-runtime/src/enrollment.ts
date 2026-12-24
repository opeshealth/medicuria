// M38 two-step device enrolment. The app registers itself and shows the one-time code ONCE; a different authorised person must present it (web device console) before the device turns ACTIVE.
// Nothing here can activate a device: that is enforced by the server (enrollment_checker_must_be_independent).
import type { HttpLike } from "./oidc.ts";
import { within } from "./limit.ts";

/** Operational configuration of the synthetic build, not a clinical value. The server bounds both. */
export const DEVICE_SESSION_MINUTES = 480, DEVICE_QUEUE_LIMIT = 500;
export type DeviceRow = { id: string; status: string; boundUser: string; version: number; sessionExpiresAt: string };
export type Registered = { id: string; verificationCode: string; expiresAt: string };
export type EnrollResult<T> = { ok: true; value: T } | { ok: false; code: string; status: number };
/** limitMs: how long to wait for an answer (20 seconds when not given). */
export type Api = { base: string; token: () => string | null; http: HttpLike; uuid: () => string; limitMs?: number };

export async function apiCall<T>(a: Api, method: "GET" | "POST", path: string, body?: unknown, key?: string): Promise<EnrollResult<T>> {
 const token = a.token();
 if (!token) return { ok: false, code: "no_session", status: 401 };
 const headers: Record<string, string> = { Accept: "application/json", Authorization: "Bearer " + token };
 if (method === "POST") { headers["Content-Type"] = "application/json"; headers["Idempotency-Key"] = key ?? a.uuid(); }
 try {
  // One limit for the answer and its text: on a poor network either can hang for ever.
  const { r, j } = await within((async () => {
   const r = await a.http(a.base + path, { method, headers, body: method === "POST" ? JSON.stringify(body ?? {}) : undefined });
   return { r, j: await r.json().catch(() => null) as { error?: unknown } | null };
  })(), a.limitMs);
  if (r.ok) return { ok: true, value: j as T };
  return { ok: false, code: typeof j?.error === "string" ? j.error : "unavailable", status: r.status };
 } catch { return { ok: false, code: "network", status: 0 }; }
}

export async function registerDevice(a: Api, deviceKey: string, label: string, boundUser: string, key: string): Promise<EnrollResult<Registered>> {
 const r = await apiCall<{ id: string; enrollment?: { verificationCode?: string; expiresAt?: string } }>(a, "POST", "/devices", { deviceKey, label, boundUser, sessionMinutes: DEVICE_SESSION_MINUTES, queueLimit: DEVICE_QUEUE_LIMIT }, key);
 if (!r.ok) return r;
 const e = r.value.enrollment;
 if (typeof r.value.id !== "string" || typeof e?.verificationCode !== "string" || typeof e.expiresAt !== "string") return { ok: false, code: "protocol_error", status: 200 };
 return { ok: true, value: { id: r.value.id, verificationCode: e.verificationCode, expiresAt: e.expiresAt } };
}

export async function findDevice(a: Api, id: string): Promise<EnrollResult<DeviceRow | null>> {
 const r = await apiCall<DeviceRow[]>(a, "GET", "/devices");
 if (!r.ok) return r;
 return Array.isArray(r.value) ? { ok: true, value: r.value.find(d => d.id === id) ?? null } : { ok: false, code: "protocol_error", status: 200 };
}

export const renewDeviceSession = (a: Api, d: DeviceRow) => apiCall<DeviceRow>(a, "POST", "/devices/" + d.id + "/session-renewal", { expectedVersion: d.version, sessionMinutes: DEVICE_SESSION_MINUTES });
export const deviceLogout = (a: Api, id: string) => apiCall<unknown>(a, "POST", "/devices/" + id + "/logout", {});
