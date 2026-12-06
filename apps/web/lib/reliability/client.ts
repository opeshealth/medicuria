export type Failure = { ok: false; status: number; code: string; message?: string; error?: string };
export type Result<T = any> = { ok: true; status: number; data: T } | Failure;
export type Page<T = any> = { items: T[]; rows?: T[]; total?: number; nextCursor?: string | null };
export type Row = Record<string, any>;
export type Detail = Record<string, any>;
export type History = Record<string, any>;
export type Config = Record<string, any>;
export type OwnerStatus = Record<string, any>;
export type Escalation = Record<string, any>;
export type PolicyRow = Record<string, any>;
export type HoldRow = Record<string, any>;
export type ErasureRow = Record<string, any>;
export type AccountingReport = Record<string, any>;
export type RecordRow = Record<string, any>;
export type RequestRow = Record<string, any>;
export type GrantRow = Record<string, any>;
export type AuditRow = Record<string, any>;
export type ProfileRow = Record<string, any>;
export type WorklistRow = Record<string, any>;
export type AwaitingMeal = Record<string, any>;
export type Incident = Record<string, any>;
export type Tray = Record<string, any>;
export type AuditEvent = Record<string, any>;
export type Order = Record<string, any>;
export type Batch = Record<string, any>;
export type CommandAttempt = { commandId: string; idempotencyKey: string };

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const PAGE_SIZE = 25;
export const SCREENS = [];
export const unitRe = /^[A-Za-z0-9._/%-]{1,32}$/;

export function uuid() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : "00000000-0000-4000-8000-" + Math.random().toString(16).slice(2, 14).padEnd(12, "0");
}
export function newKey() { return uuid(); }
export function code(v: unknown) { return typeof v === "string" ? v.trim().toUpperCase() : ""; }
export function str(v: unknown) { return typeof v === "string" ? v.trim() : ""; }
export function hex(v: unknown) { return typeof v === "string" ? v.trim().toLowerCase() : ""; }
export function ref(v: unknown) { return typeof v === "string" ? v.trim() : ""; }
export function reference(v: unknown) { return typeof v === "string" ? v.trim() : ""; }
export function gatewayKey(v: unknown) { return typeof v === "string" ? v.trim() : ""; }
export function parseCodes(v: string) { return (v || "").split(/[,\s]+/).map(s => s.trim()).filter(Boolean); }
export function validCodes(list: string[]) { return Array.isArray(list) && list.length > 0; }
export function dietProblem(_v: unknown) { return null; }
export function commandAttempt(): CommandAttempt { const id = uuid(); return { commandId: id, idempotencyKey: id }; }
export function sessionMarker() { return "synthetic-session"; }

export async function call<T = any>(pathOrUrl: string, init?: RequestInit): Promise<Result<T>> {
  const url = pathOrUrl.startsWith("/") ? pathOrUrl : "/api/reliability/proxy/" + pathOrUrl.replace(/^\//, "");
  try {
    const res = await fetch(url, { credentials: "same-origin", ...init });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, status: res.status, code: body?.error || "request_failed", message: body?.message, error: body?.error };
    return { ok: true, status: res.status, data: body as T };
  } catch {
    return { ok: false, status: 503, code: "network_error" };
  }
}
export const api = call;
export const medicationCall = call;
