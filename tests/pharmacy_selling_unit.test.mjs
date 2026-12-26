// The hospital price list sells some medicines per box and some per single item (tablet, ampoule,
// tube). The pack note on each medicine ("pack B/30", "pack TAB/1") says which. Quantity times the
// listed price is the bill, so everyone who types a quantity must see what one unit of it is.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {packFieldLabel, quantityInPacks, singlesAsPacks, sellingUnit, sellingUnitLabel, withSellingUnit} from "../apps/web/lib/pharmacy/selling-unit.mjs";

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
  assert.equal(quantityInPacks("2", "pack B/14", "en"), "2 boxes of 14 = 28 in all");
  assert.equal(quantityInPacks("14", "pack B/14", "en"), "14 boxes of 14 = 196 in all");
  assert.equal(quantityInPacks("2", "pack B/14", "fr"), "2 boîtes de 14 = 28 au total");
  assert.equal(quantityInPacks("0.5", "pack B/14", "fr"), "0,5 boîte de 14 = 7 au total");
  assert.equal(quantityInPacks("6", "pack TAB/1", "en"), "6 × tablet");
  assert.equal(quantityInPacks("3", "pack TAB/30", "fr"), "3 lots de 30 comprimés = 90 au total");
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
  const src = readFileSync(new URL("../apps/web/components/pharmacy/drawn/data.ts", import.meta.url), "utf8");
  // Every status is read so an order or batch pointing at a superseded formulary version still shows its name.
  assert.ok(src.includes('formulary?size=100&page="+page'));
  assert.ok(!src.includes('formulary?size=100"')&&!src.includes('formulary?status=APPROVED&size=100"'));
});

test("the prescriber, the pharmacist and the medicine page all show it", () => {
  for (const f of ["components/medication/FormularyPicker.tsx", "components/pharmacy/drawn/data.ts", "components/record-detail/MedicineDetail.tsx", "components/content/Formulary.tsx"])
    assert.match(readFileSync(new URL("../apps/web/" + f, import.meta.url), "utf8"), /sellingUnitLabel|withSellingUnit/, f);
});

test("the quantity field is named for the pack, and nine tablets are never silently nine boxes", () => {
  assert.equal(packFieldLabel("pack B/8", "en"), "Boxes to hand over (box of 8)");
  assert.equal(packFieldLabel("pack B/8", "fr"), "Boîtes à remettre (boîte de 8)");
  assert.equal(packFieldLabel("pack TAB/30", "en"), "Packs to hand over (pack of 30 tablets)");
  for (const f of ["pack TAB/1", "pack B/1", "pack S/12", "pack not stated", ""]) { assert.equal(packFieldLabel(f, "en"), "", f); assert.equal(singlesAsPacks("9", f, "en"), null, f); }
  assert.equal(quantityInPacks("9", "pack B/8", "en"), "9 boxes of 8 = 72 in all");
  assert.equal(quantityInPacks("1", "pack B/8", "en"), "1 box of 8 = 8 in all");
  assert.deepEqual(singlesAsPacks("9", "pack B/8", "en"), {packs: "2", words: "I meant 9 single ones: write 2 boxes"});
  assert.deepEqual(singlesAsPacks("8", "pack B/8", "fr"), {packs: "1", words: "Je voulais dire 8 à l’unité : écrire 1 boîte"});
  for (const q of ["", "0", "1", "1.5", "abc"]) assert.equal(singlesAsPacks(q, "pack B/8", "en"), null, q);
});

test("both prescription forms and the pharmacy's drawer show the packs in full-size words", () => {
  const read = f => readFileSync(new URL("../apps/web/components/" + f, import.meta.url), "utf8");
  for (const f of ["consultation/ConsultationDrawers.tsx", "medication/MedicationWorkbench.tsx"]) { assert.match(read(f), /<PackQuantity id=/, f); assert.match(read(f), /packFieldLabel\(/, f); }
  const line = read("medication/PackQuantity.tsx");
  assert.match(line, /onClick=\{\(\)=>\{setWritten\([^)]*\);onChange\(singles\.packs\);\}\}/, "only a press changes the number"); assert.equal((line.match(/onChange\(/g) ?? []).length, 1);
  assert.match(line, /other\|\|mine\?null/, "never divided a second time"); assert.match(line, /var\(--type-body\)/); assert.match(line, /whiteSpace:"normal"/);
  assert.match(read("pharmacy/drawn/dispense.tsx"), /data-pack-words=""/);
});
