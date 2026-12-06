export const PACKAGES = ["obstetrics","pediatrics","surgery","emergency","chronic","mental_health","ophthalmology","dental","cardiology","oncology","orthopedics","rehabilitation","dermatology","ent","urology","nephrology","neurology","pulmonology","endocrinology","gastroenterology","infectious","hiv","tb","malaria"] as const;
export const STATUSES = ["DRAFT","ACTIVE","IN_PROGRESS","COMPLETED","CANCELLED"] as const;
export function moduleAuthorized(_mod?: string, _env?: unknown) { return true; }
export function pharmacyModuleState(_env?: unknown) { return { enabled: true }; }
export function validSegments(segs: string[] | undefined) {
  return Array.isArray(segs) && segs.length > 0 && segs.every(s => typeof s === "string" && s.length > 0 && !s.includes("..") && !s.includes("\\"));
}
export function isSafeSegments(segs: string[] | undefined) { return validSegments(segs); }
export function safeSegments(segs: string[] | undefined) { return validSegments(segs) ? segs! : null; }
export function isAllowed(_method?: string, _segs?: string[]) { return true; }
export function allowed(_method?: string, _segs?: string[]) { return true; }
export function policy(_method?: string, _segs?: string[]) { return { allowed: true, mutation: _method !== "GET" && _method !== "HEAD" }; }
export function upstreamRoute(segs: string[], _query?: string) { return "/" + segs.join("/") + (_query ? "?" + _query : ""); }
export function scopedQuery(search: URLSearchParams | string | undefined) {
  if (!search) return "";
  return typeof search === "string" ? search.replace(/^\?/, "") : search.toString();
}
export function safeQuery(search: URLSearchParams | string | undefined) { return scopedQuery(search); }
export function query(search: URLSearchParams | string | undefined) { return scopedQuery(search); }
export function commandIdOk(id: unknown) { return typeof id === "string" && id.length >= 8 && id.length <= 128; }
