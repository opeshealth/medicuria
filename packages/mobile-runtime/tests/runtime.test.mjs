/**
 * Sign-in and device registration of the phone apps: a false answer, an expired token or a device not yet approved keeps the app locked.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { authorizeUrl, createPkce, discover, parseCallback, readClaims } from "../src/oidc.ts";
import { classify, pcall } from "../src/portal.ts";
import { MobileController, readConfig } from "../src/controller.ts";
import { dict } from "../src/i18n.ts";

const prim = { randomBytes: n => new Uint8Array(randomBytes(n)), sha256: async d => new Uint8Array(createHash("sha256").update(d).digest()) };
const ISSUER = "https://issuer.test", OFFLINE = "https://api.test/api/v1/offline";
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = claims => "h." + b64(claims) + ".s";
const FUTURE = () => Math.floor(Date.now() / 1000) + 900;
const offlineToken = (sub = "user-1") => jwt({ iss: ISSUER, aud: ["offline-aud"], sub, exp: FUTURE(), medicuria_cell: "cell-1", medicuria_facility: "fac-1", medicuria_permissions: ["m38:sync_read"] });
const env = { EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER: ISSUER, EXPO_PUBLIC_MEDICURIA_STAFF_CLIENT_ID: "staff-client", EXPO_PUBLIC_MEDICURIA_OFFLINE_API: OFFLINE, EXPO_PUBLIC_MEDICURIA_OFFLINE_AUDIENCE: "offline-aud" };
const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });

function harness({ sub = "user-1", devices = () => reply(200, []), register = () => reply(201, { id: "dev-1", enrollment: { verificationCode: "ABCDE-FGHJK", expiresAt: "2099-01-01T00:00:00Z" } }), secure = new Map(), token = () => offlineToken(sub), tamperState = false, unlock = { ok: true }, hrToken, clock = Date.now } = {}) {
 const calls = [], attached = [];
 const device = { init: async () => ({}), unlock: async () => unlock, lock: async r => { device.locked = r; }, identityChanged: async () => undefined, eraseDevice: async r => { device.erased = r; }, nudge() {} };
 let state = "";
 const http = async (url, init) => {
  calls.push({ url, init });
  if (url.endsWith("/.well-known/openid-configuration")) return reply(200, { issuer: ISSUER, authorization_endpoint: ISSUER + "/authorize", token_endpoint: ISSUER + "/token" });
  if (url === ISSUER + "/token" && new URLSearchParams(init.body).get("audience") === "hr-aud") return reply(200,{access_token:hrToken});
  if (url === ISSUER + "/token") return init.body.includes("authorization_code") ? reply(200, { access_token: "session" }) : reply(200, { access_token: token() });
  if (url === OFFLINE + "/devices" && init.method === "POST") return register();
  if (url === OFFLINE + "/devices") return devices();
  return reply(404, { error: "not_found" });
 };
 const controller = new MobileController({
  config: readConfig(hrToken ? {...env,EXPO_PUBLIC_MEDICURIA_HR_API:"https://hr.test/api/v1/hr",EXPO_PUBLIC_MEDICURIA_HR_AUDIENCE:"hr-aud"} : env, "staff"), http, crypto: prim, clock, uuid: () => "11111111-1111-4111-8111-111111111111",
  secure: { get: async k => secure.get(k) ?? null, set: async (k, v) => { secure.set(k, v); }, delete: async k => { secure.delete(k); } },
  openAuth: async url => { state = new URL(url).searchParams.get("state"); return "com.medicuria.staff://oauth/callback?code=abc&state=" + (tamperState ? "other" : state); },
  createDevice: async () => ({ ok: true, device }), attachRuntime: d => attached.push(d)
 });
 return { controller, calls, attached, device, secure };
}

test("PKCE: challenge is the S256 of the verifier, and values are unique per sign-in", async () => {
 const a = await createPkce(prim), b = await createPkce(prim);
 assert.equal(a.challenge, createHash("sha256").update(a.verifier).digest("base64url"));
 assert.ok(a.verifier.length >= 43);
 assert.notEqual(a.state, b.state);
 const u = new URL(authorizeUrl({ issuer: ISSUER, clientId: "c", redirectUri: "x://cb" }, { authorization: ISSUER + "/authorize", token: "" }, a));
 assert.equal(u.searchParams.get("code_challenge_method"), "S256");
 assert.equal(u.searchParams.get("redirect_uri"), "x://cb");
});

test("attendance requires a READY device and its own unexpired, matching subject and facility token",async()=>{
 let now=Date.now();
 const hr={iss:ISSUER,aud:"hr-aud",sub:"user-1",exp:Math.floor(now/1000)+30,
  medicuria_cell:"cell-1",medicuria_facility:"fac-1",medicuria_permissions:["m24:self_gate_scan"]};
 const secure=new Map([["device_enrollment_v1",JSON.stringify({userId:"user-1",deviceKey:"synq-x",deviceId:"dev-1",registerKey:"k"})]]);
 const devices=()=>reply(200,[{id:"dev-1",status:"ACTIVE",boundUser:"user-1",version:1,sessionExpiresAt:"2099-01-01T00:00:00Z"}]);
 for(const invalid of [{sub:"someone"},{aud:"other"},{medicuria_cell:"other"},{medicuria_facility:"other"},{exp:1}]){
  const h=harness({secure,devices,hrToken:jwt({...hr,...invalid})});await h.controller.signIn();assert.equal(h.controller.attendance(),null);
 }
 const pending=harness({hrToken:jwt(hr)});await pending.controller.signIn();assert.equal(pending.controller.attendance(),null);
 const h=harness({secure,devices,hrToken:jwt(hr),clock:()=>now});await h.controller.signIn();
 const session=h.controller.attendance();
 assert.deepEqual(session.permissions,["m24:self_gate_scan"]);assert.equal(session.api.token(),jwt(hr));
 now=hr.exp*1000+1;assert.equal(session.api.token(),null);assert.equal(h.controller.attendance(),null);
 now=hr.exp*1000-1;await h.controller.signOut();assert.equal(session.api.token(),null);
});

test("callback: wrong state, wrong redirect and provider errors are refused", () => {
 assert.equal(parseCallback("x://cb?code=1&state=s", "x://cb", "s").ok, true);
 assert.equal(parseCallback("x://cb?code=1&state=t", "x://cb", "s").code, "state_mismatch");
 assert.equal(parseCallback("y://cb?code=1&state=s", "x://cb", "s").code, "callback_invalid");
 assert.equal(parseCallback("x://cb?error=denied&state=s", "x://cb", "s").code, "signin_refused");
});

test("discovery: cleartext issuers and endpoints on another origin are refused", async () => {
 assert.equal((await discover(async () => reply(200, {}), "http://issuer.test")).code, "issuer_not_secure");
 const http = async () => reply(200, { issuer: ISSUER, authorization_endpoint: "https://evil.test/a", token_endpoint: ISSUER + "/t" });
 assert.equal((await discover(http, ISSUER)).code, "issuer_mismatch");
});

test("claims: wrong issuer, wrong audience and expired tokens are not a session", () => {
 const now = Date.now();
 assert.equal(readClaims(offlineToken(), ISSUER, "offline-aud", now).ok, true);
 assert.equal(readClaims(offlineToken(), "https://other.test", "offline-aud", now).code, "token_wrong_audience");
 assert.equal(readClaims(offlineToken(), ISSUER, "portal-aud", now).code, "token_wrong_audience");
 assert.equal(readClaims(jwt({ iss: ISSUER, aud: "offline-aud", sub: "u", exp: 1 }), ISSUER, "offline-aud", now).code, "token_expired");
 assert.equal(readClaims("garbage", ISSUER, "offline-aud", now).code, "token_malformed");
});

test("no configuration means locked: no network call, no sign-in", async () => {
 assert.equal(readConfig({}, "staff"), null);
 const calls = [];
 const c = new MobileController({ config: null, http: async () => { calls.push(1); return reply(500, {}); }, crypto: prim, clock: Date.now, uuid: () => "u", secure: {}, openAuth: async () => null, createDevice: async () => ({ ok: false, code: "x" }), attachRuntime() {} });
 await c.signIn();
 assert.equal(c.snapshot().status, "NOT_CONFIGURED");
 assert.equal(calls.length, 0);
});

test("first sign-in registers the device, shows the one-time code, and does not start the runtime until the server says ACTIVE", async () => {
 const h = harness();
 await h.controller.signIn();
 const s = h.controller.snapshot();
 assert.equal(s.status, "AWAITING_VERIFICATION");
 assert.equal(s.verificationCode, "ABCDE-FGHJK");
 assert.equal(h.attached.length, 0);
 const stored = [...h.secure.values()].join("");
 assert.ok(!stored.includes("ABCDE") && !stored.includes(offlineToken().slice(0, 20)), "neither the code nor a token is persisted");
 const reg = JSON.parse(h.calls.find(c => c.url === OFFLINE + "/devices" && c.init.method === "POST").init.body);
 assert.equal(reg.boundUser, "user-1");
});

test("a state mismatch on the redirect stops sign-in before any token request", async () => {
 const h = harness({ tamperState: true });
 await h.controller.signIn();
 assert.equal(h.controller.snapshot().status, "SIGNED_OUT");
 assert.equal(h.controller.snapshot().error, "state_mismatch");
 assert.ok(!h.calls.some(c => c.url === ISSUER + "/token"));
});

test("a device the server reports PENDING stays locked; ACTIVE and bound to this user unlocks and attaches the runtime", async () => {
 const secure = new Map([["device_enrollment_v1", JSON.stringify({ userId: "user-1", deviceKey: "synq-x", deviceId: "dev-1", registerKey: "k" })]]);
 const row = status => () => reply(200, [{ id: "dev-1", status, boundUser: "user-1", version: 2, sessionExpiresAt: "2099-01-01T00:00:00Z" }]);
 const pending = harness({ secure, devices: row("PENDING") });
 await pending.controller.signIn();
 assert.equal(pending.controller.snapshot().status, "AWAITING_VERIFICATION");
 assert.equal(pending.attached.length, 0);
 const active = harness({ secure, devices: row("ACTIVE") });
 await active.controller.signIn();
 assert.equal(active.controller.snapshot().status, "READY");
 assert.equal(active.attached.length, 1);
 assert.equal(active.controller.identity.deviceId(), "dev-1");
 assert.deepEqual(active.controller.identity.authHeaders(), { Authorization: "Bearer " + offlineToken().slice(0, 0) + active.controller.identity.authHeaders().Authorization.slice(7) });
});

test("refusals stay visible: no permission, wrong owner, revoked device, failed unlock", async () => {
 const denied = harness({ register: () => reply(403, { error: "forbidden" }) });
 await denied.controller.signIn();
 assert.deepEqual([denied.controller.snapshot().status, denied.controller.snapshot().error], ["NOT_ENROLLED", "device_registration_not_permitted"]);
 const stored = u => new Map([["device_enrollment_v1", JSON.stringify({ userId: u, deviceKey: "synq-x", deviceId: "dev-1", registerKey: "k" })]]);
 const row = (status, boundUser = "user-1") => () => reply(200, [{ id: "dev-1", status, boundUser, version: 1, sessionExpiresAt: "2099-01-01T00:00:00Z" }]);
 const mismatch = harness({ secure: stored("user-1"), devices: row("ACTIVE", "someone-else") });
 await mismatch.controller.signIn();
 assert.equal(mismatch.controller.snapshot().error, "device_user_mismatch");
 const revoked = harness({ secure: stored("user-1"), devices: row("REVOKED") });
 await revoked.controller.signIn();
 assert.equal(revoked.controller.snapshot().status, "DEVICE_REVOKED");
 assert.equal(revoked.device.erased, "device_revoked");
 const locked = harness({ secure: stored("user-1"), devices: row("ACTIVE"), unlock: { ok: false, code: "session_not_valid" } });
 await locked.controller.signIn();
 assert.deepEqual([locked.controller.snapshot().status, locked.controller.snapshot().error], ["NOT_ENROLLED", "session_not_valid"]);
});

test("a second user on the phone cannot inherit or re-enrol over the first user's sealed queue", async () => {
 const secure = new Map([["device_enrollment_v1", JSON.stringify({ userId: "user-1", deviceKey: "synq-x", deviceId: "dev-1", registerKey: "k" })]]);
 const h = harness({ sub: "user-2", secure });
 await h.controller.signIn();
 assert.equal(h.controller.snapshot().error, "device_bound_to_other_user");
 assert.ok(!h.calls.some(c => c.url === OFFLINE + "/devices" && c.init.method === "POST"));
 assert.equal(h.attached.length, 0);
});

test("an expired token yields no session and no credentials; sign-out locks the runtime", async () => {
 const secure = new Map([["device_enrollment_v1", JSON.stringify({ userId: "user-1", deviceKey: "synq-x", deviceId: "dev-1", registerKey: "k" })]]);
 const h = harness({ secure, devices: () => reply(200, [{ id: "dev-1", status: "ACTIVE", boundUser: "user-1", version: 1, sessionExpiresAt: "2099-01-01T00:00:00Z" }]) });
 await h.controller.signIn();
 await h.controller.signOut();
 assert.equal(h.device.locked, "signed_out");
 assert.equal(h.controller.identity.session(), null);
 assert.equal(h.controller.identity.authHeaders(), null);
 assert.equal(h.controller.snapshot().status, "SIGNED_OUT");
});

test("portal: every request carries the subject and token; refusals keep their specific meaning", async () => {
 let seen;
 const p = { base: "https://p.test/api/v1/portal", token: () => "t", uuid: () => "k", http: async (u, i) => { seen = { u, i }; return reply(503, { error: "module_not_authorized" }); } };
 const r = await pcall(p, "GET", "home", { query: { subject: "abc" } });
 assert.equal(seen.u, "https://p.test/api/v1/portal/me/home?subject=abc");
 assert.equal(seen.i.headers.Authorization, "Bearer t");
 assert.equal(classify(r), "not_authorized");
 assert.equal(classify({ ok: false, status: 403, code: "patient_identity_unverified" }), "identity");
 assert.equal(classify({ ok: false, status: 503, code: "billing_unavailable" }), "external");
 assert.equal(classify({ ok: false, status: 401, code: "x" }), "signin");
 assert.equal(classify({ ok: false, status: 403, code: "scope_denied" }), "forbidden");
 assert.equal(classify({ ok: false, status: 0, code: "portal_unavailable" }), "offline");
 const none = await pcall({ ...p, token: () => null }, "GET", "home");
 assert.equal(none.code, "no_session");
});

test("EN and FR have the same keys, and pending-domain never reads as saved", () => {
 const shape = o => Object.entries(o).flatMap(([k, v]) => typeof v === "object" ? shape(v).map(x => k + "." + x) : [k]).sort();
 assert.deepEqual(shape(dict.en), shape(dict.fr));
 assert.match(dict.en.state.PENDING_DOMAIN, /not confirmed|do not treat/i);
 assert.match(dict.fr.state.PENDING_DOMAIN, /ne l.a pas confirm|ne la considérez pas/i);
 assert.match(dict.en.state.DUPLICATE, /not a confirmation/);
 for (const l of ["en", "fr"]) for (const s of ["QUEUED", "SUBMITTED", "PENDING_DOMAIN", "APPLIED", "DUPLICATE", "CONFLICTED", "DENIED", "EXPIRED"]) assert.ok(dict[l].state[s], s);
});
