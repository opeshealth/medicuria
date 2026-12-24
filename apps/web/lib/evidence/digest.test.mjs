/**
 * Fingerprint of an evidence file: made by the server for three modules only, for permitted staff, up to a set size.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {DIGEST_MAX_BYTES,digestModule,mayDigest} from "./digest.mjs";

test("only the three authority-evidence modules are accepted",()=>{
 assert.deepEqual(digestModule("M27"),{module:"M27",service:"operations",permission:"m27:evidence_request"});
 assert.deepEqual(digestModule("M16"),{module:"M16",service:"referrals",permission:"m16:evidence_request"});
 assert.deepEqual(digestModule("M32"),{module:"M32",service:"privacy",permission:"m32:evidence_request"});
 assert.deepEqual(digestModule("M22"),{module:"M22",service:"operations",permission:"m22:evidence_request"});
 for(const bad of ["M20","M24","M26","m27","","M27 ",null,undefined,"__proto__"])assert.equal(digestModule(bad),null);
});
test("the digest needs the module's evidence request permission from a verified token; unknown is refused",()=>{
 const spec=digestModule("M27");
 assert.equal(mayDigest({medicuria_permissions:["m27:evidence_request"]},spec),true);
 assert.equal(mayDigest({medicuria_permissions:["m27:evidence_issue"]},spec),false);
 assert.equal(mayDigest({medicuria_permissions:["m16:evidence_request"]},spec),false);
 assert.equal(mayDigest(null,spec),false);
 assert.equal(mayDigest({},spec),false);
});
test("the size limit is a positive whole number of bytes",()=>{assert.ok(Number.isInteger(DIGEST_MAX_BYTES)&&DIGEST_MAX_BYTES>0);});
import {readFileSync} from "node:fs";
test("no evidence panel invents a fingerprint in the browser; both use the server digest and an issue confirmation",()=>{
 for(const file of ["../../components/evidence/EvidencePanel.tsx","../../components/EvidencePanel.tsx"]){
  const src=readFileSync(new URL(file,import.meta.url),"utf8");
  assert.doesNotMatch(src,/sha256Hex|Auto-generate digest|Calculer l'empreinte/);
  assert.match(src,/digestFile\(/);
  assert.match(src,/disabled=\{busy\|\|!confirmed\}/);
 }
});
