// node --test --experimental-strip-types lib/blood-bank/proxy-policy.test.mts
import test from "node:test";
import assert from "node:assert/strict";
import {policy,upstreamRoute,scopedQuery} from "./proxy-policy.ts";

const id="3f2b8c1e-9a4d-4b6e-8f1a-2c3d4e5f6a7b";
test("doctor blood requests: list, send and decide are allowed and mapped",()=>{
 assert.equal(policy("GET","requests"),true);
 assert.equal(policy("POST","requests"),true);
 assert.equal(policy("POST","request-decision/"+id),true);
 assert.equal(policy("GET","request-decision/"+id),false);
 assert.equal(upstreamRoute("requests"),"/api/v1/operations/M15/requests");
 assert.equal(upstreamRoute("request-decision/"+id),"/api/v1/operations/M15/requests/"+id+"/decision");
});
test("emergency release and its review (V1334) are explicit",()=>{
 for(const step of ["release","review"]){
  assert.equal(policy("POST","request-emergency-"+step+"/"+id),true);
  assert.equal(policy("GET","request-emergency-"+step+"/"+id),false);
  assert.equal(upstreamRoute("request-emergency-"+step+"/"+id),"/api/v1/operations/M15/requests/"+id+"/emergency-"+step);
 }
 assert.equal(policy("POST","request-emergency-close/"+id),false);
});
test("what a request form may offer is read, never written",()=>{
 assert.equal(policy("GET","request-options"),true);
 assert.equal(policy("POST","request-options"),false);
 assert.equal(upstreamRoute("request-options"),"/api/v1/operations/M15/requests/options");
});
test("request filters are checked",()=>{
 assert.equal(scopedQuery("GET",new URLSearchParams({status:"REQUESTED",patientRef:id}))?.toString(),"status=REQUESTED&patientRef="+id);
 assert.equal(scopedQuery("GET",new URLSearchParams({status:"DONE"})),null);
 assert.equal(scopedQuery("GET",new URLSearchParams({patientRef:"x"})),null);
});
test("donor routes (V621) are explicit",()=>{
 assert.equal(policy("GET","donors"),true);
 assert.equal(policy("POST","donors"),true);
 assert.equal(policy("POST","donor-step/"+id),true);
 assert.equal(policy("GET","donor-step/"+id),false);
 assert.equal(upstreamRoute("donors"),"/api/v1/operations/M15/donors");
 assert.equal(upstreamRoute("donor-step/"+id),"/api/v1/operations/M15/donors/"+id+"/step");
});
test("a setting is changed at the address of every module (control panel) and at the older one",()=>{
 for(const route of ["facility-settings/blood_request_max_units","setting/blood_request_max_units"]){
  assert.equal(policy("POST",route),true);assert.equal(policy("GET",route),false);
  assert.equal(upstreamRoute(route),"/api/v1/operations/M15/facility-settings/blood_request_max_units");
 }
 assert.equal(policy("POST","facility-settings/proposals"),true,"a key like any other: the service answers that it does not exist");
 assert.equal(policy("POST","facility-settings/Blood"),false);
});
