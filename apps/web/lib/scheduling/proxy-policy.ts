/**
 * Allow-list for the M02 scheduling browser-to-service proxy. Every route and every query key is explicitly validated per route.
 * A signed M01 identity proof may be presented here; proofs from other issuers, the roster feed write side (machine to machine), appointment
 * overrides (clinical governance) are NOT proxied to browsers. A staff reminder request (m02:remind, requested or confirmed appointments) is: the
 * reception drawing's "Record a reminder"; scheduling-core decides and owns delivery.
 */
const UUID = "[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
const re = (p: string) => new RegExp("^" + p + "$");
/** Widest day window scheduling-core serves (SchedulingStore refuses more than 31 days); the proxy refuses it first. An API limit, not a hospital choice. */
const DAY_WINDOW_MAX_MS = 31 * 86400000;
/** Widest diary window scheduling-core serves: the seven drawn days, and one more so a clock change still fits. */
const DIARY_WINDOW_MAX_MS = 8 * 86400000;

const GET_ROUTES = [
  "appointments",
  "appointments/page",
  "appointments/day",
  // The doctor's clinic diary (V568): appointments and free slots of the clinic the viewer staffs, or of one resource.
  "appointments/diary",
  // Booked appointments whose doctor is away or whose shift was taken back (V573).
  "appointments/without-staff",
  // What a record still holds before a merge closes it: numbers only (m02:merge_check).
  `merge-check/${UUID}`,
  `appointments/${UUID}`,
  `appointments/${UUID}/links`,
  `appointments/${UUID}/history`,
  `(?:slots|waitlist|resources)/${UUID}`,
  "slots",
  "slots/page",
  "waitlist",
  "waitlist/page",
  "resources",
  "resources/page",
  `resources/${UUID}/availability`,
  // PA-08 roster screen: who is linked to which resource (m02:read).
  "staff-resources",
  "roster/shifts",
  "facility/settings",
  // Hospital setting m02.reception.mayPublishSlots (default ON) plus whether this viewer may publish, and block or reopen, slots now.
  "reception-publish-settings",
  // Hospital setting m02.doctor.mayManageAppointments (default ON, V570) plus whether this viewer may act on appointments now.
  "doctor-appointment-settings",
  // Doctor follow-ups (V100): own list, or the facility's with m02:read.
  "follow-ups",
].map(re);

const POST_ROUTES = [
  "patient-selection",
  // Reception presents a patient's booking proof. Exact match only: the revocations route below it is service-to-service.
  "patient-proofs",
  "appointments",
  `appointments/${UUID}/(?:links|reschedule|confirm|arrive|start|fulfil|cancel|no-show|reminders)`,
  "slots",
  `slots/${UUID}/(?:block|unblock)`,
  "waitlist",
  `waitlist/${UUID}/(?:offer|accept|expire|cancel)`,
  "resources",
  // The English and French name of a resource (m02:resource_write, optimistic version).
  `resources/${UUID}/names`,
  "recurrence-rules",
  "facility/settings",
  "reception-publish-settings",
  // Administrators change m02.doctor.mayManageAppointments (m02:facility_settings, audited, optimistic version).
  "doctor-appointment-settings",
  // PA-08: link, move or switch off one staff member's roster link (m02:facility_settings, optimistic version). Shift ingest/revoke stay machine to machine.
  "staff-resources",
  "follow-ups",
  `follow-ups/${UUID}/actions`,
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

/** Same check under the name the other proxy policies use. */
export const allowed = policy;

export function upstreamRoute(route: string): string {
  return "/api/v1/scheduling/" + route;
}

const tables = ["resources", "slots", "appointments", "waitlist", "staff-resources"];
const pageRoute = re("(?:resources|slots|appointments|waitlist)/page");
// Single-record reads: one appointment, slot, waitlist entry or resource by id.
const single = re(`(?:appointments|slots|waitlist|resources)/${UUID}`);
const links = re(`appointments/${UUID}/links`);
const history = re(`appointments/${UUID}/history`);
const availability = re(`resources/${UUID}/availability`);

const limitOk = (v: string) => /^\d{1,3}$/.test(v) && Number(v) >= 1 && Number(v) <= 100;
const instantOk = (v: string) =>
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/.test(v) && Number.isFinite(Date.parse(v));
const rules: Record<string, Record<string, (v: string) => boolean>> = {
  list: {limit: limitOk},
  // patient: one patient's appointments (reception documents page, appointment slip); a UUID only. The server ignores it on other pages' tables.
  // from/to: the appointments, or the clinic slots, that start in a window, the earliest first.
  page: {from: instantOk, to: instantOk, limit: limitOk, after: (v) => /^[A-Za-z0-9_-]{20,120}$/.test(v), patient: (v) => re(UUID).test(v)},
  availability: {from: instantOk, to: instantOk, limit: limitOk},
  day: {from: instantOk, to: instantOk, limit: limitOk},
  diary: {from: instantOk, to: instantOk, resourceId: (v) => re(UUID).test(v)},
  roster: {resourceId: (v) => re(UUID).test(v), from: instantOk, to: instantOk, limit: limitOk},
  history: {limit: limitOk},
  followUps: {limit: limitOk, patient: (v) => re(UUID).test(v), from: (v) => /^\d{4}-\d{2}-\d{2}$/.test(v), to: (v) => /^\d{4}-\d{2}-\d{2}$/.test(v)},
  none: {},
};
const required: Record<string, string[]> = {availability:["from","to"],day:["from","to"],diary:["from","to"],roster:["resourceId","from","to"]};

function kindOf(route: string): string | null {
  if (tables.includes(route)) return "list";
  if (pageRoute.test(route)) return "page";
  if (availability.test(route)) return "availability";
  if (route === "roster/shifts") return "roster";
  if (route==="appointments/day") return "day";
  if (route==="appointments/diary") return "diary";
  if (history.test(route)) return "history";
  if (route === "follow-ups") return "followUps";
  if (route === "appointments/without-staff" || re(`merge-check/${UUID}`).test(route)) return "none";
  if (single.test(route) || links.test(route) || route === "facility/settings" || route === "reception-publish-settings" || route === "doctor-appointment-settings") return "none";
  return null;
}

/**
 * Returns the sanitised query for a GET route, or null when any parameter is unknown, repeated or malformed, or a required one is missing.
 * The appointments-of-the-day read (reception and clinician homes) needs a bounded from/to window and at most 100 rows; no patient filter.
 */
export function scopedQuery(route: string, q: URLSearchParams): URLSearchParams | null {
  const kind = kindOf(route);
  if (!kind) return null;
  const keys = [...q.keys()];
  if (new Set(keys).size !== keys.length) return null;
  const copy = new URLSearchParams();
  for (const k of keys) {
    const check = rules[kind][k];
    const v = q.get(k)!;
    if (!check || !check(v)) return null;
    copy.set(k, v);
  }
  if ((required[kind] || []).some((k) => !copy.has(k))) return null;
  if (kind === "diary") {
    const from = Date.parse(copy.get("from")!), to = Date.parse(copy.get("to")!);
    if (!(to > from) || to - from > DIARY_WINDOW_MAX_MS) return null;
  }
  if (kind === "page" && (copy.has("from") || copy.has("to"))) {
    if (!copy.has("from") || !copy.has("to") || !/^(?:appointments|slots)\//.test(route)) return null;
  }
  if ((kind === "page" && copy.has("from")) || kind === "day" || kind === "availability" || kind === "roster") {
    const from = Date.parse(copy.get("from")!), to = Date.parse(copy.get("to")!);
    // A day window: the end after the start, and no wider than 31 days.
    if (!(to > from) || to - from > DAY_WINDOW_MAX_MS) return null;
  }
  return copy;
}

/** The query for a request: GET routes per the rules above; POST takes no query. */
export function requestQuery(method: "GET" | "POST", route: string, q: URLSearchParams): URLSearchParams | null {
  if (method === "POST") return q.size === 0 ? new URLSearchParams() : null;
  return scopedQuery(route, q);
}

/** Every read and command of the owner's scheduling design is now served by scheduling-core; none is waiting on the server. */
export const AWAITING_SERVER_ROUTES: readonly string[] = [];
