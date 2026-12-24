/**
 * Theatre rules of the web page: missing set-up blocks the screen, checklist items come only from the active set-up, and all words exist
 * in both languages.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import * as m from "../apps/web/lib/surgery-and-theatre/theatre-workflow.ts";

test("EN and FR string tables have identical keys and no empty values", () => {
  const en = Object.keys(m.STRINGS.en).sort(), fr = Object.keys(m.STRINGS.fr).sort();
  assert.deepEqual(en, fr);
  for (const l of ["en", "fr"]) for (const [k, v] of Object.entries(m.STRINGS[l])) assert.ok(v.trim().length > 0, l + "." + k);
});
test("every screen declares required configuration and fails closed when status is unknown or zero", () => {
  assert.equal(m.SCREENS.length, 6);
  for (const s of m.SCREENS) {
    assert.ok(m.REQUIRES[s].length > 0);
    assert.deepEqual(m.missingConfig(s, null), m.REQUIRES[s]);
    assert.deepEqual(m.missingConfig(s, Object.fromEntries(m.REQUIRES[s].map(k => [k, 0]))), m.REQUIRES[s]);
    assert.deepEqual(m.missingConfig(s, Object.fromEntries(m.REQUIRES[s].map(k => [k, 2]))), []);
  }
});
test("error text is localised for gate codes and never echoes unknown internals unbounded", () => {
  assert.match(m.errorText("m14_room_conflict", "en"), /already booked/);
  assert.match(m.errorText("m14_room_conflict", "fr"), /déjà réservée/);
  assert.ok(m.errorText("x".repeat(500), "en").length < 200);
});
test("errorKind maps 401/403 and capability codes", () => {
  assert.equal(m.errorKind(Object.assign(new Error("x"), { status: 401 })), "unauthenticated");
  assert.equal(m.errorKind(Object.assign(new Error("x"), { status: 403 })), "forbidden");
  assert.equal(m.errorKind(new Error("capability_denied")), "forbidden");
  assert.equal(m.errorKind(new Error("boom")), "other");
});
test("checklist items come only from ACTIVE configuration and pending excludes answered ones", () => {
  const cfg = [
    { kind: "CHECKLIST_ITEM", code: "B", phase: "SIGN_IN", labelEn: "b", labelFr: "b", requiresLaterality: false, status: "ACTIVE" },
    { kind: "CHECKLIST_ITEM", code: "A", phase: "SIGN_IN", labelEn: "a", labelFr: "a", requiresLaterality: false, status: "ACTIVE" },
    { kind: "CHECKLIST_ITEM", code: "D", phase: "SIGN_IN", labelEn: "d", labelFr: "d", requiresLaterality: false, status: "DRAFT" },
    { kind: "CHECKLIST_ITEM", code: "T", phase: "TIME_OUT", labelEn: "t", labelFr: "t", requiresLaterality: false, status: "ACTIVE" },
  ];
  assert.deepEqual(m.itemsForPhase(cfg, "SIGN_IN").map(c => c.code), ["A", "B"]);
  assert.deepEqual(m.pendingItems(cfg, [{ phase: "SIGN_IN", itemCode: "A" }], "SIGN_IN").map(c => c.code), ["B"]);
  assert.deepEqual(m.itemsForPhase([], "SIGN_OUT"), []);
});
test("booking input validation", () => {
  const ok = { patientRef: "ext-1", procedureCode: "P", laterality: "LEFT", surgeonId: "11111111-1111-4111-8111-111111111111", priority: "ELECTIVE" };
  assert.equal(m.validBookingInput(ok), true);
  assert.equal(m.validBookingInput({ ...ok, surgeonId: "nope" }), false);
  assert.equal(m.validBookingInput({ ...ok, laterality: "UP" }), false);
  assert.equal(m.validBookingInput({ ...ok, patientRef: " " }), false);
  assert.equal(m.validBookingInput({ ...ok, procedureCode: "" }), false);
});
test("toInstant and fill", () => {
  assert.equal(m.toInstant(""), null);
  assert.equal(m.toInstant("garbage"), null);
  assert.match(m.toInstant("2030-01-01T10:00"), /^2030-01-01T/);
  assert.equal(m.fill("a {x} b", { x: "1" }), "a 1 b");
});

test("M14 French text is written with its accents (no unaccented forms of common words)",async()=>{
 const {readFileSync}=await import("node:fs");
 const src=readFileSync(new URL("../apps/web/lib/surgery-and-theatre/theatre-workflow.ts",import.meta.url),"utf8");
 const block=src.slice(src.indexOf("\n fr:{"),src.indexOf("\n};",src.indexOf("\n fr:{")));
 const fr=[...block.matchAll(/:"([^"]*)"/g)].map(m=>m[1]).join(" ");
 assert.ok(fr.length>3000,"the French dictionary was found");
 for(const wrong of ["ete","etre","etat","Etat","deja","reveil","resultat","controle","Reference","identite","approuvee","independante","operatoire","element","critere","preparation","reservation","apres","debut","verifie","annule","equipe","Reessayer","proprietaire"])
  assert.ok(!new RegExp("(^|[^\\p{L}])"+wrong+"([^\\p{L}]|$)","u").test(fr),"unaccented French word: "+wrong);
 for(const right of ["été","être","État","réveil","Résultat","contrôle","Référence","identité","opératoire","élément","préparation","Réservation"])assert.ok(fr.includes(right),"accented French present: "+right);
 assert.ok(fr.includes("Ceci enregistre que"),"the present-tense verb 'enregistre' is correct and stays unaccented");
});

test("AC-01: the operative summary print link is the readable address and appears only once the outcome is recorded",()=>{
 const id="0f8fad5b-d9cb-469f-a165-70867728950e";
 assert.equal(m.operativeSummaryPrintPath(id.toUpperCase(),"RECOVERY",true),"/workforce/printables/theatre/operative-summary?ref="+id);
 assert.equal(m.operativeSummaryPrintPath(id,"COMPLETED",true),"/workforce/printables/theatre/operative-summary?ref="+id);
 for(const state of ["PROPOSED","BOOKED","PRE_OP_VERIFIED","IN_PROCEDURE","CANCELLED"])assert.equal(m.operativeSummaryPrintPath(id,state,true),"",state);
 assert.equal(m.operativeSummaryPrintPath(id,"RECOVERY",false),"","no outcome, no link");
 assert.equal(m.operativeSummaryPrintPath("not-a-case","RECOVERY",true),"");
 for(const l of ["en","fr"])assert.ok(m.STRINGS[l].printOperativeSummary,"label "+l);
});
