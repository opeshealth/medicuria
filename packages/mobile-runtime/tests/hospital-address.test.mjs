// A hospital that moved keeps its old issuer name only when configured.
import test from "node:test";
import assert from "node:assert/strict";
import { discover } from "../src/oidc.ts";

const doc = (issuer, extra = {}) => async () => ({ ok: true, status: 200, json: async () => ({ issuer, authorization_endpoint: issuer + "/authorize", token_endpoint: issuer + "/token", ...extra }) });
const NEW = "https://hospital.test/oidc", OLD = "https://old.test/oidc";

test("the hospital's own issuer is used as it is", async () => {
 const r = await discover(doc(NEW), NEW);
 assert.deepEqual([r.ok, r.value.issuer, r.value.token], [true, NEW, NEW + "/token"]);
});
test("a configured older name is accepted, and its addresses move onto the hospital's address", async () => {
 const r = await discover(doc(OLD, { end_session_endpoint: OLD + "/logout" }), NEW, [OLD]);
 assert.equal(r.ok, true);
 assert.deepEqual([r.value.issuer, r.value.authorization, r.value.token, r.value.endSession], [OLD, NEW + "/authorize", NEW + "/token", NEW + "/logout"]);
});
test("an issuer nobody configured is refused", async () => {
 assert.equal((await discover(doc("https://evil.test/oidc"), NEW, [OLD])).code, "issuer_mismatch");
 assert.equal((await discover(doc(OLD), NEW)).code, "issuer_mismatch");
});
test("an endpoint outside the named issuer is refused", async () => {
 assert.equal((await discover(doc(OLD, { token_endpoint: "https://evil.test/token" }), NEW, [OLD])).code, "issuer_mismatch");
 assert.equal((await discover(doc(OLD, { token_endpoint: "https://old.test/elsewhere" }), NEW, [OLD])).code, "issuer_mismatch");
});
