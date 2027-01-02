// Drawing 15 staff account and role steps: which browser calls reach the identity deployable (staff-signin /internal/workforce/...),
// and the form body sent there. The person and facility come from the verified session only; a body naming them is refused.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const code = /^[a-z][a-z0-9_.:-]{1,63}$/;
const staffId = /^[A-Z]{2,6}-[0-9]{6}-[0-9]$/;
const jobCode = /^JOB_[A-Z0-9_]{1,56}$/;
/** The drawing-15 settings keys the service takes (AdminSettingsStore.KEYS). */
const SETTING_KEYS = ["lock", "try", "len", "ema", "rev", "lang", "tz", "otp", "pfx", "appr", "hrs", "unl", "rcm", "rcs", "rci", "epr", "sp", "drv", "tpm", "ejobs", "erh", "wit", "erjobs"];
const FORBIDDEN = ["actor_ref", "facility_id", "actorRef", "facilityId", "cell", "cellId"];

/** The staff-signin path for a browser path and method, or null when not allowed. */
export function target(method, segments) {
  if (!Array.isArray(segments) || segments.length < 1 || segments.length > 3) return null;
  const [a, b, c] = segments;
  // Drawing 15 Settings page (V434): read the values, the change waiting and the history.
  // Staff accounts (owner order, 22 December 2026): the jobs that can be given, the accounts made on screen, one account.
  if (method === "GET" && segments.length === 1 && ["staff-jobs", "staff-accounts", "people", "sign-ins", "director-stand-ins"].includes(a)) return `/internal/workforce/${a}`;
  if (method === "GET" && segments.length === 2 && a === "staff-accounts" && uuid.test(b)) return `/internal/workforce/staff-accounts/${b}`;
  // Which decisions are left without anybody once this account, this person (staff ID) or this one job ends.
  if (method === "GET" && segments.length === 3 && a === "staff-picks" && (["account", "job"].includes(b) ? uuid.test(c) : b === "staff" && staffId.test(c))) return `/internal/workforce/staff-picks/${b}/${c}`;
  if (method === "GET") return segments.length === 1 && (a === "lifecycle" || a === "settings") ? `/internal/workforce/${a}` : null;
  if (method !== "POST") return null;
  // Who stands in for the hospital director, for every service: name, confirm or refuse, end, and the hospital's rules for it.
  if (a === "director-stand-ins" && segments.length === 1) return "/internal/workforce/director-stand-ins";
  if (a === "director-stand-ins" && b === "settings" && segments.length === 2) return "/internal/workforce/director-stand-ins/settings";
  if (a === "director-stand-ins" && uuid.test(b ?? "") && ["decision", "end"].includes(c)) return `/internal/workforce/director-stand-ins/${b}/${c}`;
  // Settings: propose a change; a second person approves or refuses it.
  if (a === "settings" && b === "proposals" && segments.length === 2) return "/internal/workforce/settings/proposals";
  if (a === "settings-proposals" && uuid.test(b ?? "") && c === "decision") return `/internal/workforce/settings/proposals/${b}/decision`;
  // Staff accounts: prepare, decide, one-time password, one more job, end a lock, new PIN; one job decided or ended.
  if (a === "staff-accounts" && segments.length === 1) return "/internal/workforce/staff-accounts";
  if (a === "staff-accounts" && uuid.test(b ?? "") && ["decision", "one-time-password", "jobs", "unlock", "pin-reset"].includes(c)) return `/internal/workforce/staff-accounts/${b}/${c}`;
  if (a === "staff-job-assignments" && uuid.test(b ?? "") && ["decision", "end"].includes(c)) return `/internal/workforce/staff-job-assignments/${b}/${c}`;
  if (a === "accounts" && uuid.test(b ?? "") && c === "changes") return `/internal/workforce/accounts/${b}/changes`;
  // End what a person holds: all access, the access of one request, one clinical privilege, or their sign-ins.
  if (uuid.test(b ?? "") && ((c === "end" && ["access", "access-requests", "sign-ins"].includes(a)) || (a === "privileges" && c === "withdrawal"))) return `/internal/workforce/${a}/${b}/${c}`;
  if (a === "account-changes" && uuid.test(b ?? "") && c === "decision") return `/internal/workforce/account-changes/${b}/decision`;
  if (a === "roles" && segments.length === 1) return "/internal/workforce/roles";
  if (a === "devices" && b === "block" && segments.length === 2) return "/internal/workforce/devices/block";
  if (a === "roles" && uuid.test(b ?? "") && (c === "decision" || c === "retirement")) return `/internal/workforce/roles/${b}/${c}`;
  return null;
}

/** The fields of one stand-in step. Which decisions, people and days are allowed is checked by the service; here only the shape. */
function standInFields(path, body, f) {
  const codes = (list, name) => Array.isArray(list) && list.length >= 1 && list.length <= 30 && list.every(v => typeof v === "string" && /^[A-Z][A-Z_]{1,39}$/.test(v)) && (list.forEach(v => f.append(name, v)), true);
  const whole = (v, name) => Number.isInteger(v) && v >= 0 && v < 1e9 && (f.set(name, String(v)), true);
  if (path.endsWith("/decision")) {
    if (typeof body.approve !== "boolean" || (body.note != null && (typeof body.note !== "string" || body.note.length > 300))) return "invalid_request";
    f.set("approve", String(body.approve));
    if (body.note) f.set("note", body.note);
    return null;
  }
  if (path.endsWith("/end")) return whole(body.version, "version") ? null : "invalid_request";
  if (!goodReason(body.reason)) return "reason_required";
  f.set("reason", body.reason);
  if (path.endsWith("/settings")) {
    if (typeof body.secondPerson !== "boolean") return "invalid_request";
    f.set("second_person", String(body.secondPerson));
    return whole(body.version, "version") && whole(body.maxDays, "max_days") && codes(body.namers, "namer") && codes(body.decisions, "decision") ? null : "invalid_request";
  }
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (typeof body.personId !== "string" || !uuid.test(body.personId) || ![body.startsOn, body.endsOn].every(v => typeof v === "string" && day.test(v))) return "invalid_request";
  f.set("person_id", body.personId); f.set("starts_on", body.startsOn); f.set("ends_on", body.endsOn);
  return codes(body.decisions, "decision") ? null : "invalid_request";
}

const goodReason = v => typeof v === "string" && v.trim().length >= 5 && v.length <= 300;

/** The form body for staff-signin, or an error code. Only the fields the step takes are passed on. */
export function formBody(path, body, identity) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "malformed_request" };
  if (Object.keys(body).some(k => FORBIDDEN.includes(k))) return { error: "forbidden_field" };
  if (typeof body.commandId !== "string" || !uuid.test(body.commandId)) return { error: "invalid_request" };
  const f = new URLSearchParams();
  f.set("actor_ref", identity.adminId); f.set("facility_id", identity.facility); f.set("command_id", body.commandId);
  const text = (k, max) => { const v = body[k]; if (v == null || v === "") return true; if (typeof v !== "string" || v.length > max) return false; f.set(k === "roleCode" ? "role_code" : k, v); return true; };
  let ok = true;
  if (path.startsWith("/internal/workforce/director-stand-ins")) {
    const error = standInFields(path, body, f);
    if (error) return { error };
  } else if (path === "/internal/workforce/settings/proposals") {
    // Only the drawing's keys, each a short string checked again by the service; the reason is required (5 to 300 characters).
    if (typeof body.reason !== "string" || body.reason.trim().length < 5 || body.reason.length > 300) return { error: "invalid_request" };
    f.set("reason", body.reason);
    const values = body.values;
    if (!values || typeof values !== "object" || Array.isArray(values)) return { error: "invalid_request" };
    for (const [k, v] of Object.entries(values)) {
      if (!SETTING_KEYS.includes(k) || typeof v !== "string" || v.length > (k === "ejobs" ? 1200 : k === "wit" ? 600 : k === "erjobs" ? 400 : 64)) return { error: "invalid_request" };
      f.set(k, v);
    }
    if (![...f.keys()].some(k => SETTING_KEYS.includes(k))) return { error: "invalid_request" };
  } else if (path.startsWith("/internal/workforce/settings/proposals/")) {
    if (typeof body.approve !== "boolean") return { error: "invalid_request" };
    f.set("approve", String(body.approve));
    ok = text("note", 300);
  } else if (path === "/internal/workforce/staff-accounts" || (path.startsWith("/internal/workforce/staff-accounts/") && path.endsWith("/jobs"))) {
    // The person's name, department, jobs and dates. Rights are never accepted: the server takes them from the approved job.
    const create = path === "/internal/workforce/staff-accounts";
    const jobs = create ? body.jobs : [body.job];
    if (!Array.isArray(jobs) || jobs.length < 1 || jobs.length > 5) return { error: "job_required" };
    for (const j of jobs) {
      if (!j || typeof j !== "object" || typeof j.code !== "string" || !jobCode.test(j.code) || (j.head != null && typeof j.head !== "boolean")) return { error: "unknown_job" };
      f.append("job", j.head ? j.code + ":head" : j.code);
    }
    if (typeof body.departmentId !== "string" || !uuid.test(body.departmentId)) return { error: "invalid_request" };
    f.set("department_id", body.departmentId);
    const fields = [["startsAt", "starts_at", 40], ["endsAt", "ends_at", 40], ["departmentName", "department_name", 120], ...(create ? [["givenName", "given_name", 120], ["familyName", "family_name", 120], ["staffId", "staff_id", 40], ["staffIdLetters", "staff_id_letters", 6]] : [])];
    for (const [from, to, max] of fields) {
      const v = body[from];
      if (v == null || v === "") continue;
      if (typeof v !== "string" || v.length > max) return { error: "invalid_request" };
      f.set(to, v);
    }
    if (create && !(f.get("given_name")?.trim() && f.get("family_name")?.trim())) return { error: "name_required" };
  } else if (path.endsWith("/one-time-password")) {
    // The password is made by the server and shown once in its answer. A reset replaces the person's own password too, so it needs a reason.
    if (body.reset != null && typeof body.reset !== "boolean") return { error: "invalid_request" };
    if (body.reset) {
      if (!goodReason(body.reason)) return { error: "reason_required" };
      f.set("reset", "true"); f.set("reason", body.reason);
    }
  } else if (path.startsWith("/internal/workforce/staff-accounts/") && (path.endsWith("/unlock") || path.endsWith("/pin-reset"))) {
    if (!goodReason(body.reason)) return { error: "reason_required" };
    f.set("reason", body.reason);
  } else if (path.startsWith("/internal/workforce/staff-job-assignments/") && path.endsWith("/end")) {
    if (typeof body.reason !== "string" || body.reason.trim().length < 5 || body.reason.length > 500) return { error: "reason_required" };
    f.set("reason", body.reason);
  } else if (/^\/internal\/workforce\/(access|access-requests|sign-ins|privileges)\//.test(path)) {
    // The database takes 500 characters; the end of a sign-in 300, as its audit does.
    if (typeof body.reason !== "string" || body.reason.trim().length < 5 || body.reason.length > (path.includes("/sign-ins/") ? 300 : 500)) return { error: "reason_required" };
    f.set("reason", body.reason);
  } else if (path.endsWith("/changes")) {
    if (!["SUSPEND", "CLOSE", "REACTIVATE", "CHANGE_JOB"].includes(body.kind)) return { error: "invalid_request" };
    f.set("kind", body.kind);
    ok = text("reason", 500) && text("organization", 120);
    if (body.roles != null) {
      if (!Array.isArray(body.roles) || body.roles.length > 20 || body.roles.some(r => typeof r !== "string" || !code.test(r))) return { error: "invalid_request" };
      for (const r of body.roles) f.append("roles", r);
    }
  } else if (path.endsWith("/decision")) {
    if (typeof body.approve !== "boolean") return { error: "invalid_request" };
    f.set("approve", String(body.approve));
    ok = text("note", 500);
  } else if (path.endsWith("/devices/block")) {
    // V431: block or unblock the device a person last signed in from.
    if (!["BLOCK", "UNBLOCK"].includes(body.kind) || typeof body.ownerRef !== "string" || !uuid.test(body.ownerRef)) return { error: "invalid_request" };
    if (typeof body.reason !== "string" || body.reason.trim().length < 5 || body.reason.length > 300) return { error: "invalid_request" };
    f.set("kind", body.kind); f.set("owner_ref", body.ownerRef); f.set("reason", body.reason);
  } else if (path.endsWith("/retirement")) {
    ok = text("reason", 500);
  } else {
    if (typeof body.roleCode !== "string" || !code.test(body.roleCode)) return { error: "invalid_request" };
    ok = text("roleCode", 64) && text("name", 120) && text("permissions", 2000) && text("scope", 40) && text("limits", 2000) && text("reason", 500);
  }
  return ok ? { form: f } : { error: "invalid_request" };
}
