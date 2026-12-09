// M18 patient API client. The subject (self or dependent) is sent on every request; the server re-checks proxy scope and expiry each time.
import type { HttpLike } from "./oidc.ts";

export type Failure = { ok: false; status: number; code: string };
export type Result<T> = { ok: true; status: number; data: T } | Failure;
export type Phase = "signin" | "identity" | "not_authorized" | "forbidden" | "external" | "unavailable" | "offline" | "error";
export type Query = Record<string, string | undefined>;
/** timeoutMs bounds one request (default 30 s); a request that does not answer in time ends as status 0, "portal_timeout". */
export type Portal = { base: string; token: () => string | null; http: HttpLike; uuid: () => string; timeoutMs?: number };
const TIMEOUT_MS = 30_000;
export const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export const CODE = /^[A-Z][A-Z0-9_]{1,63}$/;

export async function pcall<T>(p: Portal, method: "GET" | "POST", route: string, opts: { query?: Query; body?: unknown; key?: string } = {}): Promise<Result<T>> {
 const token = p.token();
 if (!token) return { ok: false, status: 401, code: "no_session" };
 const q = Object.entries(opts.query ?? {}).filter(([, v]) => v).map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v as string)).join("&");
 const headers: Record<string, string> = { Accept: "application/json", Authorization: "Bearer " + token };
 if (method === "POST") { headers["Content-Type"] = "application/json"; headers["Idempotency-Key"] = opts.key ?? p.uuid(); }
 try {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"timeout">(resolve => { timer = setTimeout(() => resolve("timeout"), p.timeoutMs ?? TIMEOUT_MS); });
  const r = await Promise.race([p.http(p.base + "/me/" + route + (q ? "?" + q : ""), { method, headers, body: method === "POST" ? JSON.stringify(opts.body ?? {}) : undefined }), late]).finally(() => clearTimeout(timer));
  if (r === "timeout") return { ok: false, status: 0, code: "portal_timeout" };
  let j: unknown;
  try { j = await r.json(); } catch { return { ok: false, status: 503, code: "invalid_response" }; }
  if (r.ok) return { ok: true, status: r.status, data: j as T };
  const e = (j as { error?: unknown } | null)?.error;
  return { ok: false, status: r.status, code: typeof e === "string" ? e : "portal_unavailable" };
 } catch { return { ok: false, status: 0, code: "portal_unavailable" }; }
}

/** Refusals that have an honest, specific explanation are told apart from generic failures. Codes win over status. */
export function classify(f: Failure): Phase {
 if (f.code === "portal_timeout") return "unavailable";
 if (f.code === "module_not_authorized") return "not_authorized";
 if (f.code === "patient_identity_unverified") return "identity";
 if (f.code === "slots_unavailable" || f.code === "billing_unavailable") return "external";
 if (f.status === 401) return "signin";
 if (f.status === 403) return "forbidden";
 if (f.status === 0) return "offline";
 if (f.status === 503) return "unavailable";
 return "error";
}
/** After a POST: true when the request may have reached the hospital although no answer was read (lost connection, timeout,
 * unreadable answer, gateway timeout). The screen must then say it may have been sent and refresh the list before any
 * new request (audit PM-05); it is never reported as "offline" or "not sent". */
export function outcomeUnknown(f: Failure): boolean {
 if (f.code === "no_session") return false;
 return f.status === 0 || f.code === "invalid_response" || f.status === 502 || f.status === 504;
}
export const csv = (v: string) => v.split(",").map(s => s.trim()).filter(Boolean);
