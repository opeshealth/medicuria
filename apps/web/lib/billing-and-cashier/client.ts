// Typed browser client for the M19 proxy. Expected failures are classified, never thrown, so every screen can render
// loading / empty / error / offline / forbidden / not-configured states explicitly.
import {uuidV4} from "../uuid.ts";
import {answerCode,sameCommand} from "../answer-lost.ts";
import {readTwice} from "../read-again.mjs";
import { IntentKeys, intentOf } from "./intent-key.ts";
import type { SearchedList } from "./proxy-policy.ts";
export type FailureKind = "unauthorized" | "forbidden" | "notfound" | "conflict" | "invalid" | "notconfigured" | "offline" | "unavailable";
export type Failure = { ok: false; kind: FailureKind; status: number; code: string };
export type Success<T> = { ok: true; status: number; data: T };
export type Result<T> = Success<T> | Failure;
export const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/;

export function classify(status: number): FailureKind {
 if (status === 401) return "unauthorized";
 if (status === 403) return "forbidden";
 if (status === 404) return "notfound";
 if (status === 409) return "conflict";
 if (status === 422) return "notconfigured";   // fail-closed: facility configuration missing
 if (status === 400) return "invalid";
 return "unavailable";
}
const CSRF_COOKIE = "__Host-synq_ops_csrf";
function csrf(): string {
 if (typeof document === "undefined") return "";
 const pair = document.cookie.split("; ").find(x => x.startsWith(CSRF_COOKIE + "="));
 return pair ? decodeURIComponent(pair.slice(CSRF_COOKIE.length + 1)) : "";
}
export function newKey(): string { return uuidV4(); }
const intents = new IntentKeys(newKey);
export function buildPath(path: string, query?: Record<string, string | number | undefined | null>): string {
 const q = new URLSearchParams();
 for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
 const s = q.toString();
 return "/api/billing-and-cashier/proxy/" + path + (s ? "?" + s : "");
}
type CallOptions = { query?: Record<string, string | number | undefined | null>; body?: unknown; key?: string; signal?: AbortSignal };
/** One call to the billing service. A read without an answer (the first one after a quiet time is slow) is asked once more by itself; a save never is. */
export async function call<T>(method: "GET" | "POST", path: string, opts?: CallOptions): Promise<Result<T>> {
 if (method !== "GET") return callOnce<T>(method, path, opts);
 return readTwice(() => callOnce<T>(method, path, opts), { stopped: () => opts?.signal?.aborted === true || (typeof navigator !== "undefined" && navigator.onLine === false) });
}
async function callOnce<T>(method: "GET" | "POST", path: string, opts?: CallOptions): Promise<Result<T>> {
 if (typeof navigator !== "undefined" && navigator.onLine === false) return { ok: false, kind: "offline", status: 0, code: "offline" };
 // Pressed again after a lost answer, it is the first command, also when the form wrote the time of this press (lib/answer-lost.ts).
 let sent: ReturnType<typeof sameCommand> | null = null;
 try {
  const headers: Record<string, string> = { Accept: "application/json" };
  let intent = "";
  if (method === "POST") {
   headers["Content-Type"] = "application/json";
   // One key per intent (this address and these inputs): a retry reuses it until the server confirms it, so a lost response
   // never runs the command twice; changed inputs or another row are a new intent with a new key.
   intent = intentOf(method, path, opts?.body);
   sent = sameCommand("billing", method, buildPath(path, opts?.query), opts?.body ?? {}, opts?.key ?? intents.keyFor(intent));
   headers["Idempotency-Key"] = sent.command.key;
   headers["x-synq-ops-csrf"] = csrf();
  }
  const res = await fetch(buildPath(path, opts?.query), {
   method, headers, credentials: "same-origin", cache: "no-store", signal: opts?.signal,
   body: sent ? JSON.stringify(sent.command.body) : undefined
  });
  const answer = lostAnswer(method, path, await answerOf<T>(res));
  sent?.settle(answer.ok ? null : answer.code);
  if (answer.ok && intent && !opts?.key) intents.settle(intent);
  return answer;
 } catch (e) { const answer = lostAnswer<T>(method, path, noAnswer(e)); if (!answer.ok) sent?.settle(answer.code); return answer; }
}
/** A save without an answer may be recorded: it gets its own code, so no page says that nothing was changed. */
const lostAnswer = <T,>(method: string, path: string, r: Result<T>): Result<T> => r.ok || r.kind === "offline" ? r : { ...r, code: answerCode("billing", method, path, r.code) };
/**
 * Looks for typed words in one of the money lists. The words can be a patient's name, so they go in the body and never in the address (the way
 * the patient search works). It is a read: nothing is written, so it needs no idempotency key.
 */
export async function search<T>(list: SearchedList, body: { q: string; offset?: number; limit?: number }, signal?: AbortSignal): Promise<Result<T>> {
 if (typeof navigator !== "undefined" && navigator.onLine === false) return { ok: false, kind: "offline", status: 0, code: "offline" };
 try {
  return await answerOf<T>(await fetch("/api/billing-and-cashier/search/" + list, {
   method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json", "x-synq-ops-csrf": csrf() },
   credentials: "same-origin", cache: "no-store", signal, body: JSON.stringify(body)
  }));
 } catch (e) { return noAnswer(e); }
}
async function answerOf<T>(res: Response): Promise<Result<T>> {
 let json: any = null;
 try { json = await res.json(); } catch { /* non-JSON error bodies are treated as unavailable */ }
 if (res.ok) return { ok: true, status: res.status, data: json as T };
 return { ok: false, kind: classify(res.status), status: res.status, code: typeof json?.error === "string" ? json.error : "billing_unavailable" };
}
function noAnswer(e: unknown): Failure {
 if ((e as Error)?.name === "AbortError") return { ok: false, kind: "unavailable", status: 0, code: "aborted" };
 return { ok: false, kind: typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "unavailable", status: 0, code: "billing_unavailable" };
}
