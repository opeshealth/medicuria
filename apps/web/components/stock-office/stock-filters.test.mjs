// Run: node --test apps/web/components/stock-office/stock-filters.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {applyFilters,datesAvailable,filterKind,filterOptions,optionLabel,rowDate,toBinStores} from "./stock-filters.ts";

const bins = toBinStores([{bin: "a-01", store: "CENTRAL"}, {bin: "M-01", store: "MEDICAL"}, {bin: "", store: "X"}, "junk"]);
const rows = [
 {stockClass: "MEDICAL_CONSUMABLES", unitCode: "WARD-A", fromBin: "A-01", toBin: "M-01", transferredAt: "2026-12-10T08:00:00Z"},
 {stockClass: "CLEANING", unitCode: "LAB", bins: "M-01", occurredAt: "2026-12-18T08:00:00Z"},
 {stockClasses: ["CLEANING", "LAB_REAGENTS"], unitCode: "LAB"},
];

test("labels map to kinds; unknown labels stay inert", () => {
 assert.equal(filterKind("Category"), "category");
 assert.equal(filterKind("To"), "to");
 assert.equal(filterKind("Colour"), null);
});

test("options come only from rows, never invented", () => {
 assert.deepEqual(bins, {"A-01": "CENTRAL", "M-01": "MEDICAL"});
 assert.deepEqual(filterOptions("category", rows, bins), ["CLEANING", "LAB_REAGENTS", "MEDICAL_CONSUMABLES"]);
 assert.deepEqual(filterOptions("store", rows, bins), ["CENTRAL", "MEDICAL"]);
 assert.deepEqual(filterOptions("store", rows, {}), []);
 assert.deepEqual(filterOptions("supplier", rows, bins), []);
 assert.deepEqual(filterOptions("department", rows, bins), ["LAB", "WARD-A"]);
});

test("filters combine; dates use the first date field; rows without a date drop out of a date filter", () => {
 assert.equal(rowDate(rows[0]), "2026-12-10");
 assert.equal(rowDate(rows[2]), "");
 assert.ok(datesAvailable(rows));
 assert.equal(applyFilters(rows, {category: "CLEANING"}, bins).length, 2);
 assert.equal(applyFilters(rows, {category: "CLEANING", department: "LAB", from: "2026-12-15"}, bins).length, 1);
 assert.equal(applyFilters(rows, {store: "CENTRAL"}, bins).length, 1);
 assert.equal(applyFilters(rows, {to: "2026-12-12"}, bins).length, 1);
 assert.equal(applyFilters(rows, {category: ""}, bins).length, 3);
});

test("class codes read as words", () => {
 assert.equal(optionLabel("MEDICAL_CONSUMABLES"), "Medical consumables");
 assert.equal(optionLabel("Central store"), "Central store");
});

test("supplier contract filter uses the M21 contract state, labelled in EN and FR", () => {
 const rows = [{contractState: "UNDER_CONTRACT"}, {contractState: "ENDING_SOON"}, {contractState: "NO_CONTRACT"}, {contractRef: "CT-1"}];
 assert.deepEqual(filterOptions("contract", rows, {}), ["CT-1", "ENDING_SOON", "NO_CONTRACT", "UNDER_CONTRACT"]);
 assert.equal(applyFilters(rows, {contract: "ENDING_SOON"}, {}).length, 1);
 assert.equal(optionLabel("ENDING_SOON"), "Contract ending soon");
 assert.equal(optionLabel("NO_CONTRACT", "fr"), "Sans contrat");
});
