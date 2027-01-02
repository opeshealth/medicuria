/**
 * Maternity BFF policy (V524, rides the M10 gate, Issue #71): the browser may reach only the maternity routes of
 * contracts/openapi/medicuria-maternity-v1.json through /api/maternity/proxy. Scope (tenant, facility, actor) comes from the verified
 * bearer only; the web app holds no rule and no SQL.
 */
import {moduleAuthorized} from "../nursing/proxy-policy.ts";
export {moduleAuthorized};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LISTS=new Set(["settings","birth-alert-settings","newborn-settings","pressure-settings","antenatal-test-settings","pregnancies","labours","births","newborns","caesarean-calls","vaccine-calendar","vaccines-due","planned-care"]);
const PAIRS:Record<string,{get:boolean;post:boolean}>={
 "pregnancies/background":{get:false,post:true},"pregnancies/visits":{get:true,post:true},
 "labours/readings":{get:true,post:true},"labours/birth":{get:false,post:true},
 "births/notification":{get:false,post:true},"newborns/tag-check":{get:false,post:true},
 // V900: call for caesarean, check after birth, newborn care.
 "labours/caesarean":{get:false,post:true},"births/checks":{get:true,post:true},"births/care":{get:true,post:true},
 // V902: the clerk confirms the issued newborn record number.
 "newborns/confirmation":{get:false,post:true},
 // V1242: withdraw a caesarean call, end a labour without a birth here, correct a birth, check a woman who gave birth elsewhere.
 "labours/caesarean-withdrawal":{get:false,post:true},"labours/closure":{get:false,post:true},"births/correction":{get:false,post:true},"pregnancies/checks":{get:true,post:true},
 // V1300: vaccines and growth of a child, by patient; a mark is added to one dose or measurement.
 "children/vaccines":{get:true,post:true},"children/measurements":{get:true,post:true},"child-records/marks":{get:false,post:true},
 // V1396: a visit or a planned birth that is paid first.
 "pregnancies/planned-care":{get:false,post:true},"pregnancies/closure":{get:false,post:true},"planned-care/start":{get:false,post:true},"planned-care/cancellation":{get:false,post:true}};
export function validSegments(parts: unknown): parts is string[] {
  return Array.isArray(parts) && parts.length >= 1 && parts.length <= 3 &&
    parts.every(x => typeof x === "string" && x.length > 0 && x.length <= 80 && /^[a-z0-9-]+$/.test(x));
}
export function policy(method: "GET" | "POST", segments: string[]) {
  if (segments.length === 1) return LISTS.has(segments[0]) && (method === "GET" || !["births", "newborns", "caesarean-calls", "vaccines-due", "planned-care"].includes(segments[0]));
  if (segments.length !== 3 || !UUID.test(segments[1])) return false;
  const p = PAIRS[segments[0] + "/" + segments[2]];
  return !!p && (method === "GET" ? p.get : p.post);
}
export function upstreamRoute(segments: string[]) {
  return "/api/v1/clinical/maternity/" + segments.join("/");
}
/** The question a browser may send with a maternity route, or null to refuse it. A command carries none. */
export function scopedQuery(method: "GET" | "POST", segments: string[], search: URLSearchParams) {
  if (search.size === 0) return new URLSearchParams();
  if (method !== "GET" || segments.length !== 1) return null;
  const out = new URLSearchParams();
  // The births of one mother, for the timeline of her record.
  if (segments[0] === "births" && search.size === 1 && UUID.test(search.get("patientId") ?? "")) { out.set("patientId", search.get("patientId")!); return out; }
  // Births and newborns take a period of hospital days: from, to, or both.
  if (segments[0] === "births" || segments[0] === "newborns") {
    if ([...search.keys()].some(k => k !== "from" && k !== "to") || new Set(search.keys()).size !== search.size) return null;
    for (const k of ["from", "to"]) {
      const day = search.get(k);
      if (day === null) continue;
      if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day)) return null;
      out.set(k, day);
    }
    return out;
  }
  if (search.size !== 1) return null;
  const patient = search.get("patientId"), state = search.get("state");
  if (segments[0] === "pregnancies" && patient && UUID.test(patient)) out.set("patientId", patient);
  else if (segments[0] === "labours" && (state === "ACTIVE" || state === "DELIVERED" || state === "CLOSED")) out.set("state", state);
  else return null;
  return out;
}
