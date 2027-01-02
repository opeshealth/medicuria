// Allow-list for the M38 browser-to-service proxy. Pure functions (no Next imports) so they are unit-tested.
// The installed PWA is the device: it may upload its own queue (sync/batches) and read its own cursor, always as the signed-in user whose
// token the server binds to the device (device_user_mismatch otherwise). Head revisions and domain confirmation remain service-to-service.
// Contract authoring, head registration and device lifecycle are forwarded; the service enforces m38 permissions and independent approval. Device ENROLLMENT (POST devices) is a privileged administrative operation: the proxy only forwards it; the service enforces
// m38:device_manage, hospital scope, idempotency and the audit trail, and the UI offers it only after a verified identity.
const uuid = "[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const re = (p: string) => new RegExp("^" + p + "$");
const GET_ROUTES = [`devices/${uuid}/cursor`, "devices/pending-erasures", `sync/batches/${uuid}/receipt`, "status", "devices", "heads", "contracts", "commands", `commands/${uuid}`, "conflicts", `conflicts/${uuid}`, "transfers", "reconciliations", "facility-settings", "facility-settings/history", "second-jobs"].map(re);
const POST_ROUTES = [
 "devices", "sync/batches", `devices/${uuid}/revocation`, `devices/${uuid}/enrollment-verification`, `devices/${uuid}/enrollment-reissue`, `conflicts/${uuid}/resolution`, "transfers", `transfers/${uuid}/freeze`, `transfers/${uuid}/fence`,
 `transfers/${uuid}/decision`, `transfers/${uuid}/completion`, `transfers/${uuid}/abort`,
 "contracts", `contracts/${uuid}/decision`, "heads", `devices/${uuid}/session-renewal`, `devices/${uuid}/logout`, `devices/${uuid}/replacement`, `devices/${uuid}/erase-confirmation`, "facility-settings/[a-z][a-z0-9_]{2,59}", "second-jobs"
].map(re);
export function isAllowed(method: string, path: string): boolean {
 if (method === "GET") return GET_ROUTES.some(r => r.test(path));
 if (method === "POST") return POST_ROUTES.some(r => r.test(path));
 return false;
}
export function isSafeSegments(parts: unknown): parts is string[] {
 return Array.isArray(parts) && parts.length >= 1 && parts.length <= 3 &&
  parts.every(p => typeof p === "string" && p.length > 0 && p.length <= 80 && !p.includes("%") && !p.includes(".."));
}
const QUERY_KEYS = new Set(["status", "deviceId", "outcome", "page", "size",
 // The history of the settings: a period, a person and a page.
 "from", "to", "staff", "offset", "limit"
]);
export function safeQuery(search: URLSearchParams): URLSearchParams | null {
 const out = new URLSearchParams();
 for (const [k, v] of search.entries()) {
  if (!QUERY_KEYS.has(k) || v.length > 80 || /[\u0000-\u001f]/.test(v)) return null;
  out.append(k, v);
 }
 return out;
}
