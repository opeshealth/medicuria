// Mobile audit 2026-12-09: PM-02, PM-03, PM-04, PM-05, PM-06, PM-09 / OS-04 and OS-01. Real runtime code and the real
// React components; only the native host elements, the HTTP transport and the device runtime are substituted.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { authorizeUrl, discover } from "../src/oidc.ts";
import { outcomeUnknown, pcall, classify } from "../src/portal.ts";
import { MobileController, readConfig } from "../src/controller.ts";
import { codeLabel } from "../src/labels.ts";
import { dict } from "../src/i18n.ts";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "../../..");
const read = p => readFileSync(path.join(root, p), "utf8");

/* ---------- controller harness ---------- */
const prim = { randomBytes: n => new Uint8Array(randomBytes(n)), sha256: async d => new Uint8Array(createHash("sha256").update(d).digest()) };
const ISSUER = "https://issuer.test", OFFLINE = "https://api.test/api/v1/offline", PORTAL = "https://portal.test/api/v1/portal";
const jwt = c => "h." + Buffer.from(JSON.stringify(c)).toString("base64url") + ".s";
const FUTURE = () => Math.floor(Date.now() / 1000) + 900;
const tokenFor = (aud, extra = {}) => jwt({ iss: ISSUER, aud: [aud], sub: "user-1", exp: FUTURE(), medicuria_cell: "cell-1", medicuria_facility: "fac-1", medicuria_permissions: [], ...extra });
const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
const STAFF_ENV = { EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER: ISSUER, EXPO_PUBLIC_MEDICURIA_STAFF_CLIENT_ID: "staff-client", EXPO_PUBLIC_MEDICURIA_OFFLINE_API: OFFLINE, EXPO_PUBLIC_MEDICURIA_OFFLINE_AUDIENCE: "offline-aud" };
const PATIENT_ENV = { EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER: ISSUER, EXPO_PUBLIC_MEDICURIA_PATIENT_CLIENT_ID: "patient-client", EXPO_PUBLIC_MEDICURIA_PORTAL_API: PORTAL, EXPO_PUBLIC_MEDICURIA_PORTAL_AUDIENCE: "portal-aud" };

function harness({ env = STAFF_ENV, app = "staff", discovery = {}, secure = new Map(), devices = () => reply(200, []), erase = async () => undefined, openLogout } = {}) {
 const calls = [], attached = [], logouts = [];
 const device = { init: async () => ({}), unlock: async () => ({ ok: true }), lock: async r => { device.locked = r; }, identityChanged: async () => undefined, eraseDevice: async r => { await erase(r); device.erased = r; }, nudge() {} };
 const http = async (url, init) => {
  calls.push({ url, init });
  if (url.endsWith("/.well-known/openid-configuration")) return reply(200, { issuer: ISSUER, authorization_endpoint: ISSUER + "/authorize", token_endpoint: ISSUER + "/token", ...discovery });
  if (url === ISSUER + "/revoke") return reply(200, {});
  if (url === ISSUER + "/token") {
   const b = new URLSearchParams(init.body);
   if (b.get("grant_type") === "authorization_code") return reply(200, { access_token: "session-token", id_token: "id-token-1" });
   return reply(200, { access_token: tokenFor(b.get("audience")) });
  }
  if (url === OFFLINE + "/devices" && init.method === "POST") return reply(201, { id: "dev-2", enrollment: { verificationCode: "NEW-CODE", expiresAt: "2099-01-01T00:00:00Z" } });
  if (url === OFFLINE + "/devices") return devices();
  return reply(404, { error: "not_found" });
 };
 let authUrl = null;
 const redirect = `com.medicuria.${app}://oauth/callback`;
 const controller = new MobileController({
  config: readConfig(env, app), http, crypto: prim, clock: Date.now, uuid: () => "11111111-1111-4111-8111-111111111111",
  secure: { get: async k => secure.get(k) ?? null, set: async (k, v) => { secure.set(k, v); }, delete: async k => { secure.delete(k); } },
  openAuth: async url => { authUrl = url; return redirect + "?code=abc&state=" + new URL(url).searchParams.get("state"); },
  openLogout: openLogout ?? (async (url, back) => { logouts.push({ url, back }); }),
  createDevice: async () => ({ ok: true, device }), attachRuntime: d => attached.push(d)
 });
 return { controller, calls, attached, device, secure, logouts, authUrl: () => authUrl };
}
const enrolled = () => new Map([["device_enrollment_v1", JSON.stringify({ userId: "user-1", deviceKey: "synq-x", deviceId: "dev-1", registerKey: "k" })]]);
const active = () => reply(200, [{ id: "dev-1", status: "ACTIVE", boundUser: "user-1", version: 1, sessionExpiresAt: "2099-01-01T00:00:00Z" }]);

/* ---------- React harness (same approach as patient-messages.test.mjs) ---------- */
const web = createRequire(path.join(root, "apps/web/package.json")), ts = createRequire(import.meta.url)("typescript");
class Node {
 constructor(type, name, doc) { this.nodeType = type; this.nodeName = this.tagName = name; this.ownerDocument = doc; this.childNodes = []; this.parentNode = null; this.style = {}; this.namespaceURI = "http://www.w3.org/1999/xhtml"; this.nodeValue = ""; }
 get firstChild() { return this.childNodes[0] ?? null; }
 get lastChild() { return this.childNodes.at(-1) ?? null; }
 get nextSibling() { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
 insertBefore(n, before) { n.parentNode?.removeChild(n); const i = before ? this.childNodes.indexOf(before) : this.childNodes.length; this.childNodes.splice(i, 0, n); n.parentNode = this; return n; }
 appendChild(n) { return this.insertBefore(n, null); }
 removeChild(n) { this.childNodes.splice(this.childNodes.indexOf(n), 1); n.parentNode = null; return n; }
 get textContent() { return this.nodeType === 3 ? this.nodeValue : this.childNodes.map(n => n.textContent).join(""); }
 set textContent(v) { for (const n of [...this.childNodes]) this.removeChild(n); if (v) this.appendChild(this.ownerDocument.createTextNode(v)); }
 setAttribute() {} removeAttribute() {} addEventListener() {} removeEventListener() {}
}
const doc = globalThis.document ?? (() => {
 const d = new Node(9, "#document", null);
 d.createElement = n => new Node(1, n.toUpperCase(), d);
 d.createTextNode = v => Object.assign(new Node(3, "#text", d), { nodeValue: v });
 d.documentElement = d.createElement("html"); d.body = d.activeElement = d.createElement("body"); d.defaultView = globalThis;
 globalThis.window = globalThis; globalThis.document = d; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
 globalThis.HTMLIFrameElement ??= class {};
 return d;
})();
const React = web("react"), { createRoot } = web("react-dom/client"), { act, createElement: h } = React;
const host = {
 StyleSheet: { create: s => s },
 View: p => h("div", null, p.children), Text: p => h("div", null, p.children),
 Pressable: p => h("button", { disabled: !!p.disabled, onClick: p.onPress }, p.children),
 TextInput: p => h("div", { title: "input:" + p.accessibilityLabel, lang: p.value, onInput: p.onChangeText })
};
const cache = new Map();
function load(file) {
 const f = [file, file + ".ts", file + ".tsx"].find(x => /\.tsx?$/.test(x) && existsSync(x));
 if (cache.has(f)) return cache.get(f);
 const exports = {}; cache.set(f, exports);
 const js = ts.transpileModule(readFileSync(f, "utf8"), { fileName: f, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
 new Function("exports", "require", js)(exports, id => id === "react" ? React : id === "react-native" ? host : load(path.resolve(path.dirname(f), id)));
 return exports;
}
const { PatientHome, PATIENT_COPY } = load(path.join(root, "packages/mobile-runtime/ui/PatientHome.tsx"));
const { SessionCard } = load(path.join(root, "packages/mobile-runtime/ui/SessionCard.tsx"));
async function mount(element) {
 const container = doc.createElement("div"), view = createRoot(container);
 const all = (n = container) => [n, ...n.childNodes.flatMap(x => all(x))];
 const props = n => n[Object.keys(n).find(k => k.startsWith("__reactProps$"))];
 await act(async () => { view.render(element); });
 return {
  text: () => container.textContent,
  press: async label => { const b = all().find(n => n.nodeName === "BUTTON" && n.textContent === label); assert.ok(b, "button " + label); await act(async () => { props(b).onClick(); }); },
  settle: async () => { await act(async () => { await new Promise(r => setTimeout(r, 0)); }); },
  close: async () => { await act(async () => { view.unmount(); }); }
 };
}

/* ---------- PM-02 ---------- */
test("PM-02: the synthetic-stack note shows only for a synthetic or unmarked build", async () => {
 assert.equal(readConfig(STAFF_ENV, "staff").synthetic, true, "unset flag fails safe: the note is shown");
 assert.equal(readConfig({ ...STAFF_ENV, EXPO_PUBLIC_MEDICURIA_SYNTHETIC_STACK: "true" }, "staff").synthetic, true);
 assert.equal(readConfig({ ...STAFF_ENV, EXPO_PUBLIC_MEDICURIA_SYNTHETIC_STACK: "no" }, "staff").synthetic, true, "only the exact value false hides it");
 assert.equal(readConfig({ ...STAFF_ENV, EXPO_PUBLIC_MEDICURIA_SYNTHETIC_STACK: "false" }, "staff").synthetic, false);
 const unconfigured = new MobileController({ config: null, http: async () => reply(500, {}), crypto: prim, clock: Date.now, uuid: () => "u", secure: {}, openAuth: async () => null, createDevice: async () => ({ ok: false, code: "x" }), attachRuntime() {} });
 assert.equal(unconfigured.synthetic(), true);
 for (const [flag, shown] of [[undefined, true], ["false", false]]) for (const locale of ["en", "fr"]) {
  const c = harness({ env: { ...STAFF_ENV, EXPO_PUBLIC_MEDICURIA_SYNTHETIC_STACK: flag } }).controller;
  const ui = await mount(h(SessionCard, { controller: c, locale }));
  assert.equal(ui.text().includes(dict[locale].syntheticOnly), shown, `${flag} ${locale}`);
  await ui.close();
 }
 assert.ok(read("apps/patient-mobile/nativeOffline.ts").includes("EXPO_PUBLIC_MEDICURIA_SYNTHETIC_STACK: process.env.EXPO_PUBLIC_MEDICURIA_SYNTHETIC_STACK"), "the patient build passes the flag (Expo inlines static names only)");
});

/* ---------- PM-03 ---------- */
test("PM-03: sign-in asks for the password again; sign-out revokes every token and ends the issuer session", async () => {
 const discovery = { end_session_endpoint: ISSUER + "/logout", revocation_endpoint: ISSUER + "/revoke" };
 const x = harness({ discovery, secure: enrolled(), devices: active });
 await x.controller.signIn();
 assert.equal(x.controller.snapshot().status, "READY");
 assert.equal(new URL(x.authUrl()).searchParams.get("prompt"), "login");
 await x.controller.signOut();
 assert.equal(x.device.locked, "signed_out");
 assert.equal(x.controller.snapshot().status, "SIGNED_OUT");
 const revoked = x.calls.filter(c => c.url === ISSUER + "/revoke").map(c => new URLSearchParams(c.init.body));
 assert.ok(revoked.some(b => b.get("token") === "session-token"), "the sign-in token is revoked");
 const audOf = t => { try { return JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString()).aud[0]; } catch { return null; } };
 assert.ok(revoked.some(b => audOf(b.get("token")) === "offline-aud"), "the offline service token is revoked");
 assert.ok(revoked.every(b => b.get("client_id") === "staff-client" && b.get("token_type_hint") === "access_token"));
 assert.equal(x.logouts.length, 1);
 const u = new URL(x.logouts[0].url);
 assert.equal(u.origin + u.pathname, ISSUER + "/logout");
 assert.equal(u.searchParams.get("id_token_hint"), "id-token-1");
 assert.equal(u.searchParams.get("client_id"), "staff-client");
 assert.equal(u.searchParams.get("post_logout_redirect_uri"), "com.medicuria.staff://oauth/logout");
 assert.equal(x.logouts[0].back, "com.medicuria.staff://oauth/logout");
});

test("PM-03: sign-out still wipes locally when the issuer advertises nothing or the logout page fails", async () => {
 const plain = harness({ secure: enrolled(), devices: active });
 await plain.controller.signIn(); await plain.controller.signOut();
 assert.equal(plain.controller.snapshot().status, "SIGNED_OUT");
 assert.equal(plain.logouts.length, 0); assert.ok(!plain.calls.some(c => c.url.endsWith("/revoke")));
 const broken = harness({ discovery: { end_session_endpoint: ISSUER + "/logout" }, secure: enrolled(), devices: active, openLogout: async () => { throw new Error("browser"); } });
 await broken.controller.signIn(); await broken.controller.signOut();
 assert.equal(broken.controller.snapshot().status, "SIGNED_OUT");
 assert.equal(broken.controller.identity.authHeaders(), null);
});

test("PM-03: logout and revocation endpoints on another origin are ignored, never followed", async () => {
 const http = async () => reply(200, { issuer: ISSUER, authorization_endpoint: ISSUER + "/a", token_endpoint: ISSUER + "/t", end_session_endpoint: "https://evil.test/logout", revocation_endpoint: "https://evil.test/revoke" });
 const d = await discover(http, ISSUER);
 assert.equal(d.ok, true); assert.equal(d.value.endSession, null); assert.equal(d.value.revocation, null);
 assert.equal(new URL(authorizeUrl({ issuer: ISSUER, clientId: "c", redirectUri: "x://cb" }, d.value, { challenge: "c", state: "s" })).searchParams.get("prompt"), "login");
});

test("PM-03: the patient app opens sign-in and sign-out in an ephemeral browser session", () => {
 const src = read("apps/patient-mobile/nativeOffline.ts");
 assert.ok(src.includes("preferEphemeralSession: true"));
 assert.ok(src.includes("openAuthSessionAsync(url, redirectUri, EPHEMERAL)"));
 assert.ok(/openLogout: async \(url, redirectUri\) => \{ await WebBrowser\.openAuthSessionAsync\(url, redirectUri, EPHEMERAL\)/.test(src));
});

/* ---------- PM-04 ---------- */
test("PM-04: the Android window is marked FLAG_SECURE once, and a template without onCreate fails the prebuild", () => {
 const { addFlagSecure } = createRequire(import.meta.url)(path.join(root, "apps/patient-mobile/plugins/withSecureWindow.js"));
 const kotlin = "class MainActivity : ReactActivity() {\n  override fun onCreate(savedInstanceState: Bundle?) {\n    setTheme(R.style.AppTheme);\n    super.onCreate(null)\n  }\n}\n";
 const once = addFlagSecure(kotlin, "kt");
 assert.match(once, /super\.onCreate\(null\)\n\s+\/\/ medicuria: FLAG_SECURE[^\n]*\n\s+window\.setFlags\(android\.view\.WindowManager\.LayoutParams\.FLAG_SECURE, android\.view\.WindowManager\.LayoutParams\.FLAG_SECURE\)/);
 assert.equal(addFlagSecure(once, "kt"), once, "idempotent");
 const java = "public class MainActivity extends ReactActivity {\n  protected void onCreate(Bundle b) {\n    super.onCreate(null);\n  }\n}\n";
 assert.match(addFlagSecure(java, "java"), /getWindow\(\)\.setFlags\(android\.view\.WindowManager\.LayoutParams\.FLAG_SECURE, android\.view\.WindowManager\.LayoutParams\.FLAG_SECURE\);/);
 assert.throws(() => addFlagSecure("class MainActivity {}", "kt"), /FLAG_SECURE could not be added/);
});

/* ---------- PM-05 ---------- */
test("PM-05: lost connection, timeout, unreadable or gateway-timeout answers after a POST are 'may have been sent'", async () => {
 for (const f of [{ status: 0, code: "portal_unavailable" }, { status: 0, code: "portal_timeout" }, { status: 503, code: "invalid_response" }, { status: 504, code: "x" }, { status: 502, code: "x" }]) assert.equal(outcomeUnknown({ ok: false, ...f }), true, JSON.stringify(f));
 for (const f of [{ status: 401, code: "no_session" }, { status: 400, code: "invalid" }, { status: 503, code: "module_not_authorized" }, { status: 409, code: "thread_team_mismatch" }]) assert.equal(outcomeUnknown({ ok: false, ...f }), false, JSON.stringify(f));
 const hung = { base: "https://p.test", token: () => "t", uuid: () => "k", timeoutMs: 20, http: () => new Promise(() => {}) };
 const r = await pcall(hung, "POST", "appointments", { body: {} });
 assert.deepEqual(r, { ok: false, status: 0, code: "portal_timeout" });
 assert.equal(classify(r), "unavailable", "a read that times out is 'not reachable', not 'offline'");
});

for (const locale of ["en", "fr"]) test("PM-05 " + locale + ": an unanswered booking says it may have been sent, re-reads the list and keeps one key for the retry", async () => {
 const w = PATIENT_COPY[locale], posts = [];
 let listReads = 0, drop = true;
 const http = async (url, init) => {
  const route = new URL(url).pathname.split("/me/")[1];
  if (init.method === "POST") { posts.push(init.headers["Idempotency-Key"]); if (drop) throw new Error("connection lost"); return reply(201, { id: "a1" }); }
  if (route === "appointments") { listReads++; return reply(200, []); }
  if (route === "appointments/services") return reply(200, ["CARDIOLOGY"]);
  return reply(200, { sections: {} });
 };
 let n = 0;
 const portal = { base: PORTAL, token: () => "t", http, uuid: () => "key-" + (++n) };
 const ui = await mount(h(PatientHome, { controller: { portal: () => portal }, locale, activeTab: "appointments" }));
 await ui.settle();
 await ui.press(codeLabel("service", "CARDIOLOGY", locale));
 const before = listReads;
 await ui.press(w.book); await ui.settle();
 assert.ok(ui.text().includes(w.maybeSent), "says it may have been sent");
 assert.ok(!ui.text().includes(w.phase.offline), "never 'offline'");
 assert.ok(listReads > before, "the list is read again");
 drop = false;
 await ui.press(w.book); await ui.settle();
 assert.equal(posts.length, 2); assert.equal(posts[0], posts[1], "the retry replays the same request, not a second booking");
 assert.ok(ui.text().includes(w.ok));
 await ui.close();
});

test("PM-05: the 'may have been sent' wording exists in EN and FR", () => {
 assert.equal(PATIENT_COPY.en.maybeSent, "This may have been sent. Check the list before sending again.");
 assert.match(PATIENT_COPY.fr.maybeSent, /peut-être .*Vérifiez la liste avant de renvoyer/);
});

/* ---------- PM-06 ---------- */
test("PM-06: the patient app needs the portal settings, not the offline settings", async () => {
 const cfg = readConfig(PATIENT_ENV, "patient");
 assert.ok(cfg, "configured without offline settings");
 assert.equal(cfg.offlineApi, null); assert.equal(cfg.offlineAudience, null);
 assert.equal(readConfig({ EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER: ISSUER, EXPO_PUBLIC_MEDICURIA_PATIENT_CLIENT_ID: "p" }, "patient"), null, "no service at all stays locked");
 assert.equal(readConfig({ ...PATIENT_ENV, EXPO_PUBLIC_MEDICURIA_STAFF_CLIENT_ID: "s" }, "staff"), null, "the staff app still requires offline");
 const x = harness({ env: PATIENT_ENV, app: "patient" });
 await x.controller.signIn();
 const s = x.controller.snapshot();
 assert.deepEqual([s.status, s.error, s.userId], ["NOT_ENROLLED", "offline_not_used", "user-1"]);
 assert.ok(!x.calls.some(c => c.init.body && new URLSearchParams(c.init.body).get("audience") === "offline-aud"), "no offline exchange is attempted");
 assert.ok(!x.calls.some(c => c.url.startsWith(OFFLINE)));
 assert.ok(x.controller.portal()?.token(), "the portal is usable");
 assert.equal(x.controller.offlineApi(), null);
 await x.controller.enroll();
 assert.equal(x.controller.snapshot().error, "offline_not_used");
 for (const locale of ["en", "fr"]) {
  const ui = await mount(h(SessionCard, { controller: x.controller, locale }));
  assert.ok(ui.text().includes(dict[locale].signedInPortal));
  assert.ok(!ui.text().includes(dict[locale].status.NOT_ENROLLED) && !ui.text().includes(dict[locale].checkActivation), "no offline enrolment wording or action");
  await ui.close();
 }
});

/* ---------- OS-01 ---------- */
test("OS-01: after a complete erase the enrolment record is deleted and the phone can enrol again", async () => {
 const secure = enrolled();
 const x = harness({ secure, devices: () => reply(200, [{ id: "dev-1", status: "REVOKED", boundUser: "user-1", version: 3, sessionExpiresAt: "2099-01-01T00:00:00Z" }]) });
 await x.controller.signIn();
 assert.equal(x.controller.snapshot().status, "DEVICE_REVOKED");
 assert.equal(x.device.erased, "device_revoked");
 assert.equal(secure.has("device_enrollment_v1"), false, "enrolment record deleted");
 assert.equal(x.attached.at(-1), null, "the erased runtime is detached");
 // The existing screens are unchanged: signing out and in again (which enrols) registers the phone afresh.
 await x.controller.signOut(); await x.controller.signIn();
 assert.equal(x.controller.snapshot().status, "AWAITING_VERIFICATION");
 assert.equal(x.controller.snapshot().verificationCode, "NEW-CODE");
 assert.ok(x.calls.some(c => c.url === OFFLINE + "/devices" && c.init.method === "POST"), "registered again");
});

test("OS-01: an incomplete erase keeps the enrolment record, so nothing re-enrols over data still on the phone", async () => {
 const secure = enrolled();
 const x = harness({ secure, devices: () => reply(200, [{ id: "dev-1", status: "REVOKED", boundUser: "user-1", version: 3, sessionExpiresAt: "2099-01-01T00:00:00Z" }]), erase: async () => { throw new Error("disk"); } });
 await x.controller.signIn();
 assert.deepEqual([x.controller.snapshot().status, x.controller.snapshot().error], ["DEVICE_REVOKED", "erase_incomplete"]);
 assert.equal(secure.has("device_enrollment_v1"), true);
 await x.controller.signOut(); await x.controller.signIn();
 assert.ok(!x.calls.some(c => c.url === OFFLINE + "/devices" && c.init.method === "POST"), "no new registration");
});

/* ---------- OS-04 / PM-09 ---------- */
test("OS-04 / PM-09: codes read as EN/FR labels; unknown reasons never show the code", () => {
 assert.equal(codeLabel("service", "CARDIOLOGY", "fr"), "Cardiologie");
 assert.equal(codeLabel("team", "GENERAL_MEDICINE", "fr"), "Médecine générale");
 assert.equal(codeLabel("operation", "note.add", "fr"), "Ajouter une note");
 assert.equal(codeLabel("record", "note", "en"), "Note");
 assert.equal(codeLabel("reason", "command_expired", "fr"), "Expirée avant l’envoi.");
 assert.equal(codeLabel("decline", "NO_CAPACITY", "fr"), "Aucun rendez-vous n’est disponible sur cette période.");
 for (const locale of ["en", "fr"]) {
  for (const kind of ["decline", "reason"]) {
   const v = codeLabel(kind, "SOME_INTERNAL_CODE_42", locale);
   assert.ok(!/SOME|INTERNAL|42|_/.test(v), kind + " " + locale + ": " + v);
  }
  assert.equal(codeLabel("service", "SLEEP_CLINIC", locale), "Sleep clinic", "an unknown name stays readable and distinct");
  assert.ok(!/_/.test(codeLabel("operation", "unknown.op_type", locale)));
 }
 assert.notEqual(codeLabel("reason", "x", "en"), codeLabel("reason", "x", "fr"));
});

test("OS-04 / PM-09: the patient and staff screens use the label tables, not words() or raw codes", () => {
 for (const f of ["packages/mobile-runtime/ui/PatientHome.tsx", "packages/mobile-runtime/ui/StaffHome.tsx", "apps/patient-mobile/OfflinePanel.tsx"]) {
  const src = read(f);
  assert.ok(!/\bwords\(/.test(src), f + " has no words()");
  assert.ok(!src.includes(".replace(/_/g, ' ')"), f + " shows no code with underscores replaced");
  assert.ok(src.includes("codeLabel("), f);
 }
 const home = read("packages/mobile-runtime/ui/PatientHome.tsx");
 for (const use of ["codeLabel('service', a.serviceCode", "codeLabel('decline', a.declineReason", "codeLabel('team', th.teamCode", "codeLabel('service', c, locale)"]) assert.ok(home.includes(use), use);
 assert.ok(!home.includes("t.failure + f.code"), "the support code is not appended to the message");
 const staff = read("packages/mobile-runtime/ui/StaffHome.tsx");
 assert.ok(staff.includes("codeLabel('reason', r.code, langOf(t))") && staff.includes("label: codeLabel('operation', o.operationType"));
});

for (const locale of ["en", "fr"]) test("PM-09 " + locale + ": appointments show the service and decline reason in the screen language", async () => {
 const http = async url => {
  const route = new URL(url).pathname.split("/me/")[1];
  if (route === "appointments") return reply(200, [{ id: "a1", status: "DECLINED", serviceCode: "CARDIOLOGY", windowStart: "2026-12-10T08:00:00Z", windowEnd: "2026-12-12T08:00:00Z", declineReason: "NO_CAPACITY" }, { id: "a2", status: "DECLINED", serviceCode: "CARDIOLOGY", windowStart: "2026-12-10T08:00:00Z", windowEnd: "2026-12-12T08:00:00Z", declineReason: "ZZ_LOCAL_CODE" }]);
  if (route === "appointments/services") return reply(200, ["CARDIOLOGY"]);
  return reply(200, { sections: {} });
 };
 const ui = await mount(h(PatientHome, { controller: { portal: () => ({ base: PORTAL, token: () => "t", http, uuid: () => "k" }) }, locale, activeTab: "appointments" }));
 await ui.settle();
 const text = ui.text();
 assert.ok(text.includes(codeLabel("service", "CARDIOLOGY", locale)));
 assert.ok(text.includes(codeLabel("decline", "NO_CAPACITY", locale)));
 assert.ok(!text.includes("CARDIOLOGY") && !text.includes("NO_CAPACITY") && !text.includes("ZZ_LOCAL_CODE") && !/Zz local code/i.test(text), "no raw or reformatted code on screen");
 await ui.close();
});
