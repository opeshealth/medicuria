// The doctor reads how often a medicine is taken in words, before and after the prescription is sent; never a code such as THREE_TIMES_DAILY.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {frequencyWords} from "../apps/web/lib/consultation/prescription-paper.mjs";
import {USUAL_LISTS} from "../apps/web/lib/content/usual-lists.mjs";
const drawer=readFileSync(new URL("../apps/web/components/consultation/ConsultationDrawers.tsx",import.meta.url),"utf8");

test("every usual frequency has words in English and French",()=>{
 assert.equal(frequencyWords("THREE_TIMES_DAILY","en"),"three times a day");
 assert.equal(frequencyWords("THREE_TIMES_DAILY","fr"),"3 fois par jour");
 for(const [code] of USUAL_LISTS.frequencies)for(const lang of ["en","fr"])assert.notEqual(frequencyWords(code,lang),code,code+" "+lang);
});
test("the preview and the line of a sent prescription use those words",()=>{
 assert.match(drawer,/\?\?frequencyWords\(rx\.freqCode,locale\)/);
 assert.match(drawer,/frequencyWords\(order\.frequency\.code,locale\)\}`/);
 assert.doesNotMatch(drawer,/\$\{order\.frequency\.code\}/);
});
