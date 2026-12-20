import test from "node:test";
import assert from "node:assert/strict";
import {formBody,target} from "./workforce-proxy.mjs";

const id = "0a1b2c3d-1111-4222-8333-444455556666";
const me = {adminId: "11111111-2222-4333-8444-555566667777", cell: "c", facility: "22222222-3333-4444-8555-666677778888"};

test("only the drawn workforce steps reach staff-signin", () => {
  assert.equal(target("POST", ["accounts", id, "changes"]), `/internal/workforce/accounts/${id}/changes`);
  assert.equal(target("POST", ["account-changes", id, "decision"]), `/internal/workforce/account-changes/${id}/decision`);
  assert.equal(target("POST", ["roles"]), "/internal/workforce/roles");
  assert.equal(target("POST", ["roles", id, "retirement"]), `/internal/workforce/roles/${id}/retirement`);
  assert.equal(target("GET", ["lifecycle"]), "/internal/workforce/lifecycle");
  assert.equal(target("POST", ["accounts", "not-a-uuid", "changes"]), null);
  assert.equal(target("POST", ["accounts", id, "delete"]), null);
  assert.equal(target("GET", ["roles"]), null);
  assert.equal(target("PUT", ["roles"]), null);
});

test("the person and facility come from the session; the browser cannot name them", () => {
  const ok = formBody(`/internal/workforce/accounts/${id}/changes`, {commandId: id, kind: "SUSPEND", reason: "On leave"}, me);
  assert.equal(ok.form.get("actor_ref"), me.adminId);
  assert.equal(ok.form.get("facility_id"), me.facility);
  assert.equal(ok.form.get("kind"), "SUSPEND");
  assert.deepEqual(formBody(`/internal/workforce/accounts/${id}/changes`, {commandId: id, kind: "SUSPEND", actor_ref: id}, me), {error: "forbidden_field"});
  assert.deepEqual(formBody(`/internal/workforce/accounts/${id}/changes`, {kind: "SUSPEND"}, me), {error: "invalid_request"}, "a command id is required");
  assert.deepEqual(formBody(`/internal/workforce/accounts/${id}/changes`, {commandId: id, kind: "DELETE"}, me), {error: "invalid_request"});
});

test("job changes carry role codes; decisions carry a boolean; roles carry a code", () => {
  const job = formBody(`/internal/workforce/accounts/${id}/changes`, {commandId: id, kind: "CHANGE_JOB", reason: "Promoted", roles: ["ward_lead"], organization: "Surgery"}, me);
  assert.deepEqual(job.form.getAll("roles"), ["ward_lead"]);
  assert.deepEqual(formBody(`/internal/workforce/accounts/${id}/changes`, {commandId: id, kind: "CHANGE_JOB", roles: ["Bad Code"]}, me), {error: "invalid_request"});
  assert.equal(formBody(`/internal/workforce/roles/${id}/decision`, {commandId: id, approve: false, note: "Too broad"}, me).form.get("approve"), "false");
  assert.deepEqual(formBody(`/internal/workforce/roles/${id}/decision`, {commandId: id, approve: "yes"}, me), {error: "invalid_request"});
  const role = formBody("/internal/workforce/roles", {commandId: id, roleCode: "midwife", name: "Midwife", permissions: "Deliveries", scope: "Department"}, me);
  assert.equal(role.form.get("role_code"), "midwife");
});

test("device block (V431): only BLOCK or UNBLOCK of a named person's device, with a reason; never the caller's identity from the body", () => {
  assert.equal(target("POST", ["devices", "block"]), "/internal/workforce/devices/block");
  assert.equal(target("GET", ["devices", "block"]), null);
  const ok = formBody("/internal/workforce/devices/block", {commandId: id, kind: "BLOCK", ownerRef: id, reason: "Phone reported lost"}, me);
  assert.equal(ok.form.get("owner_ref"), id);
  assert.equal(ok.form.get("kind"), "BLOCK");
  assert.deepEqual(formBody("/internal/workforce/devices/block", {commandId: id, kind: "WIPE", ownerRef: id, reason: "Phone lost"}, me), {error: "invalid_request"});
  assert.deepEqual(formBody("/internal/workforce/devices/block", {commandId: id, kind: "BLOCK", ownerRef: id, reason: "x"}, me), {error: "invalid_request"});
  assert.deepEqual(formBody("/internal/workforce/devices/block", {commandId: id, kind: "BLOCK", ownerRef: id, reason: "Phone lost", actor_ref: id}, me), {error: "forbidden_field"});
});
