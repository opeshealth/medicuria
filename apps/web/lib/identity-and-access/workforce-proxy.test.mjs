/**
 * Staff administration through the web server: only known steps pass, and person and facility come from the session, never from the
 * browser.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import {readFileSync} from "node:fs";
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
  for (const kind of ["account", "job"]) assert.equal(target("GET", ["staff-picks", kind, id]), `/internal/workforce/staff-picks/${kind}/${id}`);
  assert.equal(target("GET", ["staff-picks", "staff", "MED-000123-4"]), "/internal/workforce/staff-picks/staff/MED-000123-4");
  for (const bad of [["staff-picks", "staff", "../roles"], ["staff-picks", "staff", id], ["staff-picks", "account", "MED-000123-4"], ["staff-picks", "other", id], ["staff-picks", "account"]]) assert.equal(target("GET", bad), null);
  assert.equal(target("POST", ["staff-picks", "account", id]), null);
  assert.equal(target("PUT", ["roles"]), null);
});

test("who stands in for the director: the known steps and their fields, nothing else", () => {
  const base = "/internal/workforce/director-stand-ins", naming = {commandId: id, personId: id, startsOn: "2027-02-01", endsOn: "2027-02-05", decisions: ["LEAVE", "PURCHASES"], reason: "Synthetic absence"};
  assert.equal(target("GET", ["director-stand-ins"]), base);
  assert.equal(target("POST", ["director-stand-ins"]), base);
  assert.equal(target("POST", ["director-stand-ins", "settings"]), base + "/settings");
  for (const step of ["decision", "end"]) assert.equal(target("POST", ["director-stand-ins", id, step]), `${base}/${id}/${step}`);
  assert.equal(target("GET", ["director-stand-ins", id]), null);
  assert.equal(target("POST", ["director-stand-ins", id, "delete"]), null);
  const made = formBody(base, naming, me).form;
  assert.deepEqual([made.get("actor_ref"), made.get("person_id"), made.get("starts_on"), made.get("ends_on"), made.getAll("decision"), made.get("reason")], [me.adminId, id, "2027-02-01", "2027-02-05", ["LEAVE", "PURCHASES"], "Synthetic absence"]);
  assert.deepEqual(formBody(base, {...naming, reason: ""}, me), {error: "reason_required"});
  for (const wrong of [{decisions: []}, {decisions: "LEAVE"}, {startsOn: "1 February"}, {personId: "x"}]) assert.deepEqual(formBody(base, {...naming, ...wrong}, me), {error: "invalid_request"});
  assert.deepEqual(formBody(base, {...naming, facility_id: id}, me), {error: "forbidden_field"});
  assert.equal(formBody(`${base}/${id}/end`, {commandId: id, version: 1}, me).form.get("version"), "1");
  assert.deepEqual(formBody(`${base}/${id}/end`, {commandId: id}, me), {error: "invalid_request"});
  assert.equal(formBody(`${base}/${id}/decision`, {commandId: id, approve: false, note: "Somebody else"}, me).form.get("note"), "Somebody else");
  const rules = formBody(`${base}/settings`, {commandId: id, version: 0, namers: ["DIRECTOR"], maxDays: 30, decisions: ["LEAVE"], secondPerson: true, reason: "Synthetic rule"}, me).form;
  assert.deepEqual([rules.get("version"), rules.getAll("namer"), rules.get("max_days"), rules.get("second_person")], ["0", ["DIRECTOR"], "30", "true"]);
});

test("every staff administration call carries the signed identity of the person, on reads and on commands", () => {
  const route = readFileSync(new URL("../../app/api/identity-and-access/workforce/[...segments]/route.ts", import.meta.url), "utf8");
  assert.match(route, /const STAFF_TOKEN="X-Medicuria-Staff-Token"/);
  assert.equal(route.match(/fetch\(channel\.url/g).length, 2);
  assert.equal(route.match(/\[STAFF_TOKEN\]:own/g).length, 2, "a call without it is refused by staff-signin");
  assert.match(route, /own=exchanged\.token/, "the token of the session itself, never one the browser sends");
  const contract = readFileSync(new URL("../../../../contracts/openapi/medicuria-staff-signin-v1.yaml", import.meta.url), "utf8");
  assert.match(contract, /name: X-Medicuria-Staff-Token/);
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

test("staff accounts: only the contract's calls; name, department and jobs pass, rights and identity never do", () => {
  assert.equal(target("GET", ["staff-jobs"]), "/internal/workforce/staff-jobs");
  assert.equal(target("GET", ["staff-accounts", id]), `/internal/workforce/staff-accounts/${id}`);
  assert.equal(target("GET", ["staff-accounts", id, "one-time-password"]), null);
  assert.equal(target("GET", ["staff-accounts", "x"]), null);
  assert.equal(target("POST", ["staff-accounts"]), "/internal/workforce/staff-accounts");
  assert.equal(target("POST", ["staff-accounts", id]), null);
  for (const step of ["decision", "one-time-password", "jobs", "unlock", "pin-reset"]) assert.equal(target("POST", ["staff-accounts", id, step]), `/internal/workforce/staff-accounts/${id}/${step}`);
  assert.equal(target("POST", ["staff-job-assignments", id, "end"]), `/internal/workforce/staff-job-assignments/${id}/end`);
  assert.equal(target("POST", ["entitlements"]), null, "the issuer's call is not reachable from a browser");

  const create = "/internal/workforce/staff-accounts";
  const person = {commandId: id, givenName: "Test", familyName: "Nurse", departmentId: id, jobs: [{code: "JOB_NURSE", head: true}, {code: "JOB_MIDWIFE"}], startsAt: "2026-12-23T08:00:00+01:00", permissions: "everything"};
  const ok = formBody(create, person, me).form;
  assert.deepEqual(ok.getAll("job"), ["JOB_NURSE:head", "JOB_MIDWIFE"]);
  assert.equal(ok.get("actor_ref"), me.adminId);
  assert.equal(ok.get("given_name"), "Test");
  assert.equal(ok.has("permissions"), false);
  assert.deepEqual(formBody(create, {...person, jobs: []}, me), {error: "job_required"});
  assert.deepEqual(formBody(create, {...person, jobs: [{code: "admin"}]}, me), {error: "unknown_job"});
  assert.deepEqual(formBody(create, {...person, givenName: " "}, me), {error: "name_required"});
  assert.deepEqual(formBody(create, {...person, actor_ref: id}, me), {error: "forbidden_field"});
  assert.deepEqual(formBody(`${create}/${id}/jobs`, {commandId: id, job: {code: "JOB_NURSE"}, departmentId: id}, me).form.getAll("job"), ["JOB_NURSE"]);
  assert.deepEqual([...formBody(`${create}/${id}/one-time-password`, {commandId: id, one_time_password: "x"}, me).form.keys()], ["actor_ref", "facility_id", "command_id"]);
  for (const step of ["unlock", "pin-reset"]) {
    assert.deepEqual(formBody(`${create}/${id}/${step}`, {commandId: id}, me), {error: "reason_required"});
    assert.equal(formBody(`${create}/${id}/${step}`, {commandId: id, reason: "Checked at the desk"}, me).form.get("reason"), "Checked at the desk");
  }
  assert.deepEqual(formBody(`${create}/${id}/one-time-password`, {commandId: id, reset: true}, me), {error: "reason_required"}, "replacing the own password needs a reason");
  assert.equal(formBody(`${create}/${id}/one-time-password`, {commandId: id, reset: true, reason: "Forgot the password"}, me).form.get("reset"), "true");
  assert.equal(formBody("/internal/workforce/settings/proposals", {commandId: id, reason: "Owner decision", values: {hrs: "12"}}, me).form.get("hrs"), "12");
  assert.equal(formBody(`${create}/${id}/decision`, {commandId: id, approve: true}, me).form.get("approve"), "true");
  assert.deepEqual(formBody(`/internal/workforce/staff-job-assignments/${id}/end`, {commandId: id, reason: "x"}, me), {error: "reason_required"});
});

test("staff accounts: the department name goes with the request, and the three settings of adding staff can be proposed", () => {
  const made = formBody("/internal/workforce/staff-accounts", {commandId: id, givenName: "Awa", familyName: "Test", departmentId: id, departmentName: "Maternity", staffIdLetters: "MAT", jobs: [{code: "JOB_NURSE", head: false}]}, me);
  assert.equal(made.form.get("staff_id_letters"), "MAT");
  assert.equal(made.form.get("department_name"), "Maternity");
  assert.equal(made.form.get("job"), "JOB_NURSE");
  assert.deepEqual(formBody(`/internal/workforce/staff-accounts/${id}/jobs`, {commandId: id, departmentId: id, departmentName: "x".repeat(121), job: {code: "JOB_NURSE"}}, me), {error: "invalid_request"});
  const set = formBody("/internal/workforce/settings/proposals", {commandId: id, reason: "Owner decision", values: {appr: "HUMAN_RESOURCES", otp: "72", pfx: "ACC"}}, me);
  assert.equal(set.form.get("appr"), "HUMAN_RESOURCES");
  assert.equal(formBody(`/internal/workforce/staff-job-assignments/${id}/decision`, {commandId: id, approve: false, note: "Not in this service"}, me).form.get("note"), "Not in this service");
});

test("ending an access, a request, a privilege or a sign-in: one address each, always with a reason, and the person from the session", () => {
  for (const [segments, limit] of [[["access", id, "end"], 500], [["access-requests", id, "end"], 500], [["privileges", id, "withdrawal"], 500], [["sign-ins", id, "end"], 300]]) {
    const path = target("POST", segments);
    assert.equal(path, "/internal/workforce/" + segments.join("/"));
    assert.equal(target("GET", segments), null);
    const made = formBody(path, {commandId: id, reason: "Left the hospital"}, me);
    assert.deepEqual([made.form.get("actor_ref"), made.form.get("reason")], [me.adminId, "Left the hospital"]);
    for (const reason of [undefined, "no", "x".repeat(limit + 1)]) assert.deepEqual(formBody(path, {commandId: id, reason}, me), {error: "reason_required"});
  }
  assert.equal(target("GET", ["people"]), "/internal/workforce/people");
  assert.equal(target("GET", ["sign-ins"]), "/internal/workforce/sign-ins");
  for (const wrong of [["access", "me", "end"], ["access", id, "withdrawal"], ["privileges", id, "end"], ["people", id, "end"]]) assert.equal(target("POST", wrong), null);
});
