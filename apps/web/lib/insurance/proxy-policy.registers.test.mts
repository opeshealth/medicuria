// node --test --experimental-strip-types lib/insurance/proxy-policy.registers.test.mts
import test from "node:test";
import assert from "node:assert/strict";
import {policy,upstreamRoute} from "./proxy-policy.ts";

const id="3f2b8c1e-9a4d-4b6e-8f1a-2c3d4e5f6a7b";
test("drawn insurance registers (V537): lists, steps, create and step are allowed and mapped",()=>{
 assert.equal(policy("GET","registers/preauth"),true);
 assert.equal(upstreamRoute("registers/preauth"),"/api/v1/insurance/registers/preauth");
 assert.equal(policy("GET","register-steps/"+id),true);
 assert.equal(upstreamRoute("register-steps/"+id),"/api/v1/insurance/registers/cases/"+id+"/steps");
 assert.equal(policy("POST","register-create"),true);
 assert.equal(upstreamRoute("register-create"),"/api/v1/insurance/registers/cases");
 assert.equal(policy("POST","register-step/"+id),true);
 assert.equal(upstreamRoute("register-step/"+id),"/api/v1/insurance/registers/cases/"+id+"/step");
});
test("drawn insurance registers: unknown screens, wrong methods and bad ids are refused",()=>{
 assert.equal(policy("GET","registers/payroll"),false);
 assert.equal(policy("POST","registers/preauth"),false);
 assert.equal(policy("GET","register-create"),false);
 assert.equal(policy("POST","register-step/not-a-uuid"),false);
});
test("register setting (two-person): read, propose and decide are allowed and mapped",()=>{
 assert.equal(policy("GET","register-settings"),true);
 assert.equal(upstreamRoute("register-settings"),"/api/v1/insurance/registers/settings");
 assert.equal(policy("POST","register-setting-propose"),true);
 assert.equal(upstreamRoute("register-setting-propose"),"/api/v1/insurance/registers/settings/proposals");
 assert.equal(policy("POST","register-setting-decision/"+id),true);
 assert.equal(upstreamRoute("register-setting-decision/"+id),"/api/v1/insurance/registers/settings/proposals/"+id+"/decision");
 assert.equal(policy("POST","register-settings"),false);
});
