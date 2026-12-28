// Launch test 28 December 2026, findings D4, D5, D6 and OW4: the prescription line of the consultation is worked out from the medicine and from
// what the doctor typed. Arithmetic only; the medicine service still checks what is sent.
import test from "node:test";
import assert from "node:assert/strict";
import {askedInSingles,boxesFor,boxesOf,heldCode,dayBoxes,daysOf,doseOfBoxes,missingFields,packsFor,singlesNeeded,singlesPerDose,strengthOf,timesADay} from "../apps/web/lib/medication/rx-line.mjs";

test("D5: one plain strength is read from the medicine's name, nothing else", () => {
  assert.deepEqual(strengthOf("Amoxicillin 500 mg tabs"), {value: "500", unit: "mg", codes: ["MG"], words: "500 mg"});
  assert.equal(strengthOf("Paracetamol 1g tabs")?.words, "1 g");
  assert.equal(strengthOf("Levothyroxine 50 mcg")?.codes[0], "MCG");
  assert.equal(strengthOf("Amoxicillin 125 mg/5 ml syrup"), null);
  assert.equal(strengthOf("Co-amoxiclav 500 mg + 125 mg"), null);
  assert.equal(strengthOf("Artemether 20 mg lumefantrine 120 mg"), null);
  assert.equal(strengthOf("Hydrocortisone 1% cream"), null);
  assert.equal(strengthOf("Amoxicillin"), null);
  assert.equal(strengthOf(null), null);
});

test("D4: dose x times a day x days gives the tablets, and the boxes are worked out", () => {
  const strength = strengthOf("Amoxicillin 500 mg tabs");
  assert.equal(timesADay("TDS"), 3);
  assert.equal(timesADay("three_times_daily"), 3);
  assert.equal(timesADay("WEEKLY"), null);
  assert.equal(daysOf("7", "D"), 7);
  assert.equal(daysOf("2", "WK"), 14);
  assert.equal(daysOf("7", "H"), null);
  assert.equal(singlesNeeded({dose: "500", doseUnit: "MG", strength, frequency: "TDS", duration: "7", durationUnit: "D"}), 21);
  assert.equal(singlesNeeded({dose: "1000", doseUnit: "mg", strength, frequency: "BD", duration: "5", durationUnit: "DAY"}), 20);
  assert.equal(singlesNeeded({dose: "250", doseUnit: "MG", strength, frequency: "OD", duration: "3", durationUnit: "D"}), 2, "half tablets are rounded up at the end");
  assert.equal(singlesNeeded({dose: "2", doseUnit: "TABLET", strength: null, frequency: "QDS", duration: "1", durationUnit: "D"}), 8);
  assert.equal(singlesNeeded({dose: "500", doseUnit: "MG", strength, frequency: "STAT", duration: "", durationUnit: ""}), 1);
  // Not understood: the doctor writes the quantity.
  assert.equal(singlesNeeded({dose: "500", doseUnit: "MG", strength, frequency: "TDS", duration: "", durationUnit: ""}), null);
  assert.equal(singlesNeeded({dose: "500", doseUnit: "MG", strength, frequency: "TDS", duration: "7", durationUnit: "D", asNeeded: true}), null);
  assert.equal(singlesNeeded({dose: "5", doseUnit: "ML", strength, frequency: "TDS", duration: "7", durationUnit: "D"}), null);
  assert.equal(singlesPerDose("300", "MG", strength), null, "300 mg is not a count of 500 mg tablets");
  // The finding: 21 tablets of a box of 20 are 2 boxes, never 21 boxes.
  assert.deepEqual(packsFor("21", "B/20"), {packs: 2, size: 20, inAll: 40});
  assert.deepEqual(packsFor("20", "B/20"), {packs: 1, size: 20, inAll: 20});
  assert.equal(packsFor("21", "TAB/1"), null);
  assert.equal(packsFor("2.5", "B/20"), null);
  assert.equal(askedInSingles("B/20", ""), true);
  assert.equal(askedInSingles("B/20", "UNIT"), true);
  assert.equal(askedInSingles("B/20", "ML"), false);
  assert.equal(askedInSingles("TAB/1", "UNIT"), false);
  assert.equal(askedInSingles("", "UNIT"), false);
});

test("OW4: the boxes morning, afternoon, evening, night give the times a day and the dose", () => {
  const strength = strengthOf("Amoxicillin 500 mg tabs");
  assert.deepEqual(dayBoxes(["1", "1", "", "1"]), {times: 3, each: 1, uneven: false, invalid: false});
  assert.deepEqual(dayBoxes(["2", "", "", "2"]), {times: 2, each: 2, uneven: false, invalid: false});
  assert.deepEqual(dayBoxes(["1", "", "", "2"]), {times: 2, each: null, uneven: true, invalid: false});
  assert.deepEqual(dayBoxes(["", "0", "", ""]), {times: 0, each: null, uneven: false, invalid: false});
  assert.equal(dayBoxes(["x", "1", "", ""]).invalid, true);
  assert.equal(doseOfBoxes(1, strength), "500");
  assert.equal(doseOfBoxes(0.5, strength), "250");
  assert.equal(doseOfBoxes(1, null), "");
  assert.deepEqual(boxesOf("500", "MG", strength, "TDS"), ["1", "1", "", "1"]);
  assert.deepEqual(boxesOf("1000", "MG", strength, "BD"), ["2", "", "", "2"]);
  assert.deepEqual(boxesOf("500", "MG", strength, "EVERY_4_HOURS"), ["", "", "", ""]);
  assert.deepEqual(boxesOf("5", "ML", strength, "TDS"), ["", "", "", ""]);
});

test("D6: every missing field is named at once", () => {
  const full = {entry: "e", version: "3", dose: "500", unitSystem: "u", unitCode: "MG", routeSystem: "r", routeCode: "ORAL", freqSystem: "f", freqCode: "TDS",
    duration: "7", durationSystem: "u", durationUnit: "D", qty: "2", qtySystem: "u", qtyUnit: "UNIT", indication: "Tonsillitis"};
  assert.deepEqual(missingFields(full), []);
  assert.deepEqual(missingFields({}), ["medicine", "dose", "unit", "route", "frequency", "quantity", "indication"]);
  assert.deepEqual(missingFields({...full, dose: "abc", qty: "0", duration: "", durationUnit: "", durationSystem: ""}), ["dose", "quantity"]);
  assert.deepEqual(missingFields({...full, duration: "7", durationUnit: "", durationSystem: ""}), ["durationUnit"]);
  assert.deepEqual(missingFields({...full, duration: ""}), ["duration"]);
  assert.deepEqual(missingFields({...full, qtyUnit: "", qtySystem: ""}), ["dispenseUnit"]);
  assert.deepEqual(missingFields({...full, unitCode: "UNIT", qtyUnit: "", qtySystem: ""}), []);
});

test("OW4: typed boxes stay while they say the same as the fields; a code is written only when the hospital's list holds it", () => {
  const strength = strengthOf("Amoxicillin 500 mg tabs"), typed = ["1", "1", "", ""];
  assert.equal(boxesFor(typed, "500", "MG", strength, "BD"), typed, "morning and afternoon are not moved");
  assert.deepEqual(boxesFor(typed, "500", "MG", strength, "TDS"), ["1", "1", "", "1"]);
  assert.deepEqual(boxesFor(typed, "1000", "MG", strength, "BD"), ["2", "", "", "2"]);
  assert.deepEqual(boxesFor(typed, "500", "MG", strength, ""), ["", "", "", ""]);
  assert.equal(heldCode(["OD", "bid", "TID"], ["BD", "BID"]), "bid");
  assert.equal(heldCode(["OD"], ["BD", "BID"]), "");
  assert.equal(heldCode([], undefined), "");
});
