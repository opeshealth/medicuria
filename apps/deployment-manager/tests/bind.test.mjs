// The preview binds to loopback unless the operator names another address (independent review 2026-12-09 report 03 section 7).
import {spawn} from "node:child_process";
import {test} from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {fileURLToPath} from "node:url";

const server = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "server.mjs");

function listeningLine(env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [server], {env: {...process.env, PORT: "0", SEDM_BIND_HOST: "", SEDM_BOOTSTRAP_TOKEN: "synthetic-bind-test-credential", ...env}, stdio: ["ignore", "pipe", "pipe"]});
    let out = "";
    const timer = setTimeout(() => { child.kill(); reject(new Error("no listening line: " + out)); }, 15000);
    const read = chunk => {
      out += chunk;
      const line = out.split("\n").find(l => l.includes("listening on"));
      if (line) { clearTimeout(timer); child.kill(); resolve(line); }
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
  });
}

test("binds to 127.0.0.1 by default", async () => {
  assert.match(await listeningLine({}), /http:\/\/127\.0\.0\.1:/);
});

test("binds elsewhere only when SEDM_BIND_HOST names the address", async () => {
  assert.match(await listeningLine({SEDM_BIND_HOST: "0.0.0.0"}), /http:\/\/0\.0\.0\.0:/);
});
