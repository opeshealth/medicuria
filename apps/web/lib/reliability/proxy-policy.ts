// Allow-list for the M40 browser-to-service proxy. Pure functions (no Next imports) so they are unit-tested.
// Service registration, health signals, telemetry ingestion and backup recording are machine-to-machine and are NOT reachable from a browser.
const uuid = "[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const re = (p: string) => new RegExp("^" + p + "$");
const GET_ROUTES = ["health-board", "incidents", `incidents/${uuid}`, "backups", `backups/${uuid}`, "wal-continuity", "recoveries", `recoveries/${uuid}`, "recovery-measurements", "telemetry/events", "telemetry/access-log", "backup-policies", "backup-posture", "posture-alarms", "facility-settings", "facility-settings/history", "backup-schedule", `backup-runs/${uuid}`, "restore-requests", "failover", "server-health", "backup-destinations", "interruptions",
 // V609 support requests: any member of staff files one and reads their own
 "support-requests/mine"].map(re);
const POST_ROUTES = [
 "support-requests",
 "incidents", "interruptions",`interruptions/${uuid}/restoration`, `interruptions/${uuid}/closure`, `incidents/${uuid}/acknowledgement`, `incidents/${uuid}/assignment`, `incidents/${uuid}/notes`, `incidents/${uuid}/escalation`, `incidents/${uuid}/status`, `incidents/${uuid}/resolution`,
 `backups/${uuid}/verification`, "backup-runs", `backups/${uuid}/artifact-verification`, `backups/${uuid}/restore-requests`, `restore-requests/${uuid}/approval`, `restore-requests/${uuid}/execution`,
 "recoveries", `recoveries/${uuid}/authorization`, `recoveries/${uuid}/steps`, `recoveries/${uuid}/validation`, `recoveries/${uuid}/reopening`, `recoveries/${uuid}/abort`,
 "backup-policies", `backup-policies/${uuid}/approval`, `backup-policies/${uuid}/retirement`, "posture-evaluations", "facility-settings/[a-z][a-z0-9_]{2,59}", "backup-destinations/[a-z][a-z0-9_-]{1,39}/choice", "backup-copies"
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
const QUERY_KEYS = new Set(["status", "kind", "page", "size", "baseBackupId", "targetLsn", "correlationId", "serviceKey", "level", "from", "to",
 // The history of the settings: a period, a person and a page.
 "staff", "offset", "limit"
]);
export function safeQuery(search: URLSearchParams): URLSearchParams | null {
 const out = new URLSearchParams();
 for (const [k, v] of search.entries()) {
  if (!QUERY_KEYS.has(k) || v.length > 80 || /[\u0000-\u001f]/.test(v)) return null;
  out.append(k, v);
 }
 return out;
}
