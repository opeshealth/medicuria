/**
 * Clocking in and out from the staff app with the gate or badge code, sent to the HR service.
 * A crossing keeps its key: after a lost answer the same command is sent again, so nobody is recorded twice. Only a receipt for that
 * command counts as done.
 */
import { apiCall } from "./enrollment.ts";
import type { Api } from "./enrollment.ts";

export type Direction = "IN" | "OUT";
export type ScanKind = "GATE" | "BADGE";
export type Crossing = { scan: string; direction: Direction; key: string; proof?: string };
export type GateReceipt = { commandId: string; staffNumber: string; visitId: string; direction: Direction; at: string; gate: string };
type Outcome = { ok: true; receipt: GateReceipt } | { ok: false; reason: "denied" | "conflict" | "witness" | "retry"; retry: boolean };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function scanKind(raw: string): ScanKind | null {
 const [product, kind, version, id, ...rest] = raw.split(":");
 return product === "Medicuria" && (kind === "GATE" || kind === "BADGE") && version === "1" && uuid.test(id ?? "") && !rest.length ? kind : null;
}
export function isCrossing(value: unknown): value is Crossing {
 const c = value as Partial<Crossing> | null;
 return !!c && typeof c.scan === "string" && !!scanKind(c.scan) && (c.direction === "IN" || c.direction === "OUT") &&
  typeof c.key === "string" && uuid.test(c.key) && (c.proof === undefined || (typeof c.proof === "string" && c.proof.length <= 220));
}
function trustedOrigin(raw: string): boolean {
 try { const url = new URL(raw); return url.protocol === "https:" && url.origin === raw; } catch { return false; }
}
export type Witness = (origin: string, body: string, managedIdentity: boolean) => Promise<string>;

/** A pending command is saved before transmission. Re-use its receipt or obtain fresh proof with the same idempotency key. */
export async function recordCrossing(api: Api, command: Crossing, attest: Witness, save: (p: Crossing) => Promise<void>, live: () => boolean): Promise<Outcome> {
 const kind = scanKind(command.scan);
 if (!kind || !isCrossing(command)) return { ok: false, reason: "denied", retry: false };
 const body = { scan: command.scan, direction: command.direction };
 const refused = (status: number): Outcome => ({
  ok: false, reason: status === 409 ? "conflict" : [400,401,403,404,422].includes(status) ? "denied" : "retry",
  retry: ![400,401,403,404,409,422].includes(status)
 });
 if (!live()) return { ok: false, reason: "retry", retry: true };
 if (!command.proof) {
  const intent = await apiCall<{ origin: string; challenge: string }>(api, "POST", "/gate/intent", body, command.key);
  if (!intent.ok) return refused(intent.status);
  if (!intent.value || !trustedOrigin(intent.value.origin) || !/^[a-f0-9]{64}$/.test(intent.value.challenge) || !live()) return { ok: false, reason: "witness", retry: true };
  try {
   const payload = kind === "GATE" ? intent.value.challenge + "." + command.scan : intent.value.challenge;
   const proof = await attest(intent.value.origin, payload, kind === "BADGE");
   if (!/^[A-Za-z0-9_-]{1,48}\.\d{1,12}\.[A-Za-z0-9_-]{86}$/.test(proof)) throw new Error("invalid_gate_receipt");
   command.proof = proof;
   await save(command);
  } catch { return { ok: false, reason: "witness", retry: true }; }
 }
 if (!live()) return { ok: false, reason: "retry", retry: true };
 const result = await apiCall<GateReceipt>(api, "POST", "/gate/punch", { ...body, proof: command.proof }, command.key);
 if (!result.ok) {
  if (result.code === "gate_proof_denied") {
   delete command.proof;
   await save(command);
   return { ok: false, reason: "witness", retry: true };
  }
  return refused(result.status);
 }
 const r = result.value;
 return r && r.commandId === command.key && typeof r.staffNumber === "string" && !!r.staffNumber.trim() &&
  uuid.test(r.visitId) && r.direction === command.direction && typeof r.gate === "string" && !!r.gate && Number.isFinite(Date.parse(r.at))
  ? { ok: true, receipt: r } : { ok: false, reason: "retry", retry: true };
}
