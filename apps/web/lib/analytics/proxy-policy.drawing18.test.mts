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

test("metric computation stays service-to-service: the browser cannot calculate an indicator", () => {
 assert.equal(isAllowed("POST",`metrics/${id}/values`),false);
 assert.equal(isAllowed("POST","schedules/not-an-id/enabled"),false);
});
