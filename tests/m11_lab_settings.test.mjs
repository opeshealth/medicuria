/**
 * A laboratory setting is proposed with only the fields of its kind, and never with a value filled in by the page.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {labSettingBody} from "../apps/web/lib/lab/settings.ts";

test("M11 settings proposal sends only the fields of its kind and never defaults a value",()=>{
 assert.equal(labSettingBody("TEST",{testCode:"SYNTH",sourceRef:"doc"}),null);
 assert.equal(labSettingBody("CRITICAL_LIMIT",{testCode:"A",analyteCode:"B",unit:"u",sourceRef:"doc"}),null);
 assert.equal(labSettingBody("REJECTION_REASON",{reasonCode:"CLOTTED",display:"Clotted"}),null);
 assert.deepEqual(labSettingBody("TEST",{testCode:"T",display:"n",terminologySystem:"s",terminologyCode:"c",specimenTypeCode:"x",requiredAnalytes:"A, B",reasonCode:"stray",sourceRef:"doc"}),
  {testCode:"T",display:"n",terminologySystem:"s",terminologyCode:"c",specimenTypeCode:"x",requiredAnalytes:["A","B"],sourceRef:"doc"});
});
