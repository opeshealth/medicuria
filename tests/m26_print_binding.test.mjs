import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
const catalog = JSON.parse(read("apps/web/app/ui/printables/catalog-reh.json"));
const binding = JSON.parse(read("apps/web/app/ui/printables/data-bindings-m26.json"));
const gate = read("apps/web/app/ui/printables/issuance-gate.ts");

test("every bound template exists in catalog-reh.json as an M26 template and every field label matches", () => {
  for (const b of binding.bindings) {
    const t = catalog.find((c) => c.id === b.templateId);
    assert.ok(t, b.templateId);
    assert.equal(t.module, "M26");
    const labels = t.sections.flatMap((s) => s.fields).sort();
    assert.deepEqual(Object.keys(b.fields).sort(), labels, b.templateId);
  }
});

test("binding never approves a template: statuses stay blank/unapproved and the gate still denies issuance", () => {
  for (const t of catalog) assert.equal(t.status, "BLANK_SPECIMEN_UNAPPROVED", t.id);
  assert.match(gate, /blockers\.push\("templateApprovalNotRecorded"\)/);
  assert.match(gate, /blockers\.push\("productionIssuanceServiceNotImplemented"\)/);
  assert.match(gate, /allowed:false/);
  assert.ok(!JSON.stringify(binding).includes("APPROVED_TEMPLATE_VERSION"));
});

test("binding endpoints exist in the M26 OpenAPI contract and are GET-only data models", () => {
  const spec = read("contracts/openapi/medicuria-m26-nutrition-v1.yaml");
  assert.match(spec, /\/print\/orders\/\{orderId\}:\r?\n\s+get:/);
  assert.match(spec, /\/print\/trays\/\{trayId\}:\r?\n\s+get:/);
  assert.match(spec, /issuable: \{type: boolean, enum: \[false\]\}/);
  assert.match(spec, /watermark: \{type: string, enum: \[SAMPLE_ONLY\]\}/);
});

test("the nutrition BFF proxy does not expose print or sweep routes (server-to-server only)", () => {
  const policy = read("apps/web/lib/nutrition/proxy-policy.ts");
  assert.ok(!/expiry-sweep/.test(policy));
  assert.ok(!/print/.test(policy));
});
