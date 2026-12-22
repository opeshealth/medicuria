// The route list offered to the hospital, and the draft that is prepared from it: nothing dropped, nothing approved by the script.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {checksum, list, nextConcepts, nextDefinition} from "../deploy/synthetic/import/medicine-routes.mjs";
import {routeWords} from "../apps/web/lib/medication/route-words.mjs";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const codes = new Set(list.routes.map(r => r.code));

test("every route has one code and a name in English and French", () => {
  assert.equal(codes.size, list.routes.length);
  for (const r of list.routes) {
    assert.match(r.code, /^[A-Z0-9_]{2,40}$/);
    assert.ok(r.en && r.fr && !/[|]/.test(r.en + r.fr), r.code);
    for (const lang of ["en", "fr"]) assert.notEqual(routeWords(r.code, lang), r.code, r.code + " is shown in words on prints");
  }
  for (const c of ["ORAL", "SUBLINGUAL", "BUCCAL", "IV", "IM", "SC", "INTRADERMAL", "INHALATION", "NASAL", "OPHTHALMIC", "OTIC", "TOPICAL", "TRANSDERMAL", "RECTAL", "VAGINAL"]) assert.ok(codes.has(c), c);
});

test("every medicine of the hospital's list can be given by at least one listed route, and an injection offers three", () => {
  const items = JSON.parse(read("deploy/synthetic/import/padre-pio-medicines-2025-2026.json")).items;
  for (const x of items) assert.ok(codes.has(x.route) || list.routeGroups[x.route]?.length, x.name + " " + x.route);
  assert.deepEqual(list.routeGroups.PARENTERAL, ["IV", "IM", "SC"]);
  for (const [group, members] of Object.entries(list.routeGroups)) { assert.ok(!codes.has(group), group); for (const m of members) assert.ok(codes.has(m), m); }
  assert.ok(!codes.has("TO_CONFIRM") && !list.routeGroups.TO_CONFIRM, "a route still to confirm is never prescribable");
});

test("the new package keeps every rule and code of the one in force", () => {
  const current = {schemaVersion: 1, rules: [{id: "R1"}], codeRefs: [{kind: "DOSE_UNIT", system: "u", code: "MG"}, {kind: "ROUTE", system: list.systemUri, code: "ORAL"}]};
  const next = nextDefinition(current);
  assert.deepEqual(next.rules, current.rules);
  assert.deepEqual(next.codeRefs.slice(0, 2), current.codeRefs);
  assert.equal(next.codeRefs.filter(r => r.kind === "ROUTE").length, list.routes.length);
  assert.deepEqual(nextDefinition(next), next, "running it twice adds nothing");
});

test("codes already published are kept and the checksum is the service's", () => {
  const next = nextConcepts([{code: "ORAL", status: "ACTIVE", displayEn: "x"}, {code: "HOUSE", status: "ACTIVE", displayEn: "House", displayFr: null}]);
  assert.equal(next.filter(c => c.code === "ORAL").length, 1);
  assert.ok(next.some(c => c.code === "HOUSE"));
  assert.equal(checksum([{code: "B", status: "ACTIVE", displayEn: "b", displayFr: null}, {code: "A", status: "ACTIVE", displayEn: "a", displayFr: "à"}]),
    checksum([{code: "A", status: "ACTIVE", displayEn: "a", displayFr: "à", parent: null}, {code: "B", status: "ACTIVE", displayEn: "b"}]));
});

test("the script prepares and submits; it never reviews, approves or activates", () => {
  const src = read("deploy/synthetic/import/medicine-routes.mjs");
  assert.doesNotMatch(src, /\/review`|approve: true|post\([^)]*activations/);
  assert.equal((src.match(/signIn\(/g) ?? []).length, 1, "it signs in as the author only");
});
