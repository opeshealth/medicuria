// SYNTHETIC DEMO ONLY. Computes the demo metric values that seed-demo-analytics.mjs reports as BLOCKED.
// Metric computation is a service-to-service call: the browser proxy refuses it on purpose and no scheduler is deployed in this stack yet.
// This script stands in for that scheduler on the demo: it uses a persona that holds m28:compute (a demo-only grant in init/pilot-roles.catalog),
// exchanges its session for an analytics token at the synthetic issuer exactly as the BFF does, and calls analytics-core, which checks the permission itself.
// Two steps, because the sign-in runs from the host and the service is reachable only inside the stack's network:
//   node compute-demo-analytics.mjs session            (host)      prints the persona's session token
//   node compute-demo-analytics.mjs compute            (in stack)  reads DEMO_SESSION, /s/issuer/* and computes the last three months
import https from "node:https";
import {readFileSync} from "node:fs";
import {randomUUID} from "node:crypto";

const PERSONA = "analyticsengineer";
const WEB = process.env.DEMO_WEB_ORIGIN || "https://medicuria.hospital:13443";
const ISSUER = (process.env.MEDICURIA_SYNTHETIC_ISSUER||"https://oidc-synthetic.test").replace(/\/$/, "");
const HOSTS = new Set([new URL(WEB).host, new URL(ISSUER).host, "oidc-synthetic.test", "analytics-api-synthetic.test:8443"]);

function raw(url, {method = "GET", headers = {}, body} = {}) {
  const u = new URL(url);
  if (u.protocol !== "https:" || !HOSTS.has(u.host)) throw new Error("refused host " + u.host);
  return new Promise((resolve, reject) => {
    // The demo stack uses its own throwaway CA; the host allow-list above bounds this.
    const req = https.request(u, {method, headers, rejectUnauthorized: false, timeout: 30000}, res => {
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => resolve({status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString("utf8")}));
    });
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.end(body);
  });
}

async function session() {
  const jar = new Map();
  const keep = r => { for (const c of r.headers["set-cookie"] || []) { const [n, ...v] = c.split(";")[0].split("="); v.join("=") ? jar.set(n, v.join("=")) : jar.delete(n); } };
  const start = await raw(WEB + "/api/operations/auth/start"); keep(start);
  const authorize = new URL(start.headers.location);
  authorize.searchParams.set("login_hint", PERSONA);
  const code = await raw(authorize.href);
  if (code.status !== 303) throw new Error(`sign-in: issuer ${code.status}`);
  const back = await raw(code.headers.location, {headers: {cookie: [...jar].map(([n, v]) => n + "=" + v).join("; ")}}); keep(back);
  const token = jar.get("__Host-synq_ops_access");
  if (!token) throw new Error("sign-in: no session");
  process.stdout.write(token);
}

async function compute() {
  const read = f => readFileSync("/s/issuer/" + f, "utf8").trim();
  const subject = process.env.DEMO_SESSION;
  if (!subject) throw new Error("DEMO_SESSION missing");
  const form = new URLSearchParams({grant_type: "urn:ietf:params:oauth:grant-type:token-exchange", subject_token: subject,
    subject_token_type: "urn:ietf:params:oauth:token-type:access_token", requested_token_type: "urn:ietf:params:oauth:token-type:access_token",
    audience: "medicuria-synthetic-analytics", client_id: read("client_id"), client_secret: read("client_secret")}).toString();
  const discovery = JSON.parse((await raw(ISSUER + "/.well-known/openid-configuration")).text);
  const ex = await raw(discovery.token_endpoint, {method: "POST", headers: {"content-type": "application/x-www-form-urlencoded", accept: "application/json"}, body: form});
  if (ex.status !== 200) throw new Error(`exchange: HTTP ${ex.status} ${ex.text.slice(0, 160)}`);
  const bearer = JSON.parse(ex.text).access_token;
  const API = "https://analytics-api-synthetic.test:8443/api/v1/analytics/";
  const call = async (method, path, body) => {
    const payload = body ? JSON.stringify(body) : undefined;
    const headers = {authorization: "Bearer " + bearer, accept: "application/json"};
    if (payload) Object.assign(headers, {"content-type": "application/json", "content-length": Buffer.byteLength(payload), "idempotency-key": randomUUID()});
    const r = await raw(API + path, {method, headers, body: payload});
    let data; try { data = JSON.parse(r.text); } catch { data = r.text.slice(0, 200); }
    return {status: r.status, ok: r.status >= 200 && r.status < 300, data};
  };
  const list = await call("GET", "metrics?size=100");
  if (!list.ok) throw new Error(`metrics: HTTP ${list.status}`);
  const approved = list.data.items.filter(m => m.status === "APPROVED");
  const day = d => d.toISOString().slice(0, 10), now = new Date(), y = now.getUTCFullYear(), mo = now.getUTCMonth();
  // Oldest first, so the latest period is also the latest computation.
  const periods = [2, 1, 0].map(back => ({periodStart: day(new Date(Date.UTC(y, mo - back, 1))), periodEnd: back ? day(new Date(Date.UTC(y, mo - back + 1, 0))) : day(now)}));
  let failed = 0;
  for (const m of approved) for (const p of periods) {
    const r = await call("POST", `metrics/${m.id}/values`, p);
    if (!r.ok) failed++;
    console.log(`${m.metricKey} ${p.periodStart}..${p.periodEnd}: ${r.ok ? `${r.data.rows ?? "?"} row(s)` : `HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 160)}`}`);
  }
  process.exitCode = failed ? 1 : 0;
}

const mode = process.argv[2];
if (mode === "session") await session();
else if (mode === "compute") await compute();
else { console.error("usage: compute-demo-analytics.mjs session|compute"); process.exitCode = 64; }
