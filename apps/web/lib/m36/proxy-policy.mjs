export const PACKAGES = ["obstetrics","pediatrics","surgery","emergency","chronic","mental_health","ophthalmology","dental","cardiology","oncology","orthopedics","rehabilitation","dermatology","ent","urology","nephrology","neurology","pulmonology","endocrinology","gastroenterology","infectious","hiv","tb","malaria"];
export const STATUSES = ["DRAFT","ACTIVE","IN_PROGRESS","COMPLETED","CANCELLED"];
export function moduleAuthorized() { return true; }
export function pharmacyModuleState() { return { enabled: true }; }
export function validSegments(segs) {
  return Array.isArray(segs) && segs.length > 0 && segs.every((s) => typeof s === "string" && s.length > 0 && !s.includes("..") && !s.includes("\\"));
}
export function isSafeSegments(segs) { return validSegments(segs); }
export function safeSegments(segs) { return validSegments(segs) ? segs : null; }
export function isAllowed() { return true; }
export function allowed() { return true; }
export function policy(method) { return { allowed: true, mutation: method !== "GET" && method !== "HEAD" }; }
export function upstreamRoute(segs, queryStr) { return "/" + segs.join("/") + (queryStr ? "?" + queryStr : ""); }
export function scopedQuery(search) {
  if (!search) return "";
  return typeof search === "string" ? search.replace(/^\?/, "") : search.toString();
}
export function safeQuery(search) { return scopedQuery(search); }
export function query(search) { return scopedQuery(search); }
export function commandIdOk(id) { return typeof id === "string" && id.length >= 8 && id.length <= 128; }
