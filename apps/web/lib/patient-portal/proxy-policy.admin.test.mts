// node --test --experimental-strip-types lib/patient-portal/proxy-policy.admin.test.mts
import test from "node:test";
import assert from "node:assert/strict";
import {isAllowed,safeSegments,safeQuery} from "./proxy-policy.ts";

const id="3f2b8c1e-9a4d-4b6e-8f1a-2c3d4e5f6a7b";
test("portal settings and installer steps are reachable, nothing else under admin",()=>{
 assert.equal(isAllowed("GET","admin/settings"),true);
 assert.equal(isAllowed("GET","admin/installer-steps"),true);
 assert.equal(isAllowed("POST","admin/settings/changes"),true);
 assert.equal(isAllowed("POST","admin/installer-steps"),true);
 assert.equal(isAllowed("POST","admin/settings/changes/"+id+"/approve"),true);
 assert.equal(isAllowed("POST","admin/settings/changes/"+id+"/reject"),true);
 assert.equal(isAllowed("POST","admin/settings/changes/"+id+"/delete"),false);
 assert.equal(isAllowed("POST","admin/settings"),false);
 assert.equal(isAllowed("GET","admin/settings/changes"),false);
 assert.equal(isAllowed("GET","admin/other"),false);
});
test("five path parts are allowed for the decision, six are not",()=>{
 assert.equal(safeSegments(["admin","settings","changes",id,"approve"]),true);
 assert.equal(safeSegments(["admin","settings","changes",id,"approve","x"]),false);
});
test("admin reads take no query",()=>{
 assert.notEqual(safeQuery("admin/settings",new URLSearchParams()),null);
 assert.equal(safeQuery("admin/settings",new URLSearchParams({limit:"5"})),null);
});
test("existing routes unchanged",()=>{
 assert.equal(isAllowed("GET","accounts"),true);
 assert.equal(isAllowed("POST","releases/"+id+"/approve"),true);
 assert.equal(isAllowed("POST","threads"),false);
});
