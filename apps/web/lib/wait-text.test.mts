// A long wait reads in days and hours, never "18438 min".
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {waitText} from "./wait-text.ts";
test("minutes, hours and days, in English and French",()=>{
 assert.equal(waitText(0,"en"),"0 min");assert.equal(waitText(-3,"en"),"0 min");assert.equal(waitText(59,"fr"),"59 min");
 assert.equal(waitText(60,"en"),"1 h 0 min");assert.equal(waitText(125,"fr"),"2 h 05");
 assert.equal(waitText(18438,"en"),"12 d 19 h");assert.equal(waitText(18438,"fr"),"12 j 19 h");
});
test("the nurse's triage never shows raw minutes, and gives no count before the list is read (T33)",()=>{
 const src=readFileSync(new URL("../components/nursing/NurseTriage.tsx",import.meta.url),"utf8");
 assert.doesNotMatch(src,/minutesSince\([^)]*\)\} min/);
 assert.match(src,/total=\{ready\?open\.length:null\}/);
 assert.match(src,/sub=\{ready\?t\.sub\.replace/);
});
