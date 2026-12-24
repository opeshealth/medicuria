/**
 * Nutrition prints: every template exists, takes its values from the documented read, and stays unapproved until the hospital approves
 * it.
 * Needs no database, browser or running service.
 */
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

// PA-15 / R-W6-02: the order and tray screens show the SAMPLE ONLY print data model, so the two GET print routes are proxied. The service
// still decides: m26:order_read or m26:delivery_read, the patient's consent purpose and the cell scope, and every model is issuable:false.
// The expiry sweep is proxied for one permission-checked action on the orders screen (m26:order_expire, checked by the service); there is
// no server scheduler for it yet. Nothing else print- or sweep-shaped may be added.
test("the nutrition BFF proxy exposes exactly the two GET print models and the permission-checked expiry sweep", async () => {
  const policy = read("apps/web/lib/nutrition/proxy-policy.ts");
  const {isAllowed} = await import("../apps/web/lib/nutrition/proxy-policy.ts");
  const U = "11111111-1111-4111-8111-111111111111";
  assert.equal((policy.match(/print\//g) ?? []).length, 2);
  assert.equal((policy.match(/expiry-sweep/g) ?? []).length, 1);
  for (const r of ["print/orders/" + U, "print/trays/" + U]) { assert.ok(isAllowed("GET", r), r); assert.ok(!isAllowed("POST", r), r); }
  assert.ok(isAllowed("POST", "orders/expiry-sweep") && !isAllowed("GET", "orders/expiry-sweep"));
  for (const r of ["print/orders/x", "print/labels/" + U, "print/orders/" + U + "/issue"]) assert.ok(!isAllowed("GET", r) && !isAllowed("POST", r), r);
  const orders = read("apps/web/components/nutrition/Orders.tsx");
  assert.match(orders, /need=\{M26\.orderExpire\}[\s\S]{0,400}"orders\/expiry-sweep"/);
  assert.match(read("services/nutrition-core/src/main/java/org/medicuria/nutrition/OrderService.java"), /a\.require\(Perm\.ORDER_EXPIRE\)/);
});
