/**
 * The printed documents of patient registration are the seven in the catalogue, blank samples only, without an invented code or issue
 * number.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const cat=JSON.parse(readFileSync("registers/hospital-document-template-catalog-v1.json","utf8"));
const m01=cat.templates.filter(t=>t.module==="M01");

test("M01 registration/identity printables are exactly the seven catalogued templates", () => {
 assert.deepEqual(m01.map(t=>t.id).sort(),["DOC-M01-02","DOC-M01-03","DOC-M01-04","DOC-M01-05","DOC-M01-06","DOC-M01-07","P01"]);
 assert.equal(new Set(m01.map(t=>t.id)).size,m01.length);
});

test("every M01 printable is sample-only, server-authorised and carries no live data", () => {
 for (const t of m01) {
  assert.equal(t.release.mode,"SAMPLE_ONLY",t.id);
  assert.equal(t.release.clinical,"DENIED",t.id);
  // Release wording follows the runtime constant DOCUMENT_RELEASE (apps/web/app/documents/document-runtime.mjs): NOT_AUTHORIZED, NOT_LEGALLY_VALID, POLICY_PENDING. It is as closed as the earlier UNREVIEWED/UNVERIFIED/POLICY_REQUIRED wording; nothing is released.
  assert.equal(t.release.legal,"NOT_AUTHORIZED",t.id);
  assert.equal(t.release.signatures,"NOT_LEGALLY_VALID",t.id);
  assert.equal(t.release.authorization,"SERVER_REQUIRED",t.id);
  assert.equal(t.release.dataSource,"NO_LIVE_DATA",t.id);
  for (const k of ["requiresVersion","requiresIssuer","requiresTimestamp","requiresAudit"]) assert.equal(t.integrity[k],true,t.id+" "+k);
 }
});

test("no M01 printable declares a QR or issuance field: none is invented", () => {
 for (const t of m01) assert.ok(!/qr|barcode|verificationUrl/i.test(JSON.stringify(t)),t.id);
 assert.equal(m01.find(t=>t.id==="P01").mediaPolicy,"CARD_PRINTER_PROFILE_REQUIRED");
});
