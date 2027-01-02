/** Shared by reads.js and writes.js: settings, the two ways to sign in, requests and figures. Prints no account, cookie, code or patient. */
import http from "k6/http";
import { Counter, Rate, Trend } from "k6/metrics";
import { DEMO_ISSUER, allowed, parts, privateAddress, target } from "./guard.js";
import { DESKS } from "./desks.js";

const MARKED = __ENV.LOAD_TEST_STACK_HOST || "";
const allow = address => allowed(address, MARKED);
// Checked while the script loads: with a refused address no request is ever sent.
export const WEB = allow(__ENV.BASE_URL || "https://medicuria.hospital:13443").origin;
const ISSUER = allow(__ENV.ISSUER_URL || DEMO_ISSUER).origin;
const STAFF_SIGN_IN = __ENV.SIGNIN === "staff";
/**
 * Only for SIGNIN=staff: a file outside the repository with test accounts of a test stack, [{"desk","staff_id","method":"PIN"|"PASSWORD","secret"}].
 * An account that must still choose its password and PIN cannot be used.
 */
const ACCOUNTS = STAFF_SIGN_IN ? JSON.parse(open(__ENV.ACCOUNTS_FILE)) : [];

const ACCESS = "__Host-synq_ops_access", CSRF = "__Host-synq_ops_csrf";
export const metrics = {
  signin: new Trend("signin_ms", true), signinFailed: new Rate("signin_failed"),
  page: new Trend("page_ms", true), list: new Trend("list_ms", true), write: new Trend("write_ms", true),
  errors: new Rate("errors"), refused: new Rate("refused"), answers: new Counter("answers"), ended: new Counter("sessions_ended"),
};

/** The names of the demo must lead to a computer in the building; asked once, before anybody signs in. */
export function checkStack() {
  for (const address of [WEB + "/api/health", ISSUER + "/.well-known/openid-configuration"]) {
    const res = http.get(address, { redirects: 0, tags: { name: "check" } }), host = parts(address).host;
    if (!res.status) throw new Error("No answer from " + host + ". Is the stack running, and is the name given to Docker with --add-host?");
    if (host !== MARKED && !privateAddress(res.remote_ip)) throw new Error("Load test refused: " + host + " leads to a public address, not to the demo.");
  }
  metrics.answers.add(0);
}

const step = (method, address, body, jar, headers) =>
  http.request(method, address, body, { jar, redirects: 0, timeout: "30s", headers: headers || {}, tags: { name: "sign-in", kind: "signin" } });
const redirected = res => res.status >= 300 && res.status < 400 && !!res.headers.Location;
const cookie = (jar, name) => { const v = jar.cookiesForURL(WEB + "/")[name]; return v && v[0] ? v[0] : ""; };

/** Follows the redirects one by one, each checked first. Ends at a page, or at the first address of the web app after the callback. */
function follow(res, from, jar) {
  let origin = from;
  for (let n = 0; n < 10 && redirected(res); n++) {
    const to = allow(target(res.headers.Location, origin));
    if (to.origin === WEB && cookie(jar, ACCESS)) return { home: to.path };
    origin = to.origin;
    res = step("GET", to.origin + to.path, null, jar);
  }
  return { res, origin };
}
const plain = s => s.replace(/&amp;/g, "&").replace(/&#x2F;|&#47;/gi, "/");
function field(html, name) {
  const tag = (html.match(/<input\b[^>]*>/g) || []).find(t => t.indexOf('name="' + name + '"') > 0), m = tag && /\bvalue="([^"]*)"/.exec(tag);
  return m ? plain(m[1]) : "";
}
function buttonSignIn(desk, seat, jar) {
  // Each job has two demo accounts. People beyond that share them, each with a session of their own.
  const jobs = DESKS[desk].jobs.flatMap(j => [j, j + "-2"]), role = jobs[seat % jobs.length];
  return follow(step("POST", WEB + "/api/operations/auth/demo-start", { role }, jar, { Origin: WEB }), WEB, jar);
}
function staffSignIn(desk, seat, jar) {
  const own = ACCOUNTS.filter(a => a.desk === desk), a = own[seat % own.length];
  if (!a) return {};
  const at = follow(step("GET", WEB + "/api/operations/auth/start", null, jar), WEB, jar);
  if (!at.res || at.res.status !== 200) return at;
  const html = String(at.res.body), forms = html.match(/<form\b[\s\S]*?<\/form>/g) || [], form = forms.find(f => f.indexOf('name="staff_id"') > 0);
  const action = form && /\baction="([^"]+)"/.exec(form);
  if (!action) return {};
  const to = allow(target(plain(action[1]), at.origin));
  const sent = { csrf: field(form, "csrf"), lang: field(form, "lang") || "en", staff_id: a.staff_id, method: a.method || "PIN", secret: a.secret };
  return follow(step("POST", to.origin + to.path, sent, jar, { Origin: to.origin }), to.origin, jar);
}
/** {jar, home} of a new session, or null. */
export function signIn(desk, seat) {
  const jar = new http.CookieJar(), from = Date.now();
  const end = STAFF_SIGN_IN ? staffSignIn(desk, seat, jar) : buttonSignIn(desk, seat, jar), ok = !!end.home;
  metrics.signinFailed.add(!ok);
  metrics.signin.add(Date.now() - from);
  if (!ok) console.warn("sign-in failed at the desk " + desk + (end.res ? ", last answer " + end.res.status : ""));
  return ok ? { jar, home: end.home, desk } : null;
}

const writing = (jar, key) => ({ Origin: WEB, "Content-Type": "application/json", "x-synq-ops-csrf": decodeURIComponent(cookie(jar, CSRF)), "Idempotency-Key": key });
export function uuid() {
  return "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
}
export function post(session, path, body, name) {
  return http.post(WEB + path, body === null ? null : JSON.stringify(body), { jar: session.jar, redirects: 0, timeout: "30s", headers: writing(session.jar, uuid()), tags: { name: name || path, desk: session.desk } });
}

const OFF = /not_authorized|not_configured|not_enabled|not_deployed|not_integrated/;
const told = {};
/**
 * good: answered. refused: this job may not read it, or the part is switched off: a quick answer that says nothing about speed, so it is counted
 * apart and never as fast. Everything else, also no answer in 30 seconds, is an error and keeps its time.
 */
export function judge(res, read, desk, trend, speak) {
  const refused = res.status === 403 || res.status === 404 || res.status === 503 && OFF.test(String(res.body)), good = res.status >= 200 && res.status < 300;
  const tags = { desk, read: read.id };
  metrics.refused.add(refused, tags);
  if (!refused) { metrics.errors.add(!good, tags); trend.add(res.timings.duration, tags); metrics.answers.add(1); }
  const line = desk + " " + read.id + " " + res.status;
  if (!good && speak && !told[line]) { told[line] = true; console.warn((refused ? "refused: " : "error: ") + line); }
  return good;
}
/** The page itself, as a browser opens it. */
export function openPage(session, speak) {
  const from = Date.now();
  let res = http.get(WEB + session.home, { jar: session.jar, redirects: 0, timeout: "30s", tags: { name: "page", desk: session.desk } });
  for (let n = 0; n < 3 && redirected(res); n++) {
    const to = allow(target(res.headers.Location, WEB));
    if (to.origin !== WEB || /^\/login/.test(to.path)) break;
    res = http.get(to.origin + to.path, { jar: session.jar, redirects: 0, timeout: "30s", tags: { name: "page", desk: session.desk } });
  }
  return judge({ status: res.status, body: "", timings: { duration: Date.now() - from } }, { id: "page " + session.desk }, session.desk, metrics.page, speak);
}
/** Several reads at once, as the page sends them. Gives the answers; `ended` when the session is over. */
export function readAll(session, reads, speak) {
  const out = { bodies: [], ended: false };
  if (!reads.length) return out;
  const answers = http.batch(reads.map(x => ({
    method: x.post ? "POST" : "GET", url: WEB + x.path, body: x.post ? JSON.stringify(x.post) : null,
    params: { jar: session.jar, redirects: 0, timeout: "30s", headers: x.post ? writing(session.jar, uuid()) : { Accept: "application/json" }, tags: { name: x.id, desk: session.desk } },
  })));
  reads.forEach((x, i) => {
    const res = answers[i], good = judge(res, x, session.desk, metrics.list, speak);
    if (res.status === 401) out.ended = true;
    let body = null;
    if (good && (x.then || x.patients)) try { body = res.json(); } catch (e) { body = null; }
    out.bodies.push(body);
  });
  return out;
}
/** What the open page does to stay signed in. False when the server says that the session is over. */
export function keepSession(session) {
  const res = post(session, "/api/operations/auth/screen-lock", { action: "renew" }, "keep session");
  return !(res.status === 200 && String(res.body).indexOf('"state":"ended"') >= 0);
}

const insecure = MARKED === "" || __ENV.INSECURE_TLS === "1";
/** The demo signs its own certificate, so it is not checked there. On a marked host it is, unless INSECURE_TLS=1. */
export const baseOptions = {
  insecureSkipTLSVerify: insecure, batch: 20, batchPerHost: 20, setupTimeout: "60s", discardResponseBodies: false,
  summaryTrendStats: ["med", "p(95)", "p(99)", "max"],
};
