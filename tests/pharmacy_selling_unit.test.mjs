// The hospital price list sells some medicines per box and some per single item (tablet, ampoule,
// tube). The pack note on each medicine ("pack B/30", "pack TAB/1") says which. Quantity times the
// listed price is the bill, so everyone who types a quantity must see what one unit of it is.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {quantityInPacks, sellingUnit, sellingUnitLabel, withSellingUnit} from "../apps/web/lib/pharmacy/selling-unit.mjs";

test("a single item pack is sold per item", () => {
  assert.deepEqual(sellingUnit("pack TAB/1"), {container: "TAB", size: 1, perBox: false});
  assert.equal(sellingUnitLabel("pack TAB/1", "en"), "sold per tablet");
  assert.equal(sellingUnitLabel("pack TABS/1", "fr"), "vendu au comprimé");
  assert.equal(sellingUnitLabel("pack AMP/1", "en"), "sold per ampoule");
  assert.equal(sellingUnitLabel("pack VIAL/1", "fr"), "vendu au flacon");
  assert.equal(sellingUnitLabel("pack TUBE/1", "en"), "sold per tube");
  assert.equal(sellingUnitLabel("pack BTLE/1", "en"), "sold per bottle");
});

test("a box is sold per box, with its content count", () => {
  assert.deepEqual(sellingUnit("pack B/30"), {container: "B", size: 30, perBox: true});
  assert.equal(sellingUnitLabel("pack B/30", "en"), "sold per box of 30");
  assert.equal(sellingUnitLabel("pack B/30", "fr"), "vendu par boîte de 30");
  assert.equal(sellingUnitLabel("pack B/1", "en"), "sold per box");
  assert.equal(sellingUnitLabel("pack B/1", "fr"), "vendu par boîte");
  assert.equal(sellingUnitLabel("pack TAB/30", "en"), "sold per pack of 30 tablets");
  assert.equal(sellingUnitLabel("pack TIN/20", "en"), "sold per tin of 20");
});

test("a typed quantity says how many packs it is, so a tablet count is seen at once", () => {
  assert.equal(quantityInPacks("2", "pack B/14", "en"), "2 × box of 14 (28 in all)");
  assert.equal(quantityInPacks("14", "pack B/14", "en"), "14 × box of 14 (196 in all)");
  assert.equal(quantityInPacks("2", "pack B/14", "fr"), "2 × boîte de 14 (28 au total)");
  assert.equal(quantityInPacks("0.5", "pack B/14", "fr"), "0,5 × boîte de 14 (7 au total)");
  assert.equal(quantityInPacks("6", "pack TAB/1", "en"), "6 × tablet");
  assert.equal(quantityInPacks("3", "pack TAB/30", "fr"), "3 × lot de 30 comprimés (90 au total)");
  assert.equal(quantityInPacks("2", "pack S/12", "en"), "2 × pack S/12", "a note not understood is repeated as written");
  for (const [q, f] of [["", "pack B/14"], ["0", "pack B/14"], ["-1", "pack B/14"], ["abc", "pack B/14"], ["2", ""], ["2", "500 mg tablet"], ["2", "pack not stated"]]) assert.equal(quantityInPacks(q, f, "en"), "", q + "|" + f);
});

test("a pack note that is not understood is shown as written, never guessed", () => {
  for (const raw of ["pack T/20", "pack S/12", "pack B/6 + 1TUBE", "pack not stated", "500 mg tablet", ""]) {
    assert.equal(sellingUnit(raw), null, raw);
    assert.equal(sellingUnitLabel(raw, "en"), raw);
  }
  assert.equal(sellingUnitLabel(undefined, "fr"), "");
});

test("the medicine name carries the selling unit", () => {
  assert.equal(withSellingUnit("PARACETAMOL 500MG", "pack B/10", "en"), "PARACETAMOL 500MG · sold per box of 10");
  assert.equal(withSellingUnit("PARACETAMOL 500MG", "", "en"), "PARACETAMOL 500MG");
});

test("every pack note on the hospital list is either understood or left as written", () => {
  const list = JSON.parse(readFileSync(new URL("../deploy/synthetic/import/padre-pio-medicines-2025-2026.json", import.meta.url), "utf8"));
  const unknown = new Set();
  for (const d of list.items) if (!sellingUnit(d.pack ? `pack ${d.pack}` : "pack not stated")) unknown.add(d.pack);
  assert.deepEqual([...unknown].sort(), ["", "B/6 + 1TUBE", "S/12", "T/20"]);
});

test("the pharmacy reads the whole medicines list, not only its first page", () => {
  const src = readFileSync(new URL("../apps/web/components/pharmacy/PharmacyWorkbench.tsx", import.meta.url), "utf8");
  // Every status is read so an order or batch pointing at a superseded formulary version still shows its name.
  assert.ok(src.includes('formulary?size=100&page="+page'));
  assert.ok(!src.includes('formulary?size=100"')&&!src.includes('formulary?status=APPROVED&size=100"'));
});

test("the prescriber, the pharmacist and the medicine page all show it", () => {
  for (const f of ["components/medication/FormularyPicker.tsx", "components/pharmacy/PharmacyWorkbench.tsx", "components/record-detail/MedicineDetail.tsx", "components/content/Formulary.tsx"])
    assert.match(readFileSync(new URL("../apps/web/" + f, import.meta.url), "utf8"), /sellingUnitLabel|withSellingUnit/, f);
});
