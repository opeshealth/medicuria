// node --test --experimental-strip-types lib/patient-portal/patient-policy.drawing20.test.mts
import test from "node:test";
import assert from "node:assert/strict";
import {isAllowed as patientAllowed,safeSegments} from "./patient-policy.ts";
import {isAllowed as staffAllowed} from "./proxy-policy.ts";

const id="3f2b8c1e-9a4d-4b6e-8f1a-2c3d4e5f6a7b";
test("drawing 20 patient routes: mark seen, family requests, appointment history",()=>{
 assert.equal(patientAllowed("POST","care/seen"),true);
 assert.equal(patientAllowed("GET","care/seen"),false);
 assert.equal(patientAllowed("GET","family/requests"),true);
 assert.equal(patientAllowed("POST","family/requests"),true);
 assert.equal(patientAllowed("POST","family/requests/"+id+"/withdraw"),true);
 assert.equal(patientAllowed("POST","family/requests/"+id+"/decide"),false);
 assert.equal(patientAllowed("POST","family/requests/not-a-uuid/withdraw"),false);
 assert.equal(patientAllowed("GET","appointments/history"),true);
 assert.equal(patientAllowed("POST","family/"+id+"/remove"),true);
 assert.equal(patientAllowed("GET","family/"+id+"/remove"),false);
 assert.equal(patientAllowed("GET","profile"),true);
 assert.equal(patientAllowed("POST","profile"),false);
 assert.equal(patientAllowed("POST","profile/requests"),true);
 assert.equal(patientAllowed("POST","profile/requests/"+id+"/cancel"),true);
 assert.equal(safeSegments(["family","requests",id,"withdraw"]),true);
 assert.equal(safeSegments(["a","b","c","d","e"]),false);
});
test("drawing 20 staff routes: list and decide family-access requests only",()=>{
 assert.equal(staffAllowed("GET","proxy-requests"),true);
 assert.equal(staffAllowed("POST","proxy-requests/"+id+"/decide"),true);
 assert.equal(staffAllowed("POST","proxy-requests/"+id+"/withdraw"),false);
 assert.equal(staffAllowed("POST","proxy-requests"),false);
 assert.equal(staffAllowed("GET","profile-requests"),true);
 assert.equal(staffAllowed("POST","profile-requests/"+id+"/decide"),true);
});
test("drawing 20 consents: read and choose my own consents only",()=>{
 assert.equal(patientAllowed("GET","consents"),true);
 assert.equal(patientAllowed("POST","consents"),true);
 assert.equal(patientAllowed("POST","consents/x"),false);
});
test("drawing 20 open sessions: list mine and end one by id",()=>{
 assert.equal(patientAllowed("GET","sessions"),true);
 assert.equal(patientAllowed("POST","sessions/"+id+"/end"),true);
 assert.equal(patientAllowed("POST","sessions"),false);
 assert.equal(patientAllowed("POST","sessions/not-an-id/end"),false);
});
