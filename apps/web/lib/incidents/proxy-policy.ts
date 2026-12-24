/**
 * Patient-safety incidents BFF policy (rides the M10 gate, Issue #71): the browser may reach only the
 * nurse/reception incident reports list+create ("reports") and the incident settings, through
 * /api/incidents/proxy. Scope (tenant, facility, actor) comes from the verified bearer only.
 */
import {moduleAuthorized} from "../nursing/proxy-policy.ts";
export {moduleAuthorized};
export function validSegments(parts: unknown): parts is string[] {
  return Array.isArray(parts) && parts.length >= 1 && parts.length <= 2 &&
    parts.every(x => typeof x === "string" && x.length > 0 && x.length <= 80 && /^[a-zA-Z0-9_-]+$/.test(x));
}
/** V1120 follow-up of one incident: POST <incidentId>/assign or <incidentId>/close (incident:manage, checked by the service). */
const FOLLOW_UP = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(assign|close)$/;
/** V1180: information added to one report (GET and POST), and the caller's own unfinished report (drafts, GET and POST). */
const ADDITIONS = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/additions$/;
export function policy(method: "GET" | "POST", route: string) {
  if (FOLLOW_UP.test(route)) return method === "POST";
  return route === "reports" || route === "settings" || route === "drafts" || ADDITIONS.test(route);
}
export function upstreamRoute(route: string) {
  const f = FOLLOW_UP.exec(route);
  if (f) return "/api/v1/clinical/incidents/" + f[1] + "/" + f[2];
  const added = ADDITIONS.exec(route);
  if (added) return "/api/v1/clinical/incidents/" + added[1] + "/additions";
  return "/api/v1/clinical/incidents" + (route === "settings" ? "/settings" : route === "drafts" ? "/drafts" : "");
}
export function scopedQuery(method: "GET" | "POST", route: string, search: URLSearchParams) {
  if (search.size === 0) return new URLSearchParams();
  if (method !== "GET" || route !== "reports") return null;
  const out = new URLSearchParams();
  for (const [k, v] of search.entries()) {
    if (out.has(k)) return null;
    if (k === "scope" && (v === "mine" || v === "unit" || v === "assigned")) out.set(k, v);
    else if (k === "limit" && /^[1-9][0-9]{0,2}$/.test(v) && Number(v) <= 100) out.set(k, v);
    else return null;
  }
  return out;
}
