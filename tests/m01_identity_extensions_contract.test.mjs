/**
 * Three identity operations are described in the API contract but not built: they can only refuse, and no handler exists for them.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const spec=JSON.parse(readFileSync("contracts/openapi/medicuria-m01-identity-extensions-fail-closed-v1.json","utf8"));
const ops=Object.entries(spec.paths).flatMap(([p,m])=>Object.entries(m).map(([verb,o])=>({p,verb,o})));

test("exactly three fail-closed operations, each authenticated and gated", () => {
 assert.equal(ops.length,3);
 const gates=new Set(spec.components.schemas.FailClosed.properties.gate.enum);
 for (const {p,verb,o} of ops) {
  assert.equal(verb,"post",p);
  assert.equal(o["x-fail-closed"],true,p);
  assert.ok(gates.has(o["x-gate"]),p);
  assert.deepEqual(o.security,[{bearerAuth:[]}],p);
 }
 assert.equal(new Set(ops.map(x=>x.o.operationId)).size,3);
});

test("no operation can succeed: only 401/403/501 are declared", () => {
 for (const {p,o} of ops) {
  assert.deepEqual(Object.keys(o.responses).sort(),["401","403","501"],p);
  assert.ok(o.responses["501"].content["application/json"].schema.$ref.endsWith("/FailClosed"),p);
 }
 assert.equal(spec.components.schemas.FailClosed.properties.code.const,"not_implemented_fail_closed");
});

test("request bodies are closed and never carry tenant, facility, actor or role scope", () => {
 for (const [name,s] of Object.entries(spec.components.schemas)) {
  if (name==="FailClosed") continue;
  assert.equal(s.additionalProperties,false,name);
  assert.ok(s.required.includes("commandId"),name);
  for (const k of Object.keys(s.properties)) assert.ok(!/tenant|cell|facility|actor|role|scope/i.test(k),name+"."+k);
 }
});

test("no handler implements these routes", () => {
 const h=readFileSync("services/clinical-core/src/main/java/org/medicuria/registration/PatientRegistryHttpHandler.java","utf8");
 for (const frag of ["guardian-relationships","health-id-link","cross-facility"]) assert.ok(!h.includes(frag),frag);
 // Owner decision 7 opened merge reversal: it needs the impact digest, and no UNMERGE gate is left behind.
 assert.ok(!h.includes("UNMERGE_POLICY_APPROVAL"));
 assert.match(h,/reversal\.request\([^;]*"impactDigest"/);
 assert.match(h,/reversal\.decide\([^;]*"impactDigest"/);
});
