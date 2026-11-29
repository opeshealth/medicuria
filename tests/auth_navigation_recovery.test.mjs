import test from "node:test";
import assert from "node:assert/strict";
import { writeAuthNavigationError } from "../deploy/synthetic/e2e/auth-navigation.mjs";
import {operationsSignInError} from "../apps/web/lib/auth-navigation-error.mjs";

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
  assert.match(failed.body, /href="\/workforce\/clinical\/G-S01"/);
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
