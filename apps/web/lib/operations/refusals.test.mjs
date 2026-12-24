/**
 * Refusal codes of the operations services are shown as sentences in both languages, never as a bare code.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {operationsRefusal,operationsRefusalText} from "./refusals.mjs";

test("known refusal codes read as sentences in both languages",()=>{
 assert.match(operationsRefusal("capability_denied","en"),/role/);
 assert.match(operationsRefusal("capability_denied","fr"),/rôle/);
 assert.notEqual(operationsRefusal("maker_checker_denied","en"),operationsRefusal("maker_checker_denied","fr"));
});
test("an unknown code is never the whole message",()=>{
 const text=operationsRefusalText("brand_new_code","fr");
 assert.ok(text.startsWith("Cette demande a été refusée"));
 assert.ok(text.endsWith("brand_new_code"));
 assert.equal(operationsRefusalText("<script>","en"),"The request was not completed.");
});
test("own properties only",()=>{assert.equal(operationsRefusal("toString","en"),null);});
