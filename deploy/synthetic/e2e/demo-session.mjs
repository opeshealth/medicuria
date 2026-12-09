// SYNTHETIC DEMO ONLY. Signs in as a seeded persona through the ordinary OIDC code + PKCE flow (login_hint) and calls the same
// same-origin BFF routes the screens call. Refuses any host other than the demo web origin and the synthetic issuer.
import https from "node:https";
import {randomUUID} from "node:crypto";
export const WEB = process.env.DEMO_WEB_ORIGIN || "https://medicuria.hospital:13443";
const ISSUER = (process.env.MEDICURIA_SYNTHETIC_ISSUER||"https://oidc-synthetic.test").replace(/\/$/, "");
const HOSTS = new Set([new URL(WEB).host, new URL(ISSUER).host]);

function raw(url, {method = "GET", headers = {}, body} = {}) {
  const u = new URL(url);
  if (u.protocol !== "https:" || !HOSTS.has(u.host)) throw new Error("refused host " + u.host);
  return new Promise((resolve, reject) => {
    // The demo edge uses its own throwaway CA; the host allow-list above bounds this.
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

const sessions = new Map();
export async function signIn(persona) {
  if (sessions.has(persona)) return sessions.get(persona);
  const jar = new Map();
  const keep = r => { for (const c of r.headers["set-cookie"] || []) { const [n, ...v] = c.split(";")[0].split("="); v.join("=") ? jar.set(n, v.join("=")) : jar.delete(n); } };
  const cookie = () => [...jar].map(([n, v]) => n + "=" + v).join("; ");
  const start = await raw(WEB + "/api/operations/auth/start"); keep(start);
  const authorize = new URL(start.headers.location);
  authorize.searchParams.set("login_hint", persona);
  const code = await raw(authorize.href);
  if (code.status !== 303) throw new Error(`sign-in ${persona}: issuer ${code.status} ${code.text.slice(0, 120)}`);
  const back = await raw(code.headers.location, {headers: {cookie: cookie()}}); keep(back);
  if (!jar.has("__Host-synq_ops_access")) throw new Error(`sign-in ${persona}: no session (${back.status} ${back.headers.location || ""})`);
  // The staff account id is the token subject. Read only here, in this SYNTHETIC seeding helper, to name people in the practitioner register.
  let actorId = null;
  try { actorId = JSON.parse(Buffer.from(jar.get("__Host-synq_ops_access").split(".")[1], "base64url").toString("utf8")).sub ?? null; } catch { actorId = null; }
  const session = {
    persona,
    actorId,
    async call(method, path, body, extraHeaders = {}) {
      const headers = {cookie: cookie(), accept: "application/json", ...extraHeaders};
      let payload;
      if (method === "POST" || method === "PUT") {
        payload = JSON.stringify(body ?? {});
        Object.assign(headers, {origin: WEB, "x-synq-ops-csrf": jar.get("__Host-synq_ops_csrf"), "content-type": "application/json",
          "content-length": Buffer.byteLength(payload), "idempotency-key": extraHeaders["idempotency-key"] || body?.commandId || randomUUID()});
      }
      const r = await raw(WEB + path, {method, headers, body: payload}); keep(r);
      let data; try { data = JSON.parse(r.text); } catch { data = r.text.slice(0, 300); }
      return {status: r.status, data, ok: r.status >= 200 && r.status < 300};
    },
    get(path) { return this.call("GET", path); },
    post(path, body, headers) { return this.call("POST", path, body, headers); },
    put(path, body, headers) { return this.call("PUT", path, body, headers); },
  };
  sessions.set(persona, session);
  return session;
}
