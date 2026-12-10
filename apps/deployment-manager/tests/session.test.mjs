// The Node preview keeps the Go server's session posture (gap register E54): no session until a bootstrap credential
// is exchanged, an unknown credential is refused, and the cookie is HttpOnly, SameSite=Strict, limited to /api/ and
// Secure whenever the server is not a plain-http loopback listener.
import {spawn} from "node:child_process";
import {readFile, rm} from "node:fs/promises";
import {test} from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {fileURLToPath} from "node:url";

const server = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "server.mjs");
const CREDENTIAL = "synthetic-preview-bootstrap-0123456789";

function start(env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [server], {
      env: {...process.env, PORT: "0", SEDM_BIND_HOST: "", SEDM_BOOTSTRAP_TOKEN: "", SEDM_REQUIRE_BOOTSTRAP_LOGIN: "", ...env},
      stdio: ["ignore", "pipe", "pipe"]
    });
    let out = "";
    const timer = setTimeout(() => { child.kill(); reject(new Error("no listening line: " + out)); }, 15000);
    const read = chunk => {
      out += chunk;
      const match = /listening on http:\/\/[^:\s]+:(\d+)/.exec(out);
      if (match) {
        clearTimeout(timer);
        resolve({child, origin: `http://127.0.0.1:${match[1]}`, output: () => out});
      }
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("exit", code => { clearTimeout(timer); reject(new Error(`server exited ${code}: ${out}`)); });
  });
}

function exchange(origin, token, headers = {}) {
  return fetch(origin + "/api/session", {method: "POST", headers: {"Content-Type": "application/json", ...headers}, body: JSON.stringify({token})});
}

const cookiePair = response => (response.headers.get("set-cookie") || "").split(";")[0];

test("there is no session until a bootstrap credential is exchanged", async () => {
  const running = await start({SEDM_BOOTSTRAP_TOKEN: CREDENTIAL});
  try {
    const status = await fetch(running.origin + "/api/status");
    assert.equal(status.status, 401);
    assert.deepEqual(await status.json(), {error: "session_expired"});
    const forged = await fetch(running.origin + "/api/status", {headers: {Cookie: "sedm_session=active"}});
    assert.equal(forged.status, 401);
  } finally { running.child.kill(); }
});

test("a wrong credential is refused and the right one opens a cookie-bound session", async () => {
  const running = await start({SEDM_BOOTSTRAP_TOKEN: CREDENTIAL});
  try {
    assert.equal((await exchange(running.origin, "anything-at-all")).status, 401);
    assert.equal((await exchange(running.origin, "")).status, 401);
    const ok = await exchange(running.origin, CREDENTIAL);
    assert.equal(ok.status, 200);
    const body = await ok.json();
    assert.match(body.csrfToken, /^[0-9a-f]{48}$/);
    assert.ok(Date.parse(body.expiresAt) > Date.now());
    const cookie = ok.headers.get("set-cookie");
    assert.match(cookie, /^sedm_session=[0-9a-f]{64};/);
    assert.match(cookie, /; Path=\/api\//);
    assert.match(cookie, /; HttpOnly/);
    assert.match(cookie, /; SameSite=Strict/);
    assert.match(cookie, /; Max-Age=900/);
    assert.doesNotMatch(cookie, /Secure/, "plain-http loopback: a Secure cookie would never be sent back");
    assert.ok(!cookie.includes(CREDENTIAL));

    const status = await fetch(running.origin + "/api/status", {headers: {Cookie: cookiePair(ok)}});
    assert.equal(status.status, 200);
    assert.equal((await status.json()).csrfToken, body.csrfToken);
    // Another client without the cookie is still outside the session.
    assert.equal((await fetch(running.origin + "/api/status")).status, 401);
    assert.equal((await fetch(running.origin + "/api/status", {headers: {Cookie: "sedm_session=" + "0".repeat(64)}})).status, 401);
    // Commands still need the session's CSRF token.
    const denied = await fetch(running.origin + "/api/preflight", {method: "POST", headers: {Cookie: cookiePair(ok), "Content-Type": "application/json"}, body: "{}"});
    assert.equal(denied.status, 403);
    const allowed = await fetch(running.origin + "/api/preflight", {method: "POST", headers: {Cookie: cookiePair(ok), "Content-Type": "application/json", "X-CSRF-Token": body.csrfToken}, body: "{}"});
    assert.equal(allowed.status, 200);
  } finally { running.child.kill(); }
});

test("without a configured credential the server issues its own into a private file and accepts nothing else", async () => {
  const running = await start({});
  let file = "";
  try {
    assert.equal((await exchange(running.origin, "anything-at-all")).status, 401);
    file = (/bootstrap credential file (.+?)\r?\n/.exec(running.output()) || [])[1] || "";
    assert.ok(file, "the credential file is named: " + running.output());
    const issued = (await readFile(file, "utf8")).trim();
    assert.match(issued, /^[0-9a-f]{64}$/);
    assert.ok(!running.output().includes(issued), "the credential itself is never printed");
    assert.equal((await exchange(running.origin, issued)).status, 200);
  } finally {
    running.child.kill();
    if (file && path.basename(file) === "bootstrap.token" && path.basename(path.dirname(file)).startsWith("sedm-preview-")) {
      await rm(path.dirname(file), {recursive: true, force: true});
    }
  }
});

test("repeated wrong credentials lock the exchange", async () => {
  const running = await start({SEDM_BOOTSTRAP_TOKEN: CREDENTIAL});
  try {
    for (let i = 0; i < 6; i++) assert.equal((await exchange(running.origin, "wrong-" + i)).status, 401);
    assert.equal((await exchange(running.origin, CREDENTIAL)).status, 401);
  } finally { running.child.kill(); }
});

test("the cookie is Secure when the listener is not loopback or the request arrived over TLS", async () => {
  const proxied = await start({SEDM_BOOTSTRAP_TOKEN: CREDENTIAL});
  try {
    const ok = await exchange(proxied.origin, CREDENTIAL, {"X-Forwarded-Proto": "https"});
    assert.equal(ok.status, 200);
    assert.match(ok.headers.get("set-cookie"), /; Secure/);
  } finally { proxied.child.kill(); }
  const exposed = await start({SEDM_BOOTSTRAP_TOKEN: CREDENTIAL, SEDM_BIND_HOST: "0.0.0.0"});
  try {
    const ok = await exchange(exposed.origin, CREDENTIAL);
    assert.equal(ok.status, 200);
    assert.match(ok.headers.get("set-cookie"), /; Secure/);
  } finally { exposed.child.kill(); }
});

test("a configured credential that is too short stops the server instead of weakening the session", async () => {
  const outcome = await start({SEDM_BOOTSTRAP_TOKEN: "short"}).then(running => { running.child.kill(); return "started"; }, error => String(error));
  assert.match(outcome, /server exited 1[\s\S]*SEDM_BOOTSTRAP_TOKEN/);
});
