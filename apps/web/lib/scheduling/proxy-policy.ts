/** Allow-list for the M02 scheduling browser-to-service proxy. Every route and query key is explicitly validated. */
const UUID = "[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const re = (p: string) => new RegExp("^" + p + "$");

const GET_ROUTES = [
  "appointments",
  "appointments/page",
  "appointments/day",
  `appointments/${UUID}`,
  `appointments/${UUID}/links`,
  `appointments/${UUID}/history`,
  "slots",
  "slots/page",
  `slots/${UUID}`,
  "waitlist",
  "waitlist/page",
  `waitlist/${UUID}`,
  "resources",
  "resources/page",
  `resources/${UUID}`,
  `resources/${UUID}/availability`,
  "staff-resources",
  "facility/settings",
].map(re);

const POST_ROUTES = [
  "patient-selection",
  // Reception presents a patient's booking proof. Exact match only: the revocations route below it is service-to-service.
  "patient-proofs",
  "appointments",
  `appointments/${UUID}/(?:links|reschedule|confirm|arrive|fulfil|cancel|no-show)`,
  "slots",
  `slots/${UUID}/(?:block|unblock)`,
  "waitlist",
  `waitlist/${UUID}/(?:offer|accept|expire|cancel)`,
  "resources",
  "recurrence-rules",
  "facility/settings",
].map(re);

export function validSegments(parts: unknown): parts is string[] {
  return (
    Array.isArray(parts) &&
    parts.length >= 1 &&
    parts.length <= 3 &&
    parts.every((x) => typeof x === "string" && x.length > 0 && x.length <= 80 && /^[a-zA-Z0-9_-]+$/.test(x))
  );
}

export function policy(method: "GET" | "POST", route: string): boolean {
  return method === "GET" ? GET_ROUTES.some((r) => r.test(route)) : POST_ROUTES.some((r) => r.test(route));
}

export function upstreamRoute(route: string): string {
  return "/api/v1/scheduling/" + route;
}

const ALLOWED_GET = new Set(["limit", "after", "from", "to", "status", "resourceId", "patientRef", "page", "size"]);

export function scopedQuery(method: "GET" | "POST", search: URLSearchParams): URLSearchParams | null {
  if (method === "POST") return search.size === 0 ? new URLSearchParams() : null;
  const out = new URLSearchParams();
  for (const [k, v] of search.entries()) {
    if (!ALLOWED_GET.has(k) || v.length > 120 || /[\u0000-\u001f]/.test(v)) return null;
    if (k === "limit" && (!/^\d{1,3}$/.test(v) || Number(v) < 1 || Number(v) > 200)) return null;
    out.set(k, v);
  }
  return out;
}

/** Same check under the name the other proxy policies use. */
export const allowed = policy;
