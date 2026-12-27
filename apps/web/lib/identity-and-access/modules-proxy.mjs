// The module switches of the control panel: which browser calls reach the sign-in service (/internal/workforce/modules...), and the form body sent
// there. The person and facility come from the verified session only; a body naming them is refused.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const moduleId = /^(M[0-9]{2}|PROGRAMMES)$/;
const FIELDS = ["on", "version", "reason", "commandId"];

/** The service's path for a browser path and method, or null when not allowed. */
export function modulesTarget(method, segments = []) {
  if (method === "GET") return segments.length === 0 ? "/internal/workforce/modules" : null;
  if (method !== "POST" || segments.length !== 2 || segments[1] !== "switch" || !moduleId.test(segments[0])) return null;
  return `/internal/workforce/modules/${segments[0]}/switch`;
}

/** The form body of one switch, or an error code. on must be true or false itself: anything else is refused, never read as "off". */
export function switchBody(body, identity) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "malformed_request" };
  if (Object.keys(body).some(k => !FIELDS.includes(k))) return { error: "forbidden_field" };
  if (typeof body.commandId !== "string" || !uuid.test(body.commandId) || typeof body.on !== "boolean" || !Number.isSafeInteger(body.version) || body.version < 0) return { error: "invalid_request" };
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (reason.length < 5 || reason.length > 300) return { error: "reason_required" };
  return { form: new URLSearchParams({ actor_ref: identity.adminId, facility_id: identity.facility, command_id: body.commandId, on: String(body.on), version: String(body.version), reason }) };
}
