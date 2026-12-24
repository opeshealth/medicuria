/**
 * The analytics proxy lets the drawn steps through as commands only: stop or start a schedule, retire a report, calculate now, ask for a
 * correction.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {isAllowed} from "./proxy-policy.ts";

const id="3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";

test("drawing 18: schedule stop/start, report and indicator retirement are forwarded as POST only", () => {
 for(const p of [`schedules/${id}/enabled`,`reports/${id}/retirement`,`metrics/${id}/retirement`]){
  assert.equal(isAllowed("POST",p),true,p);
  assert.equal(isAllowed("GET",p),false,p);
 }
});

test("drawing 18: calculate now, ask for correction and form retirement are forwarded as POST only (the service checks m28:compute, m28:stat_correction, m28:stat_template_manage)", () => {
 for(const p of [`metrics/${id}/values`,`stat-corrections/${id}/request`,`stat-templates/${id}/retirement`]){
  assert.equal(isAllowed("POST",p),true,p);
  assert.equal(isAllowed("GET",p),false,p);
 }
 assert.equal(isAllowed("POST","schedules/not-an-id/enabled"),false);
 assert.equal(isAllowed("POST","metrics/not-an-id/values"),false);
});
