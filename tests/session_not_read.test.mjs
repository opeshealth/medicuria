/**
 * A fault while a sign-in is checked is answered 503 ("ask again") by every service, never 401 ("your session has ended").
 * Reads the source only: needs no database, browser or running service.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
const list=(pattern,where)=>execFileSync("git",["grep","-lE","--untracked",pattern,"--",where],{encoding:"utf8"}).trim().split("\n");
const read=f=>readFileSync(f,"utf8");

test("every service that checks tokens with Spring answers 503 when the sign-in keys cannot be read",()=>{
 const files=list("oauth2ResourceServer\\(","services/*/src/main/*.java");
 assert.ok(files.length>=19);
 for(const f of files)assert.match(read(f),/catch\(org\.springframework\.security\.authentication\.AuthenticationServiceException e\)\{\s*var a=[^;]+;a\.setStatus\(503\)/,f);
});
test("the clinical admission never turns an inner fault into a refused session",()=>{
 const base="services/clinical-core/src/main/java/org/medicuria/";
 for(const f of ["security/TrustedSessionAdmission","production/WorkforceGrantRoster","testdeployment/SyntheticRoster","testdeployment/SyntheticStaffRights"])
  assert.doesNotMatch(read(base+f+".java"),/catch\([^)]*(?:RuntimeException|SQLException)[^)]*\)\{[^}]*return Optional\.empty\(\)/,f);
});
test("every clinical handler that admits a person answers 503 for a fault",()=>{
 for(const f of list("earer\\.admit\\(","services/clinical-core/src/main/*.java"))
  assert.match(read(f),/catch ?\([^)]*(?:RuntimeException|AdmissionUnavailable)[^)]*\) ?\{[^}]*503/,f);
});
