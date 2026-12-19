// Drawing 15 staff account and role steps: which browser calls reach the identity deployable (staff-signin /internal/workforce/...),
// and the form body sent there. The person and facility come from the verified session only; a body naming them is refused.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const code = /^[a-z][a-z0-9_.:-]{1,63}$/;
const FORBIDDEN = ["actor_ref", "facility_id", "actorRef", "facilityId", "cell", "cellId"];

/** The staff-signin path for a browser path and method, or null when not allowed. */
export function target(method, segments) {
  if (!Array.isArray(segments) || segments.length < 1 || segments.length > 3) return null;
  const [a, b, c] = segments;
  if (method === "GET") return segments.length === 1 && a === "lifecycle" ? "/internal/workforce/lifecycle" : null;
  if (method !== "POST") return null;
  if (a === "accounts" && uuid.test(b ?? "") && c === "changes") return `/internal/workforce/accounts/${b}/changes`;
  if (a === "account-changes" && uuid.test(b ?? "") && c === "decision") return `/internal/workforce/account-changes/${b}/decision`;
  if (a === "roles" && segments.length === 1) return "/internal/workforce/roles";
  if (a === "devices" && b === "block" && segments.length === 2) return "/internal/workforce/devices/block";
  if (a === "roles" && uuid.test(b ?? "") && (c === "decision" || c === "retirement")) return `/internal/workforce/roles/${b}/${c}`;
  return null;
}

/** The form body for staff-signin, or an error code. Only the fields the step takes are passed on. */
export function formBody(path, body, identity) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "malformed_request" };
  if (Object.keys(body).some(k => FORBIDDEN.includes(k))) return { error: "forbidden_field" };
  if (typeof body.commandId !== "string" || !uuid.test(body.commandId)) return { error: "invalid_request" };
  const f = new URLSearchParams();
  f.set("actor_ref", identity.adminId); f.set("facility_id", identity.facility); f.set("command_id", body.commandId);
  const text = (k, max) => { const v = body[k]; if (v == null || v === "") return true; if (typeof v !== "string" || v.length > max) return false; f.set(k === "roleCode" ? "role_code" : k, v); return true; };
  let ok = true;
  if (path.endsWith("/changes")) {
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
