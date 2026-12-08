// Evidence documents for insurance steps: the browser sends the chosen file to /api/insurance/evidence-digest, which returns its SHA-256.
/** Largest document accepted for hashing (20 MiB). */
export const EVIDENCE_MAX_BYTES = 20 * 1024 * 1024;
export type DigestOutcome = {ok: true; sha256: string; size: number} | {ok: false; code: string};
function csrf(): string {
 if (typeof document === "undefined") return "";
 const pair = document.cookie.split("; ").find(x => x.startsWith("__Host-synq_ops_csrf="));
 return pair ? decodeURIComponent(pair.slice(pair.indexOf("=") + 1)) : "";
}
/** Sends one file to be hashed on the server. Nothing is kept there; a refusal comes back as a code, never thrown. */
export async function digestEvidence(file: File): Promise<DigestOutcome> {
 if (file.size === 0) return {ok: false, code: "file_empty"};
 if (file.size > EVIDENCE_MAX_BYTES) return {ok: false, code: "file_too_large"};
 const form = new FormData();
 form.append("file", file);
 try {
  const res = await fetch("/api/insurance/evidence-digest", {method: "POST", body: form, credentials: "same-origin", cache: "no-store", headers: {"x-synq-ops-csrf": csrf()}});
  const body = await res.json().catch(() => null);
  if (res.ok && typeof body?.sha256 === "string" && /^[0-9a-f]{64}$/.test(body.sha256)) return {ok: true, sha256: body.sha256, size: Number(body.size ?? file.size)};
  return {ok: false, code: typeof body?.error === "string" ? body.error : "digest_unavailable"};
 } catch {
  return {ok: false, code: "digest_unavailable"};
 }
}
