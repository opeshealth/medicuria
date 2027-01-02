// Allow-list for the M30 browser-to-service proxy. Pure functions (no Next imports) so they are unit-tested.
const uuid = "[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const re = (p: string) => new RegExp("^" + p + "$");
const GET_ROUTES = [
 "code-systems", `code-systems/${uuid}/versions`, "concepts", `code-system-versions/${uuid}/roots`,
 `code-system-versions/${uuid}/concepts/[A-Za-z0-9._-]{1,64}`, "mappings",
 "formulary", `formulary/${uuid}`, "stock-list/reference", "stock-list/imaging", "stock-list/imaging/offered", "stock-list/lab", "stock-list/lab/offered", "stock-list/operations", "stock-list/operations/offered", "packages", "packages/approval-rule", `packages/${uuid}`,
 "activations/active", "activations", "activations/impact",
 "governance/modules", "governance/settings", "governance/settings/history", "governance/second-jobs", "governance/submissions", `governance/submissions/${uuid}`, "governance/competencies"
].map(re);
const POST_ROUTES = [
 "code-systems", `code-systems/${uuid}/imports`, `code-systems/${uuid}/terms`, `code-systems/${uuid}/terms/[A-Za-z0-9._-]{1,64}/retirement`, "mappings", `mappings/${uuid}/decision`,
 "formulary", `formulary/${uuid}/(?:update|submit|withdraw|decision)`, "stock-list/(?:match|selections|formulary-drafts|imaging-selections|lab-selections|operations-selections)",
 "packages", `packages/${uuid}/(?:validate|submit|review|evaluate|retire)`, `approvals/${uuid}/revoke`,
 "activations", "activations/expiry-sweep", `activations/${uuid}/rollback`,
 "governance/settings", "governance/second-jobs", "governance/submissions", `governance/submissions/${uuid}/decision`, `governance/decisions/${uuid}/revoke`, "governance/competencies", `governance/competencies/${uuid}/revoke`
].map(re);
export function isAllowed(method: string, path: string): boolean {
 if (method === "GET") return GET_ROUTES.some(r => r.test(path));
 if (method === "POST") return POST_ROUTES.some(r => r.test(path));
 return false;
}
export function isSafeSegments(parts: unknown): parts is string[] {
 return Array.isArray(parts) && parts.length >= 1 && parts.length <= 5 &&
  parts.every(p => typeof p === "string" && p.length > 0 && p.length <= 80 && !p.includes("%") && !p.includes(".."));
}
const QUERY_KEYS = new Set(["systemId", "versionId", "q", "status", "includeInactive", "page", "size", "key", "subjectKey", "subjectType", "subjectId", "kind", "tier", "selected", "modality", "discipline", "category",
 // The history of the settings: a period, a person and a page.
 "from", "to", "staff", "offset", "limit"
]);
export function safeQuery(search: URLSearchParams): URLSearchParams | null {
 const out = new URLSearchParams();
 for (const [k, v] of search.entries()) {
  if (!QUERY_KEYS.has(k) || v.length > 100 || /[\u0000-\u001f]/.test(v)) return null;
  out.append(k, v);
 }
 return out;
}
