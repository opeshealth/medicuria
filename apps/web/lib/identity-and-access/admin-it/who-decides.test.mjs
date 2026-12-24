// A button is offered to the person who holds the right; the others read who decides (audit 08-13, 09-06, 10-13).
import test from "node:test";
import assert from "node:assert/strict";
import {SPEC} from "./spec.ts";
import {decisionWords, stepsFor} from "./who-decides.ts";
import {SAYS} from "./refusals.ts";
import {mayWork} from "../../app-shell/work-rights.mjs";

const row = (st, x = {}) => ({key: "k", st, v: {}, log: [], files: [], ...x});
const rights = (lacks = [], authorities = null) => ({authorities, may: step => mayWork(Object.fromEntries(lacks.map(k => ["work." + k, "role"])), step)});
const ids = r => r.offered.map(a => a.id);

test("without the right to approve, the template steps go to the hospital director", () => {
  const r = stepsFor("templates", SPEC.screens.templates, row("SUBMITTED"), "admin", rights(["templates.ok", "templates.no"]));
  assert.deepEqual(ids(r), []);
  assert.deepEqual(r.others.map(o => [o.who[0], o.acts.map(a => a.id)]), [["the hospital director", ["ok", "no"]]]);
  assert.deepEqual(ids(stepsFor("templates", SPEC.screens.templates, row("SUBMITTED"), "admin", rights())), ["ok", "no"]);
});
test("a privilege is decided by whoever the identity database names; an unknown answer hides nothing", () => {
  const s = SPEC.screens.privileges;
  assert.deepEqual(ids(stepsFor("privileges", s, row("SUBMITTED"), "admin", rights([], ["PRIV_REQUEST"]))), []);
  assert.deepEqual(ids(stepsFor("privileges", s, row("SUBMITTED"), "admin", rights([], ["PRIV_APPROVE"]))), ["ok", "no"]);
  assert.deepEqual(ids(stepsFor("privileges", s, row("SUBMITTED"), "admin", rights())), ["ok", "no"]);
});
test("putting a place in use follows the right to publish", () => {
  const r = stepsFor("facility", SPEC.screens.facility, row("DRAFT"), "admin", rights(["publications.ok"]));
  assert.deepEqual([ids(r), r.others[0].who[0]], [[], "the hospital director"]);
});
test("the service's own answer wins over the page's guess", () => {
  const r = stepsFor("roles", SPEC.screens.roles, row("SUBMITTED", {decides: {ok: decisionWords(false, "YOU_PREPARED_IT")}}), "admin", rights());
  assert.deepEqual([ids(r), r.others[0].who[0]], [["no"], "another person, because you prepared it"]);
  assert.equal(decisionWords(true, null), undefined);
  assert.equal(decisionWords(undefined, undefined), undefined, "an older service says nothing");
});
test("every refusal is said in both languages", () => {
  for (const [code, w] of Object.entries(SAYS)) { assert.ok(w[0] && w[1] && w[0] !== w[1], code); }
});
