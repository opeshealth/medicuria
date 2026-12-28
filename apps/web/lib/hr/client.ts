import {clientIntents,requestIntent,uuidV4} from "../uuid.ts";
import {answerCode,sameCommand} from "../answer-lost.ts";
import {learnFrenchNames} from "../service-names.ts";
import {readTwice} from "../read-again.mjs";
// Typed browser client for the M24 proxy. Never throws for expected failures: it classifies them so
// every screen renders loading / empty / error / offline / unauthorized / forbidden states explicitly.
export type FailureKind =
 "unauthorized" | "forbidden" | "notfound" | "conflict" | "invalid" | "offline" | "unavailable" | "notconfigured";
export type Failure = { ok: false; kind: FailureKind; status: number; code: string; details: string[] };
export type Success<T> = { ok: true; status: number; data: T };
export type Result<T> = Success<T> | Failure;

export function classify(status: number): FailureKind {
 if (status === 401) return "unauthorized";
 if (status === 403) return "forbidden";
 if (status === 404) return "notfound";
 if (status === 409) return "conflict";
 if (status === 400 || status === 422) return "invalid";
 return "unavailable";
}

const CSRF_COOKIE = "__Host-synq_ops_csrf";
export function csrf(): string {
 if (typeof document === "undefined") return "";
 const pair = document.cookie.split("; ").find(x => x.startsWith(CSRF_COOKIE + "="));
 return pair ? decodeURIComponent(pair.slice(CSRF_COOKIE.length + 1)) : "";
}
export function newKey(): string {
 return uuidV4();
}
export function buildPath(path: string, query?: Record<string, string | number | boolean | undefined | null>): string {
 const q = new URLSearchParams();
 for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
 const s = q.toString();
 return "/api/hr/proxy/" + path + (s ? "?" + s : "");
}

type CallOptions = { query?: Record<string, string | number | boolean | undefined | null>; body?: unknown; key?: string; signal?: AbortSignal };
/** A service that has just started can miss the time limit of its first answer: a READ is then asked once more by itself. A save never is, and neither is a
 * refusal, a named reason or a page that was left. */
export async function call<T>(method: "GET" | "POST", path: string, opts?: CallOptions): Promise<Result<T>> {
 if (method !== "GET") return callOnce<T>(method, path, opts);
 const r = await readTwice(() => callOnce<T>(method, path, opts), { again: x => !x.ok && x.code === "hr_unavailable", stopped: () => !!opts?.signal?.aborted });
 return !r.ok && opts?.signal?.aborted ? { ok: false, kind: "unavailable", status: 0, code: "aborted", details: [] } : r;
}
async function callOnce<T>(method: "GET" | "POST", path: string, opts?: CallOptions): Promise<Result<T>> {
 if (typeof navigator !== "undefined" && navigator.onLine === false)
  return { ok: false, kind: "offline", status: 0, code: "offline", details: [] };
 // Pressed again after a lost answer, it is the first command, also when the form wrote the time of this press (lib/answer-lost.ts).
 const sent = method === "POST" ? sameCommand("hr", method, buildPath(path, opts?.query), opts?.body ?? {}, opts?.key ?? clientIntents.id(requestIntent(method, buildPath(path, opts?.query), opts?.body))) : null;
 const told = (said: string) => { const c = answerCode("hr", method, path, said); sent?.settle(c); return c; };
 try {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (sent) {
   headers["Content-Type"] = "application/json";
   // SY-13: without a caller key, the same request reuses one key until a definite answer.
   headers["Idempotency-Key"] = sent.command.key;
   headers["x-synq-ops-csrf"] = csrf();
  }
  // A search asks in the body, like the patient search. It stays a read, so it needs no idempotency key.
  const words = method === "GET" && path === "staff" && !!opts?.query?.q;
  const res = words ? await fetch("/api/hr/search/staff", {
   method: "POST", headers: { ...headers, "Content-Type": "application/json", "x-synq-ops-csrf": csrf() },
   credentials: "same-origin", cache: "no-store", signal: opts?.signal, body: JSON.stringify(opts?.query)
  }) : await fetch(buildPath(path, opts?.query), {
   method, headers, credentials: "same-origin", cache: "no-store", signal: opts?.signal,
   body: sent ? JSON.stringify(sent.command.body) : undefined
  });
  if (method === "POST" && !opts?.key) clientIntents.settle(requestIntent(method, buildPath(path, opts?.query), opts?.body), res.status);
  let json: any = null;
  try { json = await res.json(); } catch { /* non-JSON error bodies are treated as unavailable */ }
  // The reads that name departments: every page then shows the French name the hospital gave.
  if (res.ok && method === "GET" && ["organisation", "me/departments", "me/profile"].includes(path)) learnFrenchNames(json);
  if (res.ok) sent?.settle(null);
  if (res.ok) return { ok: true, status: res.status, data: json as T };
  const code = told(typeof json?.error === "string" ? json.error : "hr_unavailable");
  const kind = code === "hr_not_configured" ? "notconfigured" : classify(res.status);
  return { ok: false, kind, status: res.status, code, details: Array.isArray(json?.details) ? json.details.map(String) : [] };
 } catch (e) {
  if ((e as Error)?.name === "AbortError") return { ok: false, kind: "unavailable", status: 0, code: "aborted", details: [] };
  return { ok: false, kind: typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "unavailable",
   status: 0, code: told("hr_unavailable"), details: [] };
 }
}


export type Page<T> = { items: T[]; page: number; size: number; total: number };
/** Money is always a decimal STRING; never a JavaScript number. */
export function validMoney(s: string, maxDecimals = 4): boolean {
 return new RegExp("^[0-9]{1,14}([.][0-9]{1," + maxDecimals + "})?$").test(s.trim());
}
export function parseJsonObject(text: string, maxBytes = 400_000): { value: Record<string, unknown> | null; problem: string | null } {
 if (text.length > maxBytes) return { value: null, problem: "too_large" };
 try { const v = JSON.parse(text); return v && typeof v === "object" && !Array.isArray(v) ? { value: v, problem: null } : { value: null, problem: "not_an_object" }; }
 catch { return { value: null, problem: "invalid_json" }; }
}
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Exact decimal display: groups digits without converting to a float. */
export function showMoney(s: string | number | null | undefined, lang: string): string {
 if (s === null || s === undefined) return "—";
 const [int, frac] = String(s).split(".");
 const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, lang === "fr" ? " " : ",");
 return frac && /[1-9]/.test(frac) ? `${grouped}${lang === "fr" ? "," : "."}${frac.replace(/0+$/, "")}` : grouped;
}

/** The seven dates (YYYY-MM-DD) of the Monday-to-Sunday week holding `day`, moved by `offset` weeks.
 * Calendar arithmetic in UTC only, so no time zone can shift a date. An invalid day gives an empty list. */
export function weekDates(day: string, offset = 0): string[] {
 const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
 if (!m || !Number.isSafeInteger(offset)) return [];
 const base = Date.UTC(+m[1], +m[2] - 1, +m[3]);
 if (new Date(base).toISOString().slice(0, 10) !== day) return [];
 // Calendar arithmetic on the date itself (Monday-first week), so no time-length constant is involved.
 const back = (new Date(base).getUTCDay() + 6) % 7;
 return Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] - back + offset * 7 + i)).toISOString().slice(0, 10));
}
/** Shown in place of a pay amount until the person chooses to see it (a shared screen stays private). */
export const HIDDEN_AMOUNT = "••••••";
export function shownAmount(s: string | null | undefined, lang: string, visible: boolean): string {
 return visible ? showMoney(s, lang) : HIDDEN_AMOUNT;
}
/** Published shifts of several days, once each: a night shift crossing midnight is returned for both days. */
export function uniqueShifts<T extends { startsAt: string; endsAt: string | null }>(days: { shifts: T[] }[]): T[] {
 const seen = new Set<string>();
 return days.flatMap(d => d.shifts).filter(s => { const k = s.startsAt + "|" + s.endsAt; if (seen.has(k)) return false; seen.add(k); return true; });
}
/** Whole and half hours of the given shifts; an open shift (no end) counts nothing. */
export function shiftHours(shifts: { startsAt: string; endsAt: string | null }[]): number {
 const ms = shifts.reduce((t, s) => {
  const a = Date.parse(s.startsAt), b = s.endsAt ? Date.parse(s.endsAt) : NaN;
  return Number.isFinite(a) && Number.isFinite(b) && b > a ? t + (b - a) : t;
 }, 0);
 return Math.round(ms / 1_800_000) / 2;
}
/** True when one licence to practise is verified, has its original on file and is not past its expiry date (`today` is the hospital's YYYY-MM-DD). */
export function hasActiveLicence(items: { kind: string; status: string; expiresOn: string | null; documentRef?: string | null }[], today: string): boolean {
 return items.some(c => c.kind === "LICENCE" && c.status === "VERIFIED" && Boolean(c.documentRef?.trim()) && (!c.expiresOn || c.expiresOn >= today));
}
