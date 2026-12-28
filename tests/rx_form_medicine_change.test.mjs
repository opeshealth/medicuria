// Launch test 28 December 2026, the doctor's prescribing form in the consultation.
// D1: after "Change" and a new search the form still held the first medicine under the label "Entry entered by reference".
// D2: the allergy warning of the medicine before stayed, and its reason was still demanded.
// D3: the real allergy match came at the third press, as plain text at the foot of the form.
// D6: what was missing came one press at a time.
// Source-text checks of the wiring; the arithmetic is tested in rx_line_worked_out.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read = p => readFileSync(p, "utf8");
const drawer = read("apps/web/components/consultation/ConsultationDrawers.tsx");
const picker = read("apps/web/components/medication/FormularyPicker.tsx");
const body = (src, start) => { const i = src.indexOf(start); assert.ok(i >= 0, start); return src.slice(i, src.indexOf("\n }", i)); };

test("D1: a new search clears the medicine chosen before, and no choice is shown under a general label", () => {
  assert.ok(!/entered by reference|saisie par référence/i.test(picker), "the unreadable label is gone");
  // Typing in the search while a medicine is held gives the form an empty choice.
  assert.match(picker, /onChange=\{e=>\{setQ\(e\.target\.value\);if\(entry&&e\.target\.value\.trim\(\)!==q\.trim\(\)\)\{setPicked\(\{id:"",line:""\}\);onChange\("","","",""\);\}\}\}/);
  // The list gives the medicine's own name with the choice, so the form says which medicine it holds.
  assert.match(picker, /onChange\(row\?row\.id:"",row\?String\(row\.versionNo\):"",row\?\.formulation\?\?"",row\?nameOf\(row\):""\)/);
  // "Change" takes the medicine away instead of hiding its name.
  assert.match(drawer, /data-rx-chosen=""[^\n]*onClick=\{\(\)=>changeMedicine\("","","",""\)\}/);
  assert.ok(!/onClick=\{\(\)=>setRxName\(\{entry:"",name:""\}\)\}/.test(drawer), "the name alone is never cleared while the medicine stays");
});

test("D1, D2: every way of choosing a medicine goes through one reset", () => {
  assert.match(drawer, /rx:\{choose:changeMedicine\}/, "the page");
  assert.match(drawer, /<FormularyPicker id="cvw-rx-f"[^\n]*onChange=\{\(entry,version,formulation="",name=""\)=>changeMedicine\(entry,version,formulation,name\)\}/, "the list in the form");
  assert.equal(drawer.split("<FormularyPicker ").length, 2, "one medicine list in the form");
  const change = body(drawer, " function changeMedicine(");
  // The answers to the safety checks of the medicine before, and the draft they belonged to, go with it: the service checks the new one from the start.
  for (const gone of ["unsent.current=null", "setMatchAsk([])", 'setMatchWhy("")', "setStopAsk(null)", 'setRuleWhy("")', 'setIxWhy("")', "setIxTicked(false)", "setUnknownAsk([])", "setUnknownTicked(false)", "setFeedback(null)"])
    assert.ok(change.includes(gone), gone);
  // The allergies are read and ticked again for the new medicine.
  assert.match(change, /if\(rx\.entry&&\(name\|\|!entry\)\)setAllergyTurn\(n=>n\+1\);/);
  // Nothing of the medicine before is carried over; only the reason for prescribing, which is the patient's.
  assert.match(change, /setRx\(x=>\(\{\.\.\.EMPTY_RX,entry,version,formulation,indication:x\.indication\}\)\);/);
});

test("D3: the real match stands in the critical alert at the top, from the first press", () => {
  const form = drawer.slice(drawer.indexOf('{kind==="rx"&&<form'));
  const alert = form.indexOf('<CriticalAlert id="rx-allergy-match"'), reading = form.indexOf("<AllergyReading "), medicine = form.indexOf("data-rx-chosen");
  assert.ok(alert > 0 && alert < reading && alert < medicine, "above the allergy list and the medicine");
  assert.match(form, /detail=\{matchLines\(matchAsk,fr\)\.join/);
  assert.equal(drawer.split("<AllergyMatchNotice ").length, 2, "the question stands once, with the alert");
  // With an answer still missing nothing is signed, but the draft of a patient with recorded allergies is written so that the service compares.
  assert.match(drawer, /if\(asks\.length&&\(same\|\|!patient\.allergies\.length\)\)\{setFeedback\(\{ok:false,msg:asks\.join\(" "\)\}\);return;\}/);
  assert.match(drawer, /asks\.length\?\{sent:false,reason:"answers_missing"\}:await sendToPharmacy\(/, "never signed while an answer is missing");
  assert.match(drawer, /const seen=!went&&d\.ok&&Array\.isArray\(d\.data\?\.allergyMatches\)/, "the match is the service's, read from the order");
  assert.match(drawer, /if\(seen\.length\)\{setMatchAsk\(seen\);setMatchWhyFree\(!whyAsked\);\}/);
});

test("D6: everything missing is said at one press, each beside its box", () => {
  assert.match(drawer, /const missing=missingFields\(rx\);\r?\n  if\(missing\.length\)\{setFeedback\(\{ok:false,msg:missingWords\(missing,fr\)\}\);return;\}/);
  for (const field of ["dose", "duration", "quantity", "indication"]) assert.ok(drawer.includes(`{rxErr(rxAsk("${field}"),"${field}")}`), field);
  for (const field of ["medicine", "unit", "route", "frequency", "durationUnit", "dispenseUnit"]) assert.ok(drawer.includes(`error={rxAsk("${field}")}`), field);
  for (const tick of ["allergies", "unknown", "interactions"]) assert.match(drawer, new RegExp(`rxErr\\(tried&&[^\\n]*,"${tick}"\\)`), tick);
  // The answers owed are gathered, not returned one by one.
  const send = body(drawer, " async function submitRx(");
  assert.equal(send.split("asks.push(").length - 1, 5);
  assert.ok(!/if\(!allergyRead\.ready\)\{setFeedback/.test(send));
});

test("the safety checks stay the service's: the form still sends the reading, the tick and the reasons, and answers none itself", () => {
  const send = body(drawer, " async function submitRx(");
  assert.match(send, /sendToPharmacy\(medicationCall,o\.value\.orderId,intents\.current\.id\("rxsend "\+o\.value\.orderId\),allergyRead\.digest,ixTicked,/);
  assert.match(send, /allergyMatchReason:matchReasonReady\(matchWhy\)\?matchWhy:""/);
  assert.match(send, /if\(!allergyRead\.ready\)asks\.push\(/);
  assert.match(send, /if\(ixAsk&&!ixTicked\)asks\.push\(/);
});
