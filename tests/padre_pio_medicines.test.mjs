// The hospital's official medicine and price list, as the loader reads it.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const list = JSON.parse(readFileSync(new URL("../deploy/synthetic/import/padre-pio-medicines-2025-2026.json", import.meta.url), "utf8"));
const loader = readFileSync(new URL("../deploy/synthetic/import/padre-pio-medicines.mjs", import.meta.url), "utf8");

test("the list holds every distinct medicine of the price list, once", () => {
  assert.equal(list.items.length, 416);
  assert.equal(new Set(list.items.map(x => x.code)).size, 416);
  assert.equal(new Set(list.items.map(x => x.name.toUpperCase())).size, 416);
  assert.equal(list.currency, "XAF");
});

test("every medicine fits what the content, pharmacy and billing services accept", () => {
  for (const x of list.items) {
    assert.match(x.code, /^PPH-\d{4}$/, x.name);
    assert.ok(x.name.length >= 2 && x.name.length <= 200 && !x.name.includes("|"), x.name);
    assert.ok(Number.isInteger(x.priceXaf) && x.priceXaf > 0, x.name);
    assert.match(x.route, /^[A-Z0-9_]{2,40}$/, x.name);
    assert.equal(typeof x.highAlert, "boolean", x.name);
    assert.ok((x.pack ? `pack ${x.pack}` : "pack not stated").length <= 80, x.name);
  }
});

test("insulin and injectable opioids are marked high alert", () => {
  const high = list.items.filter(x => x.highAlert).map(x => x.name).join(" | ");
  for (const word of ["INSULIN", "TRAMADOL 100MG/2ML INJ", "OXYTOCIN", "MAGNESIUM SULPHATE", "POTASIUM CHLORIDE 1G INJ"]) assert.ok(high.includes(word), word);
});

test("the loader writes through the app, never deletes, and withdraws other medicines only when told to", () => {
  assert.ok(!/DELETE|psql|pg\b/.test(loader));
  assert.match(loader, /--withdraw-others/);
  assert.match(loader, /formulary\/\$\{e\.id\}\/withdraw/);
  assert.match(loader, /slice\(part \* 150/);   // names go up in parts: the content proxy refuses more than 32 KB
});
