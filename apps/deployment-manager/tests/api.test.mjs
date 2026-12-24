/**
 * Calls from the installation wizard to the local manager: protected commands, no redirects or caching, and a refusal is never read as
 * success.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {api, ApiError} from "../src/api.ts";

test("commands carry CSRF and same-origin cookies and forbid redirects and caching", async () => {
  const previous = globalThis.fetch;
  try {
    globalThis.fetch = async (path, request) => {
      assert.equal(path, "/api/plan");
      assert.equal(request.method, "POST");
      assert.equal(request.credentials, "same-origin");
      assert.equal(request.redirect, "error");
      assert.equal(request.cache, "no-store");
      assert.equal(request.headers["X-CSRF-Token"], "fixture-csrf");
      assert.deepEqual(JSON.parse(request.body), {kind:"HospitalDeployment"});
      assert.ok(request.signal);
      return new Response('{"id":"fixture-operation","state":"PLANNED"}', {status:201});
    };
    assert.deepEqual(await api("/api/plan", "fixture-csrf", {kind:"HospitalDeployment"}), {id:"fixture-operation",state:"PLANNED"});
  } finally {globalThis.fetch = previous;}
});

test("denials and non-JSON failures cannot become successful operation states", async () => {
  const previous = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('{"error":"host_changes_not_authorized"}', {status:403});
    await assert.rejects(api("/api/execute", "csrf", {operationId:"fixture"}), error => error instanceof ApiError && error.status === 403 && error.message === "host_changes_not_authorized");
    globalThis.fetch = async () => new Response("unavailable", {status:502});
    await assert.rejects(api("/api/status", ""), error => error instanceof ApiError && error.message === "invalid_server_response");
  } finally {globalThis.fetch = previous;}
});

test("draft saves use PUT, current revision and CSRF without browser storage", async () => {
  const previous=globalThis.fetch;
  try {
    globalThis.fetch=async(path,request)=>{
      assert.equal(path,"/api/draft"); assert.equal(request.method,"PUT");
      assert.equal(request.headers["X-CSRF-Token"],"fixture-csrf");
      assert.deepEqual(JSON.parse(request.body),{version:3,configuration:'{"metadata":{"name":"draft"}}'});
      return new Response('{"version":4,"configuration":"saved"}',{status:200});
    };
    assert.deepEqual(await api("/api/draft","fixture-csrf",{version:3,configuration:'{"metadata":{"name":"draft"}}'},undefined,"PUT"),{version:4,configuration:"saved"});
  } finally {globalThis.fetch=previous;}
});
