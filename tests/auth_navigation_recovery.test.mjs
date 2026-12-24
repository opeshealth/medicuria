/**
 * A failed sign-in opened as a page shows a plain page in English or French, keeps the error status and clears the one-time cookies.
 * Scripts still get JSON.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { writeAuthNavigationError } from "../deploy/synthetic/e2e/auth-navigation.mjs";
import {operationsSignInError} from "../apps/web/lib/auth-navigation-error.mjs";
import {screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";

function render(status, { path, headers, upstream } = {}) {
  const request = {
    url: path ?? "/api/operations/auth/callback?state=private-state&code=private-code",
    headers: { host: "web-synthetic.test:13443", accept: "text/html,application/xhtml+xml",
      "sec-fetch-mode": "navigate", "sec-fetch-dest": "document", ...headers },
  };
  const result = {};
  const response = {
    writeHead(code, responseHeaders) { result.status = code; result.headers = responseHeaders; },
    end(body) { result.body = body; },
  };
  result.handled = writeAuthNavigationError(request, response, status, upstream);
  return result;
}

test("a browser identity outage has a private, localized recovery page and retains HTTP 503", () => {
  const result = render(503, { headers: { "accept-language": "en;q=0.2,fr-CM;q=0.9" } });
  assert.equal(result.status, 503);
  assert.equal(result.headers["Content-Language"], "fr");
  assert.equal(result.headers["Referrer-Policy"], "no-referrer");
  assert.match(result.headers["Cache-Control"], /no-store/);
  assert.match(result.body, /<h1>Service de connexion indisponible/);
  assert.match(result.body, /href="\/login\?lang=fr"/);
  assert.doesNotMatch(result.body, /private-state|private-code|script[ >]|operations_identity_unavailable/);
});
test("invalid or denied sign-in keeps status, authority and upstream cookie clearing", () => {
  const failed = render(400, { path: "/api/auth/oidc/callback?code=private-code", upstream: { "set-cookie": ["temporary=; Max-Age=0"] } });
  assert.equal(failed.status, 400);
  assert.ok(failed.body.includes(`href="${screenPath("G-S01")}"`));
  assert.deepEqual(failed.headers["set-cookie"], ["temporary=; Max-Age=0"]);
  assert.doesNotMatch(failed.body, /temporary|private-code/);
  assert.match(render(403).body, /Sign-in request declined/);
});
test("healthy redirects, data APIs, non-HTML requests and background calls pass through untouched", () => {
  for (const result of [
    render(200), render(302), render(303), render(503, { path: "/api/operations/proxy/orders" }),
    render(503, { headers: { host: "clinical-api-synthetic.test:8443" } }),
    render(503, { headers: { accept: "application/json" } }),
    render(503, { headers: { accept: "text/html;q=0,application/json" } }),
    render(503, { headers: { "sec-fetch-mode": "cors" } }),
    render(503, { headers: { "sec-fetch-dest": "iframe" } }),
  ]) assert.deepEqual(result, { handled: false });
});

test("direct operations sign-in failures render a private recovery document in both languages", async () => {
  for (const lang of ["en","fr"]) {
    for (const path of ["start","callback","demo-start"]) {
      const request = new Request("https://staff.hospital.internal/api/operations/auth/" + path + "?state=private-state", {
        headers: {"accept":"text/html", "accept-language":lang, "sec-fetch-mode":"navigate", "sec-fetch-dest":"document"}
      });
      const response = operationsSignInError(request, 503, "operations_identity_unavailable");
      assert.equal(response.status, 503);
      assert.equal(response.headers.get("content-language"), lang);
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
      assert.match(response.headers.get("cache-control"), /no-store/);
      assert.equal(response.headers.get("set-cookie"), null);
      const body = await response.text();
      if (lang === "fr") assert.match(body, /Réessayez dans un instant/);
      assert.match(body, /href="\/login\?/);
      assert.doesNotMatch(body, /private-state|operations_identity_unavailable|staff\.hospital\.internal/);
    }
  }
});

test("direct JSON clients retain the operations error and status", async () => {
  const request = new Request("https://staff.hospital.internal/api/operations/auth/start", {
    headers: {"accept":"application/json", "sec-fetch-mode":"cors"}
  });
  const response = operationsSignInError(request, 503, "operations_identity_unavailable");
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {error:"operations_identity_unavailable"});
});

test("the saved display language wins over the browser language and is not reset by the way back", () => {
  const french = render(503, { headers: { "accept-language": "en-US,en;q=0.9", cookie: "other=1; synq_lang=fr" } });
  assert.equal(french.headers["Content-Language"], "fr");
  assert.match(french.body, /href="\/login\?lang=fr"/);
  const english = render(503, { headers: { "accept-language": "fr", cookie: "synq_lang=en" } });
  assert.equal(english.headers["Content-Language"], "en");
  for (const cookie of ["synq_lang=\"><script>", "xsynq_lang=en", "synq_lang="]) {
    const fallback = render(503, { headers: { "accept-language": "fr", cookie } });
    assert.equal(fallback.headers["Content-Language"], "fr", cookie);
    assert.doesNotMatch(fallback.body, /<script/);
  }
});

test("every failed operations callback expires its one-use flow cookies and issues no session", async () => {
  // Runs the real route; only Next.js itself is replaced, because this check needs no web server.
  const nextStub = "data:text/javascript," + encodeURIComponent("export class NextRequest extends Request{} export class NextResponse extends Response{}");
  const hooks = registerHooks({ resolve(specifier, context, next) {
    if (specifier === "next/server") return { url: nextStub, shortCircuit: true };
    try { return next(specifier, context); }
    catch (error) { if (!specifier.startsWith(".")) throw error; return next(specifier + ".ts", context); }
  } });
  const originalFetch = globalThis.fetch, savedEnv = { ...process.env };
  try {
    const { GET } = await import("../apps/web/app/api/operations/auth/callback/route.ts");
    const issuer = "https://identity.hospital.internal", state = "s".repeat(43);
    const configured = { MEDICURIA_OPS_OIDC_ISSUER: issuer, MEDICURIA_OPS_OIDC_CLIENT_ID: "staff-web",
      MEDICURIA_OPS_WEB_ORIGIN: "https://staff.hospital.internal", MEDICURIA_OPS_API_ORIGIN: "https://api.hospital.internal" };
    const attempt = async (query, token, accept = "text/html") => {
      globalThis.fetch = async url => String(url).endsWith("openid-configuration")
        ? Response.json({ issuer, authorization_endpoint: issuer + "/authorize", token_endpoint: issuer + "/token" }) : token();
      const request = new Request("https://staff.hospital.internal/api/operations/auth/callback?" + query, {
        headers: { accept, "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" } });
      const values = { "__Host-synq_ops_oauth_state": state, "__Host-synq_ops_oauth_verifier": "v".repeat(43) };
      Object.defineProperty(request, "nextUrl", { value: new URL(request.url) });
      Object.defineProperty(request, "cookies", { value: { get: name => values[name] && { value: values[name] } } });
      return GET(request);
    };
    const good = "state=" + state + "&code=private-code";
    const reject = () => Response.json({ error_description: "private-detail" }, { status: 400 });
    Object.assign(process.env, configured);
    const failures = [
      [400, await attempt("state=forged&code=private-code", reject)],
      [400, await attempt("state=" + state + "&error=access_denied&error_description=private-detail", reject)],
      [401, await attempt(good, reject)],
      [401, await attempt(good, reject, "application/json")],
      [401, await attempt(good, () => Response.json({ token_type: "Bearer", access_token: "short", expires_in: 900 }))],
      [503, await attempt(good, () => { throw new Error("private-detail"); })],
    ];
    delete process.env.MEDICURIA_OPS_OIDC_ISSUER;
    failures.push([503, await attempt(good, reject)]);
    for (const [status, response] of failures) {
      assert.equal(response.status, status);
      assert.equal(response.headers.get("location"), null);
      assert.match(response.headers.get("cache-control"), /no-store/);
      assert.deepEqual(response.headers.getSetCookie(), ["oauth_state", "oauth_verifier", "demo_role"].map(name =>
        "__Host-synq_ops_" + name + "=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax"));
      assert.doesNotMatch(await response.text(), /private-code|private-detail|hospital\.internal/);
    }
  } finally {
    hooks.deregister();
    globalThis.fetch = originalFetch;
    for (const name of Object.keys(process.env)) if (!(name in savedEnv)) delete process.env[name];
    Object.assign(process.env, savedEnv);
  }
});
