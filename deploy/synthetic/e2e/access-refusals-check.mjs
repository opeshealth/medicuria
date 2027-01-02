// SYNTHETIC DEMO ONLY. In every service, one read and one write by somebody of the wrong role, and the same two by somebody who says they
// belong to another hospital. Each must be refused. Run on the computer of the demo:
//   node deploy/synthetic/e2e/access-refusals-check.mjs
// It reads the demo accounts from init/personas.catalog and runs itself inside the web container, the one place that reaches every service by its
// own address, past the web app: a screen that hides a button proves nothing. No password or key is in this file and none is printed.
// What it does not prove: the demo has one hospital, so a token truly signed for a second one cannot exist here. The attempt alters the hospital in
// a valid token. That rows of another hospital stay hidden is checked by the database tests of each service.
import { spawnSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const at = (path, right, body) => ({ path, right, body });
// right = who may read; reader, writer = who may not. A reader without any right in the service is refused by the sign-in service itself.
// Every body is incomplete or names nothing that exists wherever the service allows it, so that even a wrongly accepted write keeps as little as possible.
export const SERVICES = [
  { name: "clinical", env: "CLINICAL", right: "triagenurse", reader: "gateattendant", writer: "gateattendant",
    read: at("/api/v1/triage/emergency/pre-alerts", "triage:read"), write: at("/api/v1/triage/emergency/pre-alerts", "triage:intake", {}) },
  { name: "operations", env: "OPS", right: "hospitaldirector", reader: "storekeeper", writer: "storekeeper",
    read: at("/api/v1/operations/governance/complaints", "gov:read"), write: at("/api/v1/operations/governance/complaints", "gov:complaints_manage", {}) },
  { name: "hr", env: "HR", right: "payrollofficer", reader: "gateattendant", writer: "gateattendant",
    read: at("/api/v1/hr/runs", "m24:payroll_read"), write: at("/api/v1/hr/periods", "m24:payroll_prepare", {}) },
  { name: "pharmacy", env: "PHARMACY", right: "pharmacist", reader: "wardnurse", writer: "wardnurse",
    read: at("/api/v1/pharmacy/dispenses", "pharmacy.read"), write: at("/api/v1/pharmacy/dispenses", "pharmacy.reserve", {}) },
  { name: "privacy", env: "PRIVACY", right: "privacyintake", reader: "wardnurse", writer: "wardnurse",
    read: at("/api/v1/privacy/retention-policies", "m32:read"),
    write: at("/api/v1/privacy/cases", "m32:case_create", { subjectRef: randomUUID(), category: "REFUSAL_CHECK", reason: "REFUSAL_CHECK" }) },
  { name: "audit", env: "AUDIT", right: "auditclerk", reader: "departmenthead", writer: "departmenthead",
    read: at("/api/v1/audit/record-openings?patient=" + randomUUID(), "m34:search"),
    write: at("/api/v1/audit/retention/holds", "m34:hold_place", { streamId: randomUUID(), reason: "REFUSAL_CHECK", authorityRef: "refusal-check" }) },
  { name: "scheduling", env: "SCHEDULING", right: "scheduler", reader: "analyticsviewer", writer: "analyticsviewer",
    read: at("/api/v1/scheduling/appointments/day?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z", "m02:read"),
    write: at("/api/v1/scheduling/facility/settings", "m02:facility_settings", {}) },
  { name: "insurance", env: "INSURANCE", right: "payeradmin", reader: "identityadmin", writer: "identityadmin",
    read: at("/api/v1/insurance/payers", "m20:read"), write: at("/api/v1/insurance/payers", "m20:configure", {}) },
  { name: "referrals", env: "REFERRAL", right: "referralclerk", reader: "analyticsviewer", writer: "analyticsviewer",
    read: at("/api/v1/referrals/page", "m16:read"), write: at("/api/v1/referrals", "m16:create", {}) },
  { name: "specialty", env: "SPECIALTY", right: "specialtyclinician", reader: "analyticsviewer", writer: "analyticsviewer",
    read: at("/api/v1/specialty/episodes", "m17:read"), write: at("/api/v1/specialty/config/packages", "m17:configure", {}) },
  { name: "nutrition", env: "NUTRITION", right: "dietician", reader: "deliveryporter", writer: "deliveryporter",
    read: at("/api/v1/nutrition/orders", "m26:order_read"), write: at("/api/v1/nutrition/orders", "m26:order_prescribe", {}) },
  { name: "portal", env: "PORTAL", right: "portaladmin", reader: "patient", writer: "portalverifier",
    read: at("/api/v1/portal/accounts", "m18:read"),
    write: at("/api/v1/portal/config", "m18:config_manage", { kind: "SERVICE", code: "REFUSAL_CHECK", active: false }) },
  { name: "content", env: "CONTENT", right: "contentauthor", reader: "wardnurse", writer: "wardnurse",
    read: at("/api/v1/content/code-systems", "m30:terminology_read"), write: at("/api/v1/content/code-systems", "m30:terminology_import", {}) },
  { name: "analytics", env: "ANALYTICS", right: "hospitaldirector", reader: "billing", writer: "billing",
    read: at("/api/v1/analytics/stat-templates?reportType=RMA_MONTHLY", "m28:stat_read"),
    write: at("/api/v1/analytics/metrics", "m28:metric_manage", { minCell: 0 }) },
  { name: "programmes", env: "PROGRAMMES", right: "programmesmaker", reader: "identityadmin", writer: "identityadmin",
    read: at("/api/v1/programmes/connection", "programmes:connection:read"), write: at("/api/v1/programmes/connection", "programmes:connection:command", {}) },
  { name: "reliability", env: "RELIABILITY", right: "reliabilityoperator", reader: "clinician", writer: "clinician",
    read: at("/api/v1/reliability/failover", "m40:health_read"), write: at("/api/v1/reliability/services", "m40:service_manage", { sloTargetPct: 0 }) },
  { name: "integrations", env: "INTEGRATION_MANAGEMENT", right: "integrationengineer", reader: "gateattendant", writer: "integrationoperator",
    read: at("/api/v1/integrations/facility-settings", "m35:read"), write: at("/api/v1/integrations/partners", "m35:partner_create", {}) },
  { name: "offline", env: "OFFLINE", right: "offlineclerk", reader: "gateattendant", writer: "offlineclerk",
    read: at("/api/v1/offline/contracts", "m38:sync_read"),
    write: at("/api/v1/offline/contracts", "m38:contract_manage", { offlineAllowed: false, requiresSafetyGate: false, mergeable: false, maxQueueAgeMinutes: 0 }) },
  { name: "fleet", env: "FLEET", right: "fleetoperator", reader: "gateattendant", writer: "fleetapprover",
    read: at("/api/v1/fleet/cells", "m39:fleet_read"), write: at("/api/v1/fleet/routes", "m39:route_manage", {}) },
];
export const personasOf = (services) => [...new Set(services.flatMap((s) => [s.right, s.reader, s.writer]))];

const HOSPITAL_CLAIMS = ["medicuria_facility", "facility_id", "medicuria_cell", "tenant_id"];
const claimsOf = (token) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
/** The same token with another hospital written in it; the signature stays the old one. */
export function otherHospital(token) {
  const [head, , signature] = token.split("."), claims = claimsOf(token);
  const named = HOSPITAL_CLAIMS.filter((name) => name in claims);
  if (!named.length) throw new Error("the token names no hospital");
  for (const name of named) claims[name] = randomUUID();
  return [head, Buffer.from(JSON.stringify(claims)).toString("base64url"), signature].join(".");
}
/** Only the expected refusal counts. A 400, a 404 or a 503 says nothing about access: not proven. */
export const verdict = (status, expected) => status === expected ? "ok" : status >= 200 && status < 300 ? "FAILED" : "NOT PROVEN";

async function inside(env) {
  const need = (name) => { if (!env[name]) throw new Error(name + " is not set"); return env[name]; };
  if (!need("MEDICURIA_SYNTHETIC_DATA_ACK").includes("SYNTHETIC-DATA-ONLY") || need("MEDICURIA_SYNTHETIC_ISSUER") !== need("MEDICURIA_OPS_OIDC_ISSUER"))
    throw new Error("this is not the demo; nothing was tried");
  const issuer = env.MEDICURIA_SYNTHETIC_ISSUER.replace(/\/$/, ""), redirect = need("MEDICURIA_OPS_WEB_ORIGIN") + "/api/operations/auth/callback";
  const client = { client_id: need("MEDICURIA_OPS_OIDC_CLIENT_ID"), client_secret: need("MEDICURIA_OPS_OIDC_CLIENT_SECRET") };
  const ask = (url, init = {}) => fetch(url, { redirect: "manual", signal: AbortSignal.timeout(20000), ...init });
  const token = async (form) => {
    const r = await ask(issuer + "/token", { method: "POST", body: new URLSearchParams({ ...form, ...client }) });
    const body = await r.json().catch(() => ({}));
    return { token: body.access_token, status: r.status, error: body.error };
  };
  const sessions = new Map();
  const signIn = (persona) => {
    if (!sessions.has(persona)) sessions.set(persona, (async () => {
      const verifier = randomBytes(48).toString("base64url");
      const r = await ask(issuer + "/authorize?" + new URLSearchParams({ response_type: "code", client_id: client.client_id, redirect_uri: redirect, scope: "openid profile",
        state: randomBytes(24).toString("base64url"), code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", login_hint: persona }));
      const code = r.status === 303 ? new URL(r.headers.get("location")).searchParams.get("code") : null;
      if (!code) throw new Error(`${persona} could not sign in (${r.status})`);
      const t = await token({ grant_type: "authorization_code", code, redirect_uri: redirect, code_verifier: verifier });
      if (!t.token) throw new Error(`${persona} got no session (${t.status})`);
      return t.token;
    })());
    return sessions.get(persona);
  };
  const serviceToken = async (persona, audience) => token({ grant_type: "urn:ietf:params:oauth:grant-type:token-exchange", subject_token: await signIn(persona),
    subject_token_type: "urn:ietf:params:oauth:token-type:access_token", requested_token_type: "urn:ietf:params:oauth:token-type:access_token", audience });
  const count = { ok: 0, FAILED: 0, "NOT PROVEN": 0 };
  const say = (result, service, what, detail) => { count[result]++; console.log(`${result.padEnd(10)}  ${service.padEnd(12)}  ${what}: ${detail}`); };

  for (const s of SERVICES) {
    try {
      const origin = need(`MEDICURIA_${s.env}_API_ORIGIN`), audience = need(`MEDICURIA_${s.env}_OIDC_AUDIENCE`);
      const call = async (bearer, route, write) => (await ask(origin + route.path, { method: write ? "POST" : "GET",
        headers: { authorization: "Bearer " + bearer, accept: "application/json", ...(write ? { "content-type": "application/json", "idempotency-key": randomUUID() } : {}) },
        ...(write ? { body: JSON.stringify(route.body) } : {}) })).status;
      const good = await serviceToken(s.right, audience);
      if (!good.token) { say("NOT PROVEN", s.name, "right role", `${s.right} got no token (${good.status} ${good.error})`); continue; }
      const allowed = await call(good.token, s.read, false);
      // Without this answer a refusal below could also come from a service that refuses everybody.
      say(allowed === 200 ? "ok" : "NOT PROVEN", s.name, "right role reads", `${s.right} ${allowed}`);
      for (const [what, persona, route, write] of [["wrong role reads", s.reader, s.read, false], ["wrong role writes", s.writer, s.write, true]]) {
        const t = await serviceToken(persona, audience);
        if (!t.token) { say(t.error === "invalid_target" ? "ok" : "NOT PROVEN", s.name, what, `${persona} refused by the sign-in service (${t.status} ${t.error})`); continue; }
        // The demo accounts change. Somebody who was given the right since is no longer the wrong role. The clinical token carries no list.
        if (claimsOf(t.token).medicuria_permissions?.includes(route.right)) { say("NOT PROVEN", s.name, what, `${persona} now holds ${route.right}; name somebody else`); continue; }
        const status = await call(t.token, route, write);
        say(verdict(status, 403), s.name, what, `${persona} ${status}`);
      }
      const altered = otherHospital(good.token);
      for (const [what, route, write] of [["other hospital reads", s.read, false], ["other hospital writes", s.write, true]]) {
        const status = await call(altered, route, write);
        say(verdict(status, 401), s.name, what, `${s.right} ${status}`);
      }
    } catch (e) { say("NOT PROVEN", s.name, "stopped", `${e.message}${e.cause?.code ? " " + e.cause.code : ""}`); }
  }
  console.log(`${count.ok} as expected, ${count.FAILED} failed, ${count["NOT PROVEN"]} not proven`);
  process.exitCode = count.ok && !count.FAILED && !count["NOT PROVEN"] ? 0 : 1;
}

function outside() {
  const listed = new Set(readFileSync(new URL("../init/personas.catalog", import.meta.url), "utf8").split(/\r?\n/).filter((l) => l && !l.startsWith("#")).map((l) => l.split("|")[1]));
  const unknown = personasOf(SERVICES).filter((p) => !listed.has(p));
  if (unknown.length) throw new Error("not in init/personas.catalog: " + unknown.join(", "));
  const run = spawnSync("docker", ["exec", "-i", process.env.DEMO_WEB_CONTAINER || "medicuria-synthetic-web-1", "sh", "-c",
    ". /run/medicuria/service.env && exec node --input-type=module -"], { input: readFileSync(new URL(import.meta.url)), stdio: ["pipe", "inherit", "inherit"] });
  if (run.error) throw run.error;
  process.exitCode = run.status ?? 1;
}

if (!import.meta.url.startsWith("file:") || !process.argv[1] || process.argv[1] === "-") await inside(process.env);
else if (/access-refusals-check\.mjs$/.test(process.argv[1])) outside();
