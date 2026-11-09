// A command the server accepted but its owning domain has not confirmed must never look saved.
import test from "node:test";
import assert from "node:assert/strict";
import {makeClient, DEVICE} from "./helpers.mjs";

const USER = "22222222-2222-4222-8222-222222222222";
async function pendingClient(status = "ACCEPTED_PENDING_DOMAIN", extra = {}) {
 const c = makeClient({fetch: async () => { throw new Error("unused"); }}, {binding: {deviceId: DEVICE, userId: USER, scope: "cell-A/facility-1"}});
 await c.km.unlock();
 const e = await c.queue.enqueue({commandId: "33333333-3333-4333-8333-333333333333", operationType: "note.add", recordType: "note", recordKey: "n1", baseVersion: 1, baseEpoch: 1, fields: ["text"], payload: {text: "synthetic"}, createdLocalAt: new Date(c.clock()).toISOString(), expiresAt: new Date(c.clock() + 86400_000).toISOString()});
 const reply = {deviceId: DEVICE, cursor: e.seq, serverTime: "2026-11-07T10:00:00Z", results: [{commandId: e.commandId, seq: e.seq, status, code: "accepted_pending_domain", appliedVersion: null, conflictId: null, ...extra}]};
 const calls = [];
 const verdict = {status: "ACCEPTED_PENDING_DOMAIN", outcomeCode: "accepted_pending_domain", appliedVersion: null};
 c.engine.d.transport = {submitBatch: async () => ({ok: true, status: 200, data: reply}), cursor: async () => ({ok: true, status: 200, data: {status: "ACTIVE", cursor: 1}}),
  call: async (m, p, o) => { calls.push([m, p, o]); return {ok: true, status: 200, data: {items: [{clientCommandId: e.commandId, ...verdict}]}}; }};
 return {c, e, calls, verdict};
}

test("an accepted command is PENDING_DOMAIN, not APPLIED, and its payload is released", async () => {
 const {c} = await pendingClient();
 const rep = await c.engine.syncOnce();
 assert.equal(rep.pendingDomain, 1); assert.equal(rep.applied, 0);
 const [e] = await c.queue.list();
 assert.equal(e.state, "PENDING_DOMAIN"); assert.equal(e.command, null); assert.equal(e.appliedVersion, null);
});
test("a duplicate of an unconfirmed command stays pending instead of reading as done", async () => {
 const {c} = await pendingClient("DUPLICATE", {originalStatus: "ACCEPTED_PENDING_DOMAIN"});
 const rep = await c.engine.syncOnce();
 assert.equal(rep.duplicate, 0); assert.equal(rep.pendingDomain, 1);
 assert.equal((await c.queue.list())[0].state, "PENDING_DOMAIN");
});
test("pending commands are never resent", async () => {
 const {c} = await pendingClient();
 await c.engine.syncOnce();
 assert.equal((await c.engine.syncOnce()).sent, 0);
});
test("the verdict moves it to APPLIED or DENIED; unknown stays pending", async () => {
 for (const [status, code, want] of [["APPLIED", "applied", "APPLIED"], ["REJECTED", "domain_rejected", "DENIED"], ["ACCEPTED_PENDING_DOMAIN", "accepted_pending_domain", "PENDING_DOMAIN"]]) {
  const {c, calls, verdict} = await pendingClient();
  await c.engine.syncOnce();
  Object.assign(verdict, {status, outcomeCode: code, appliedVersion: status === "APPLIED" ? 2 : null});
  await c.engine.syncOnce();
  assert.equal(calls[0][1], "/commands"); assert.equal(calls[0][2].query.deviceId, DEVICE);
  const [e] = await c.queue.list();
  assert.equal(e.state, want, status); assert.equal(e.code, code);
 }
});
