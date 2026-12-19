// node --test --experimental-strip-types lib/referrals/proxy-policy.registers.test.mts
import test from "node:test";
import assert from "node:assert/strict";
import {policy,upstreamRoute} from "./proxy-policy.ts";

const id="3f2b8c1e-9a4d-4b6e-8f1a-2c3d4e5f6a7b";
test("drawn referral registers (V500): lists, steps, create and step are allowed and mapped",()=>{
 assert.equal(policy("GET","registers/rprep"),true);
 assert.equal(upstreamRoute("registers/rprep"),"/api/v1/referrals/registers/rprep");
 assert.equal(policy("GET","register-steps/"+id),true);
 assert.equal(upstreamRoute("register-steps/"+id),"/api/v1/referrals/registers/cases/"+id+"/steps");
 assert.equal(policy("POST","register-create"),true);
 assert.equal(upstreamRoute("register-create"),"/api/v1/referrals/registers/cases");
 assert.equal(upstreamRoute("register-step/"+id),"/api/v1/referrals/registers/cases/"+id+"/step");
});
test("drawn referral registers: unknown screens and wrong methods are refused",()=>{
 assert.equal(policy("GET","registers/claims"),false);
 assert.equal(policy("POST","registers/rprep"),false);
 assert.equal(policy("GET","register-step/"+id),false);
});
test("register setting (two-person): read, propose and decide are allowed and mapped",()=>{
 assert.equal(policy("GET","register-settings"),true);
 assert.equal(upstreamRoute("register-settings"),"/api/v1/referrals/registers/settings");
 assert.equal(policy("POST","register-setting-propose"),true);
 assert.equal(upstreamRoute("register-setting-propose"),"/api/v1/referrals/registers/settings/proposals");
 assert.equal(policy("POST","register-setting-decision/"+id),true);
 assert.equal(upstreamRoute("register-setting-decision/"+id),"/api/v1/referrals/registers/settings/proposals/"+id+"/decision");
 assert.equal(policy("POST","register-settings"),false);
});
