/**
 * The payroll words exist in English and French with the same placeholders.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {PAY_WORDS,pt} from "./pay-i18n.ts";

const holes=s=>[...s.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort().join(",");

test("every payroll word has an English and a French text with the same placeholders",()=>{
 for(const [key,[en,fr]] of Object.entries(PAY_WORDS)){
  assert.ok(en.trim().length>0,`${key}: English is empty`);
  assert.ok(fr.trim().length>0,`${key}: French is empty`);
  assert.equal(holes(en),holes(fr),`${key}: placeholders differ`);
 }
});
test("a not-connected reason says what is missing, in both languages",()=>{
 for(const key of Object.keys(PAY_WORDS).filter(k=>k.startsWith("nc.")&&k!=="nc.title"&&k!=="nc.layout")){
  assert.ok(PAY_WORDS[key][0].length>25,key);
  assert.ok(PAY_WORDS[key][1].length>25,key);
 }
});
test("placeholders are filled",()=>{
 assert.equal(pt("en","run.no",{n:3}),"Run 3");
 assert.equal(pt("fr","run.no",{n:3}),"Paie 3");
});
