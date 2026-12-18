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
export function policy(method: "GET" | "POST", route: string) {
  return route === "reports" || route === "settings";
}
export function upstreamRoute(route: string) {
  return "/api/v1/clinical/incidents" + (route === "settings" ? "/settings" : "");
}
export function scopedQuery(method: "GET" | "POST", route: string, search: URLSearchParams) {
  if (search.size === 0) return new URLSearchParams();
  if (method !== "GET" || route !== "reports") return null;
  const out = new URLSearchParams();
  for (const [k, v] of search.entries()) {
    if (out.has(k)) return null;
    if (k === "scope" && (v === "mine" || v === "unit")) out.set(k, v);
    else if (k === "limit" && /^[1-9][0-9]{0,2}$/.test(v) && Number(v) <= 100) out.set(k, v);
    else return null;
  }
  return out;
}
